//! O banco das sessões, em SQLite na pasta de dados do app. As colunas são as do
//! Tenancy para Mac (`id`, `nome`, `pasta`, `programa`, `criada_em`,
//! `ultima_vez`, `ordem`, `nome_manual`); o que só este app guarda vai em JSON na
//! coluna `mais`. Datas em milissegundos desde 1970.

use std::path::Path;
use std::sync::{Mutex, MutexGuard};

use rusqlite::{params, Connection, OptionalExtension};
use serde_json::{Map, Value};
use tauri::{Manager, State};

pub struct Banco {
    conexao: Mutex<Connection>,
    /// O que a pessoa precisa saber: o banco de antes não abriu.
    aviso: Option<String>,
    /// Falso quando o banco só existe enquanto o app está aberto.
    no_disco: bool,
}

const COLUNAS: [&str; 8] = ["id", "nome", "pasta", "programa", "criadaEm", "ultimaVez", "ordem", "nomeManual"];

impl Banco {
    pub fn abrir(caminho: &Path) -> Result<Self, String> {
        if let Some(pai) = caminho.parent() {
            std::fs::create_dir_all(pai).map_err(|e| e.to_string())?;
        }
        Ok(Self { no_disco: true, ..Self::preparar(Connection::open(caminho).map_err(|e| e.to_string())?)? })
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
        Ok(Self { conexao: Mutex::new(c), aviso: None, no_disco: false })
    }

    /// O banco do app. O que não abre ou não se lê inteiro sai do caminho com outro
    /// nome, nunca é apagado: gravar por cima perderia as sessões da pessoa.
    pub fn abrir_ou_guardar(caminho: &Path) -> Result<Self, String> {
        let falha = match Self::abrir(caminho).and_then(|b| b.ler().map(|_| b)) {
            Ok(b) => return Ok(b),
            Err(e) => e,
        };
        let guardado = (1..).map(|n| caminho.with_extension(format!("ilegivel-{n}.sqlite"))).find(|p| !p.exists()).ok_or("sem nome livre")?;
        for sufixo in ["", "-wal", "-shm"] {
            let (de, para) = (format!("{}{sufixo}", caminho.display()), format!("{}{sufixo}", guardado.display()));
            if Path::new(&de).exists() {
                std::fs::rename(&de, &para).map_err(|e| format!("{falha}; e o arquivo não saiu do caminho: {e}"))?;
            }
        }
        let nome = guardado.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
        Ok(Self { aviso: Some(format!("As sessões de antes não abriram. O arquivo delas ficou guardado como {nome}.")), ..Self::abrir(caminho)? })
    }

