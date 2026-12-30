//! O preparo da pasta de uma conta do Claude (uma `CLAUDE_CONFIG_DIR` por conta).
//! O que é da pessoa e vale para todas vai por atalho para `~/.claude`; o login de
//! cada conta é dela. Só acrescenta: o que já é arquivo, pasta ou atalho que
//! funciona fica como está. Nada aqui abre arquivo nenhum, então nenhuma chave é
//! lida, copiada nem dita: os ocultos (onde a CLI guarda o login) nem entram na lista.

use std::fs;
use std::io;
use std::path::{Path, PathBuf};

use serde::Serialize;

use crate::arquivos::dizer;

/// Onde nascem as contas novas, na casa da pessoa.
pub const PASTA_DAS_CONTAS: &str = ".claude-contas";
const PRINCIPAL: &str = ".claude";

/// Os itens de nome fixo que se dividem, como no Tenancy para Mac; os `.md` do topo entram também.
const ITENS: [&str; 7] = ["projects", "settings.json", "plugins", "skills", "agents", "commands", "output-styles"];

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Item {
    pub nome: String,
    pub estado: Estado,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum Estado {
    /// Já era o atalho certo.
    Certo,
    /// O atalho nasceu agora, ou o quebrado voltou a apontar para a principal.
    Criado,
    /// A conta tem o dela, ou um atalho para outro lugar: nada mudou.
    Proprio,
    Falhou(String),
}

fn id_vale(id: &str) -> bool {
    !id.is_empty() && id.len() <= 64 && !id.starts_with('-') && id.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')
}

/// `.claude-contas/<id>`, ou a `.claude-<apelido>` das versões de antes. Nenhum outro caminho.
fn partes_da_conta(pasta: &str) -> Option<Vec<&str>> {
    let partes: Vec<&str> = pasta.split('/').collect();
    let vale = match partes[..] {
        [PASTA_DAS_CONTAS, id] => id_vale(id),
        [antiga] => antiga != PASTA_DAS_CONTAS && antiga.strip_prefix(".claude-").is_some_and(id_vale),
        _ => false,
    };
    vale.then_some(partes)
}

/// Só da pessoa. A que já existe fica com a permissão que tem.
fn criar_pasta(p: &Path) -> io::Result<()> {
    let mut b = fs::DirBuilder::new();
    #[cfg(unix)]
    std::os::unix::fs::DirBuilderExt::mode(&mut b, 0o700);
    match b.create(p) {
        Err(e) if e.kind() == io::ErrorKind::AlreadyExists && p.is_dir() => Ok(()),
        r => r,
    }
}

#[cfg(unix)]
fn atalho(alvo: &Path, aqui: &Path) -> io::Result<()> {
    std::os::unix::fs::symlink(alvo, aqui)
}

#[cfg(windows)]
fn atalho(alvo: &Path, aqui: &Path) -> io::Result<()> {
    use std::os::windows::fs::{symlink_dir, symlink_file};
    let feito = if alvo.is_dir() { symlink_dir(alvo, aqui) } else { symlink_file(alvo, aqui) };
    // 1314: sem o privilégio de criar atalho, que o modo de desenvolvedor dá.
    feito.map_err(|e| if e.raw_os_error() == Some(1314) { io::Error::other("o Windows só cria atalho com o Modo de Desenvolvedor ligado") } else { e })
}

#[cfg(unix)]
fn tirar_atalho(p: &Path) -> io::Result<()> {
    fs::remove_file(p)
}

/// No Windows, o atalho de uma pasta sai como pasta.
#[cfg(windows)]
fn tirar_atalho(p: &Path) -> io::Result<()> {
    fs::remove_file(p).or_else(|_| fs::remove_dir(p))
}

/// O que a principal tem para dividir: os de nome fixo que existem e os `.md` do topo, menos os ocultos.
fn itens(principal: &Path) -> Vec<String> {
    let mut achados: Vec<String> = ITENS.iter().filter(|i| principal.join(i).exists()).map(|i| i.to_string()).collect();
    let mut notas: Vec<String> = fs::read_dir(principal)
        .into_iter()
        .flatten()
        .flatten()
        .filter_map(|e| e.file_name().into_string().ok())
        .filter(|n| n.ends_with(".md") && !n.starts_with('.') && principal.join(n).is_file())
        .collect();
    notas.sort();
    achados.append(&mut notas);
    achados
}

fn ligar(alvo: &Path, aqui: &Path) -> io::Result<Estado> {
    match fs::symlink_metadata(aqui) {
        Err(e) if e.kind() == io::ErrorKind::NotFound => {}
        Err(e) => return Err(e),
        Ok(m) if !m.file_type().is_symlink() => return Ok(Estado::Proprio),
        Ok(_) => {
            // `exists` segue o atalho: verdadeiro é o que funciona. Só o quebrado sai.
            if aqui.exists() {
                let mesmo = fs::canonicalize(aqui)? == fs::canonicalize(alvo)?;
                return Ok(if mesmo { Estado::Certo } else { Estado::Proprio });
            }
            tirar_atalho(aqui)?;
        }
    }
    atalho(alvo, aqui).map(|_| Estado::Criado)
}

/// Cria a pasta da conta e os atalhos que faltam. `pasta` é relativa à casa.
pub fn preparar(casa: &Path, pasta: &str) -> Result<Vec<Item>, String> {
    let partes = partes_da_conta(pasta).ok_or("a pasta da conta não vale")?;
    let principal = casa.join(PRINCIPAL);
    let mut conta: PathBuf = casa.to_path_buf();
    for p in partes {
        conta.push(p);
        criar_pasta(&conta).map_err(dizer(pasta))?;
    }
    if !principal.is_dir() {
        return Ok(Vec::new());
    }
    // Um atalho no lugar da pasta que leve à principal: ligar nela mesma estragaria a de sempre.
    let real = fs::canonicalize(&conta).map_err(dizer(pasta))?;
    if real.starts_with(fs::canonicalize(&principal).map_err(dizer(PRINCIPAL))?) {
        return Err("a pasta da conta é a da conta de sempre".into());
    }
    Ok(itens(&principal)
        .into_iter()
        .map(|nome| {
            let estado = ligar(&principal.join(&nome), &conta.join(&nome)).unwrap_or_else(|e| Estado::Falhou(e.to_string()));
            Item { nome, estado }
        })
        .collect())
}

#[cfg(all(test, unix))]
mod testes {
    use super::*;
    use std::os::unix::fs::{symlink, PermissionsExt};

    fn casa() -> tempfile::TempDir {
        let d = tempfile::tempdir().unwrap();
        let p = d.path().join(".claude");
        fs::create_dir_all(p.join("projects/x")).unwrap();
        fs::create_dir_all(p.join("skills")).unwrap();
        for (n, t) in [("settings.json", "{}"), ("CLAUDE.md", "regras"), ("OUTRO.md", "mais"), (".oculto.md", "x"), (".credentials.json", "segredo-de-exemplo"), ("history.jsonl", "h")] {
            fs::write(p.join(n), t).unwrap();
        }
        d
    }

    fn estados(itens: &[Item]) -> Vec<(&str, &Estado)> {
        itens.iter().map(|i| (i.nome.as_str(), &i.estado)).collect()
    }

    #[test]
    fn divide_o_que_e_da_pessoa_e_nunca_o_login() {
        let d = casa();
        let conta = d.path().join(".claude-contas/atelie");
        let criados = preparar(d.path(), ".claude-contas/atelie").unwrap();
        let todos: Vec<_> = ["projects", "settings.json", "skills", "CLAUDE.md", "OUTRO.md"].iter().map(|n| (*n, &Estado::Criado)).collect();
        assert_eq!(estados(&criados), todos);
        let mut nomes: Vec<_> = fs::read_dir(&conta).unwrap().map(|e| e.unwrap().file_name().into_string().unwrap()).collect();
        nomes.sort();
        assert_eq!(nomes, ["CLAUDE.md", "OUTRO.md", "projects", "settings.json", "skills"]);
        for p in [d.path().join(".claude-contas"), conta.clone()] {
            assert_eq!(fs::metadata(p).unwrap().permissions().mode() & 0o777, 0o700);
        }
        // De novo: nada a fazer.
        assert!(preparar(d.path(), ".claude-contas/atelie").unwrap().iter().all(|i| i.estado == Estado::Certo));
    }

    #[test]
    fn so_acrescenta_e_so_o_atalho_quebrado_volta() {
        let d = casa();
        let conta = d.path().join(".claude-atelie");
        fs::create_dir_all(&conta).unwrap();
        fs::write(conta.join("settings.json"), "da conta").unwrap();
        fs::create_dir(d.path().join("outras")).unwrap();
        symlink(d.path().join("outras"), conta.join("skills")).unwrap();
        symlink(d.path().join("sumiu"), conta.join("projects")).unwrap();
        symlink("../.claude/CLAUDE.md", conta.join("CLAUDE.md")).unwrap();
        let r = preparar(d.path(), ".claude-atelie").unwrap();
        assert_eq!(
            estados(&r),
            [("projects", &Estado::Criado), ("settings.json", &Estado::Proprio), ("skills", &Estado::Proprio), ("CLAUDE.md", &Estado::Certo), ("OUTRO.md", &Estado::Criado)]
        );
        assert_eq!(fs::read_to_string(conta.join("settings.json")).unwrap(), "da conta");
        assert_eq!(fs::read_link(conta.join("skills")).unwrap(), d.path().join("outras"));
        assert!(conta.join("projects/x").is_dir());
    }

    #[test]
    fn so_as_pastas_de_conta_e_nunca_a_principal() {
        let d = casa();
        for ruim in ["", ".claude", ".claude-", ".claude-contas", ".claude-contas/", ".claude-contas/..", ".claude-contas/-x", ".claude-contas/A", ".claude-contas/a/b", "../fora", "/tmp/x", ".ssh", ".claude-x/../.ssh"] {
            assert!(preparar(d.path(), ruim).is_err(), "{ruim}");
        }
        assert_eq!(fs::read_dir(d.path()).unwrap().count(), 1, "criou algo");
        symlink(d.path().join(".claude"), d.path().join(".claude-eu")).unwrap();
        assert!(preparar(d.path(), ".claude-eu").unwrap_err().contains("de sempre"));
        assert!(!fs::symlink_metadata(d.path().join(".claude/projects")).unwrap().file_type().is_symlink());
    }

    #[test]
    fn sem_a_de_sempre_so_nasce_a_pasta() {
        let d = tempfile::tempdir().unwrap();
        assert_eq!(preparar(d.path(), ".claude-contas/nova"), Ok(vec![]));
        assert!(d.path().join(".claude-contas/nova").is_dir());
    }
}
