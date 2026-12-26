//! O banco das sessões, em SQLite na pasta de dados do app. As colunas são as do
//! Tenancy para Mac (`id`, `nome`, `pasta`, `programa`, `criada_em`,
//! `ultima_vez`, `ordem`, `nome_manual`); o que só este app guarda vai em JSON na
//! coluna `mais`. Datas em milissegundos desde 1970.

use std::path::Path;
use std::sync::Mutex;

use rusqlite::{params, Connection};
use serde_json::{Map, Value};
use tauri::{Manager, State};

pub struct Banco(Mutex<Connection>);

const COLUNAS: [&str; 8] = ["id", "nome", "pasta", "programa", "criadaEm", "ultimaVez", "ordem", "nomeManual"];

impl Banco {
    pub fn abrir(caminho: &Path) -> Result<Self, String> {
        if let Some(pai) = caminho.parent() {
            std::fs::create_dir_all(pai).map_err(|e| e.to_string())?;
        }
        Self::preparar(Connection::open(caminho).map_err(|e| e.to_string())?)
    }

    /// Só enquanto o app está aberto: quando a pasta de dados não abre.
    pub fn na_memoria() -> Result<Self, String> {
        Self::preparar(Connection::open_in_memory().map_err(|e| e.to_string())?)
    }

    fn preparar(c: Connection) -> Result<Self, String> {
        c.execute_batch(
            "PRAGMA journal_mode = WAL;
             CREATE TABLE IF NOT EXISTS sessoes (
               id TEXT PRIMARY KEY, nome TEXT NOT NULL, pasta TEXT NOT NULL, programa TEXT NOT NULL,
               criada_em INTEGER NOT NULL, ultima_vez INTEGER NOT NULL, ordem INTEGER NOT NULL,
               nome_manual INTEGER NOT NULL DEFAULT 0, mais TEXT NOT NULL DEFAULT '{}'
             );",
        )
        .map_err(|e| e.to_string())?;
        Ok(Self(Mutex::new(c)))
    }

    pub fn ler(&self) -> Result<Vec<Value>, String> {
        let c = self.0.lock().unwrap();
        let mut q = c
            .prepare("SELECT id, nome, pasta, programa, criada_em, ultima_vez, ordem, nome_manual, mais FROM sessoes ORDER BY ordem")
            .map_err(|e| e.to_string())?;
        let linhas = q
            .query_map([], |l| {
                let mut o: Map<String, Value> = serde_json::from_str(&l.get::<_, String>(8)?).unwrap_or_default();
                for (i, nome) in COLUNAS.iter().enumerate() {
                    let v = match *nome {
                        "nomeManual" => Value::from(l.get::<_, i64>(i)? != 0),
                        "criadaEm" | "ultimaVez" | "ordem" => Value::from(l.get::<_, i64>(i)?),
                        _ => Value::from(l.get::<_, String>(i)?),
                    };
                    o.insert(nome.to_string(), v);
                }
                Ok(Value::Object(o))
            })
            .map_err(|e| e.to_string())?;
        linhas.collect::<Result<_, _>>().map_err(|e| e.to_string())
    }

    /// Troca a lista inteira, tudo ou nada.
    pub fn gravar(&self, sessoes: &[Value]) -> Result<(), String> {
        let mut c = self.0.lock().unwrap();
        let t = c.transaction().map_err(|e| e.to_string())?;
        t.execute("DELETE FROM sessoes", []).map_err(|e| e.to_string())?;
        for s in sessoes {
            let texto = |n: &str| s[n].as_str().ok_or_else(|| format!("sessão sem {n}"));
            let numero = |n: &str| s[n].as_f64().map(|v| v as i64).ok_or_else(|| format!("sessão sem {n}"));
            let mais: Map<String, Value> =
                s.as_object().ok_or("sessão sem forma")?.iter().filter(|(k, v)| !COLUNAS.contains(&k.as_str()) && !v.is_null()).map(|(k, v)| (k.clone(), v.clone())).collect();
            t.execute(
                "INSERT INTO sessoes (id, nome, pasta, programa, criada_em, ultima_vez, ordem, nome_manual, mais) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
                params![
                    texto("id")?,
                    texto("nome")?,
                    texto("pasta")?,
                    texto("programa")?,
                    numero("criadaEm")?,
                    numero("ultimaVez")?,
                    numero("ordem")?,
                    s["nomeManual"].as_bool().unwrap_or(false),
                    Value::Object(mais).to_string()
                ],
            )
            .map_err(|e| e.to_string())?;
        }
        t.commit().map_err(|e| e.to_string())
    }
}

/// O banco na pasta de dados do app; sem ela, na memória, e o app abre igual.
/// No ensaio também: dado fictício nunca entra no banco da pessoa.
pub fn do_app(app: &tauri::App) -> Banco {
    if crate::mao::tipo_da_mao() == "ensaio" {
        return Banco::na_memoria().expect("o SQLite abre na memória");
    }
    let no_disco = app.path().app_data_dir().map_err(|e| e.to_string()).and_then(|p| Banco::abrir(&p.join("sessoes.sqlite")));
    no_disco.unwrap_or_else(|e| {
        eprintln!("as sessões não serão lembradas: {e}");
        Banco::na_memoria().expect("o SQLite abre na memória")
    })
}

#[tauri::command]
pub fn banco_ler(banco: State<'_, Banco>) -> Result<Vec<Value>, String> {
    banco.ler()
}

#[tauri::command]
pub fn banco_gravar(banco: State<'_, Banco>, sessoes: Vec<Value>) -> Result<(), String> {
    banco.gravar(&sessoes)
}

#[cfg(test)]
mod testes {
    use super::*;
    use serde_json::json;

    #[test]
    fn a_lista_volta_igual_e_a_gravacao_ruim_nao_apaga_nada() {
        let b = Banco::na_memoria().unwrap();
        let lista = vec![
            json!({ "id": "s1", "nome": "Peça A", "pasta": "/home/lia/Ateliê de exemplo", "programa": "claude", "criadaEm": 1793000000000i64,
                    "ultimaVez": 1793000001000i64, "ordem": 0, "nomeManual": true, "worktree": { "repo": "/r", "caminho": "/r/.worktrees/x", "branch": "x" } }),
            json!({ "id": "s2", "nome": "b", "pasta": "/tmp", "programa": "shell", "criadaEm": 1, "ultimaVez": 2, "ordem": 1, "nomeManual": false }),
        ];
        b.gravar(&lista).unwrap();
        assert_eq!(b.ler().unwrap(), lista);
        assert!(b.gravar(&[json!({ "id": "s3" })]).is_err());
        assert_eq!(b.ler().unwrap(), lista, "a gravação que falhou apagou a lista");
    }
}