    pub fn ler(&self) -> Result<Vec<Value>, String> {
        let c = self.conexao.lock().unwrap();
        let mut q = c
            .prepare("SELECT id, nome, pasta, programa, criada_em, ultima_vez, ordem, nome_manual, mais FROM sessoes ORDER BY ordem")
            .map_err(|e| e.to_string())?;
        let linhas = q
            .query_map([], |l| {
                let mais: String = l.get(8)?;
                let mut o: Map<String, Value> = serde_json::from_str(&mais).map_err(|e| rusqlite::Error::FromSqlConversionFailure(8, rusqlite::types::Type::Text, Box::new(e)))?;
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
        let mut c = self.conexao.lock().unwrap();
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

    /// Os pedidos de abrir sessão que foram ao Tenancy. A tabela só nasce com a primeira gravação.
    pub fn longe_ler(&self) -> Result<Option<Value>, String> {
        let c = self.conexao.lock().unwrap();
        let tem: bool = c.query_row("SELECT EXISTS (SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'longe')", [], |l| l.get(0)).map_err(|e| e.to_string())?;
        if !tem {
            return Ok(None);
        }
        let texto: Option<String> = c.query_row("SELECT valor FROM longe WHERE id = 1", [], |l| l.get(0)).optional().map_err(|e| e.to_string())?;
        texto.map(|t| serde_json::from_str(&t).map_err(|e| e.to_string())).transpose()
    }

    /// O que é dos pedidos volta só depois de estar no disco: uma queda de energia não pode apagar a
    /// marca de gasto. Sem disco, falha.
    fn com_certeza(&self) -> Result<MutexGuard<'_, Connection>, String> {
        if !self.no_disco {
            return Err("a pasta de dados do Tenancy não abriu".into());
        }
        let c = self.conexao.lock().unwrap();
        c.execute_batch("PRAGMA synchronous = FULL;").map_err(|e| e.to_string())?;
        Ok(c)
    }

    /// A marca de gasto de um pedido, gravada antes de a sessão abrir. Uma operação só: a chave entra
    /// se ainda não estava, e só quem a pôs ouve verdadeiro. O clique daqui e o sim de longe passam por
    /// aqui, e um dos dois perde.
    pub fn longe_gastar(&self, chave: &str) -> Result<bool, String> {
        let c = self.com_certeza()?;
        c.execute("CREATE TABLE IF NOT EXISTS longe_gastos (chave TEXT PRIMARY KEY)", []).map_err(|e| e.to_string())?;
        c.execute("INSERT INTO longe_gastos (chave) VALUES (?1) ON CONFLICT (chave) DO NOTHING", [chave]).map(|n| n == 1).map_err(|e| e.to_string())
    }

    pub fn longe_gravar(&self, valor: &Value) -> Result<(), String> {
        let mut c = self.com_certeza()?;
        let t = c.transaction().map_err(|e| e.to_string())?;
        t.execute("CREATE TABLE IF NOT EXISTS longe (id INTEGER PRIMARY KEY CHECK (id = 1), valor TEXT NOT NULL)", []).map_err(|e| e.to_string())?;
        t.execute("INSERT INTO longe (id, valor) VALUES (1, ?1) ON CONFLICT (id) DO UPDATE SET valor = excluded.valor", [valor.to_string()]).map_err(|e| e.to_string())?;
        t.commit().map_err(|e| e.to_string())
    }
}

/// O banco na pasta de dados do app; sem ela, na memória, e o app abre igual.
/// No ensaio também: dado fictício nunca entra no banco da pessoa.
pub fn do_app(app: &tauri::App) -> Banco {
    if crate::mao::tipo_da_mao() == "ensaio" {
        return Banco::na_memoria().expect("o SQLite abre na memória");
    }
    let no_disco = app.path().app_data_dir().map_err(|e| e.to_string()).and_then(|p| Banco::abrir_ou_guardar(&p.join("sessoes.sqlite")));
    no_disco.unwrap_or_else(|e| {
        let memoria = Banco::na_memoria().expect("o SQLite abre na memória");
        Banco { aviso: Some(format!("As sessões não serão lembradas: {e}.")), ..memoria }
    })
}

#[tauri::command]
pub fn banco_ler(banco: State<'_, Banco>) -> Result<Value, String> {
    Ok(serde_json::json!({ "sessoes": banco.ler()?, "aviso": banco.aviso }))
}

#[tauri::command]
pub fn banco_gravar(banco: State<'_, Banco>, sessoes: Vec<Value>) -> Result<(), String> {
    banco.gravar(&sessoes)
}

#[tauri::command]
pub fn longe_ler(banco: State<'_, Banco>) -> Result<Option<Value>, String> {
    banco.longe_ler()
}

#[tauri::command]
pub fn longe_gravar(banco: State<'_, Banco>, valor: Value) -> Result<(), String> {
    banco.longe_gravar(&valor)
}

#[tauri::command]
pub fn longe_gastar(banco: State<'_, Banco>, chave: String) -> Result<bool, String> {
    banco.longe_gastar(&chave)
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

    #[test]
    fn os_pedidos_de_longe_so_valem_no_disco() {
        // Na memória a marca de gasto não sobreviveria a uma queda: gravar falha, e nada abre de longe.
        let memoria = Banco::na_memoria().unwrap();
        assert_eq!(memoria.longe_ler().unwrap(), None);
        assert!(memoria.longe_gravar(&json!([])).is_err());

        let pasta = std::env::temp_dir().join(format!("tenancy-longe-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&pasta);
        let caminho = pasta.join("sessoes.sqlite");
        let b = Banco::abrir_ou_guardar(&caminho).unwrap();
        assert_eq!(b.longe_ler().unwrap(), None);
        let tabelas = |b: &Banco| b.conexao.lock().unwrap().query_row("SELECT count(*) FROM sqlite_master WHERE name = 'longe'", [], |l| l.get::<_, i64>(0)).unwrap();
        assert_eq!(tabelas(&b), 0, "ler não cria nada");
        b.longe_gravar(&json!([{ "chave": "a", "gasto": false }])).unwrap();
        b.longe_gravar(&json!([{ "chave": "a", "gasto": true }])).unwrap();
        // Outra conexão, como depois de uma queda: sem fechar a primeira.
        let depois = Banco::abrir_ou_guardar(&caminho).unwrap();
        assert_eq!(depois.longe_ler().unwrap(), Some(json!([{ "chave": "a", "gasto": true }])));
        assert!(depois.ler().unwrap().is_empty());
        drop((b, depois));
        std::fs::remove_dir_all(&pasta).unwrap();
    }

    #[test]
    fn a_marca_de_gasto_so_tem_um_dono() {
        assert!(Banco::na_memoria().unwrap().longe_gastar("a").is_err(), "sem disco a marca não vale");

        let pasta = std::env::temp_dir().join(format!("tenancy-gasto-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&pasta);
        let caminho = pasta.join("sessoes.sqlite");
        let b = Banco::abrir_ou_guardar(&caminho).unwrap();
        // Oito ao mesmo tempo, pedido por pedido: um só ganha cada um.
        for n in 0..20 {
            let chave = format!("pedido-{n}");
            let ganharam = std::thread::scope(|s| {
                let todos: Vec<_> = (0..8).map(|_| s.spawn(|| b.longe_gastar(&chave).unwrap())).collect();
                todos.into_iter().map(|t| t.join().unwrap()).filter(|g| *g).count()
            });
            assert_eq!(ganharam, 1, "{chave}");
        }
        // Outra conexão, como depois de uma queda, e a lista regravada por cima não devolve a marca.
        b.longe_gravar(&json!([])).unwrap();
        let depois = Banco::abrir_ou_guardar(&caminho).unwrap();
        assert!(!depois.longe_gastar("pedido-0").unwrap());
        assert!(depois.longe_gastar("outro").unwrap());
        drop((b, depois));
        std::fs::remove_dir_all(&pasta).unwrap();
    }

    #[test]
    fn o_banco_que_nao_se_le_fica_guardado() {
        let pasta = std::env::temp_dir().join(format!("tenancy-banco-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&pasta);
        let caminho = pasta.join("sessoes.sqlite");
        let b = Banco::abrir_ou_guardar(&caminho).unwrap();
        assert!(b.aviso.is_none());
        b.gravar(&[json!({ "id": "s1", "nome": "a", "pasta": "/tmp", "programa": "shell", "criadaEm": 1, "ultimaVez": 2, "ordem": 0, "nomeManual": false })]).unwrap();
        b.conexao.lock().unwrap().execute("UPDATE sessoes SET mais = '{quebrado'", []).unwrap();
        drop(b);
        let novo = Banco::abrir_ou_guardar(&caminho).unwrap();
        assert!(novo.aviso.as_deref().unwrap().contains("sessoes.ilegivel-1.sqlite"));
        assert!(novo.ler().unwrap().is_empty());
        let guardado = Connection::open(pasta.join("sessoes.ilegivel-1.sqlite")).unwrap();
        assert_eq!(guardado.query_row("SELECT nome FROM sessoes", [], |l| l.get::<_, String>(0)).unwrap(), "a");
        // Nem um arquivo que não é banco se perde.
        drop((novo, guardado));
        std::fs::write(&caminho, "isto não é um banco, é texto de exemplo comprido o bastante para o cabeçalho").unwrap();
        for s in ["-wal", "-shm"] {
            let _ = std::fs::remove_file(format!("{}{s}", caminho.display()));
        }
        assert!(Banco::abrir_ou_guardar(&caminho).unwrap().aviso.unwrap().contains("ilegivel-2"));
        std::fs::remove_dir_all(&pasta).unwrap();
    }
}
