//! Os arquivos da pessoa, do lado do host. Os caminhos entram e saem com `/`,
//! também no Windows. Aqui só se olha (o que há numa pasta, se existe); ler,
//! gravar, mover e apagar levam a raiz autorizada e moram em `dentro`.

use std::fs;
use std::io;
use std::path::{Path, PathBuf};

use serde::Serialize;

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Entrada {
    pub nome: String,
    pub pasta: bool,
}

/// O caminho como a tela o usa: com `/` e sem o prefixo `\\?\` do Windows.
pub fn para_a_tela(p: &Path) -> String {
    let texto = p.to_string_lossy().into_owned();
    if cfg!(windows) {
        let sem = match texto.strip_prefix(r"\\?\UNC\") {
            Some(resto) => format!(r"\\{resto}"),
            None => texto.strip_prefix(r"\\?\").unwrap_or(&texto).to_string(),
        };
        sem.replace('\\', "/")
    } else {
        texto
    }
}

pub fn do_sistema(caminho: &str) -> PathBuf {
    if cfg!(windows) { PathBuf::from(caminho.replace('/', "\\")) } else { PathBuf::from(caminho) }
}

pub(crate) fn absoluto(caminho: &str) -> Result<PathBuf, String> {
    let p = do_sistema(caminho);
    if p.is_absolute() { Ok(p) } else { Err(format!("o caminho não é inteiro: {caminho}")) }
}

pub(crate) fn dizer(caminho: &str) -> impl Fn(io::Error) -> String + '_ {
    move |e| format!("{caminho}: {e}")
}

/// As entradas diretas; pasta que não existe dá lista vazia.
pub fn listar(caminho: &str) -> Result<Vec<Entrada>, String> {
    let entradas = match fs::read_dir(absoluto(caminho)?) {
        Ok(e) => e,
        Err(e) if matches!(e.kind(), io::ErrorKind::NotFound | io::ErrorKind::NotADirectory) => return Ok(Vec::new()),
        Err(e) => return Err(dizer(caminho)(e)),
    };
    let mut lista: Vec<Entrada> = entradas
        .filter_map(|e| e.ok())
        // `metadata` segue o atalho: uma pasta ligada conta como pasta.
        .map(|e| Entrada { nome: e.file_name().to_string_lossy().into_owned(), pasta: fs::metadata(e.path()).map(|m| m.is_dir()).unwrap_or(false) })
        .collect();
    lista.sort_by(|a, b| a.nome.cmp(&b.nome));
    Ok(lista)
}

pub fn existe(caminho: &str) -> Result<bool, String> {
    // Um atalho quebrado também ocupa o nome.
    Ok(fs::symlink_metadata(absoluto(caminho)?).is_ok())
}

/// O caminho com os atalhos resolvidos; o que não existe volta como veio.
pub fn caminho_real(caminho: &str) -> Result<String, String> {
    let p = absoluto(caminho)?;
    Ok(fs::canonicalize(&p).map(|r| para_a_tela(&r)).unwrap_or_else(|_| caminho.to_string()))
}

/// Os repositórios de `<pasta>/repos` (o `.git` pode ser pasta ou arquivo).
pub fn repos(pasta: &str) -> Result<Vec<String>, String> {
    let raiz = format!("{}/repos", pasta.trim_end_matches('/'));
    Ok(subpastas(&raiz)?.into_iter().filter(|p| do_sistema(p).join(".git").exists()).collect())
}

/// As pastas diretas, sem as ocultas, com o caminho inteiro.
pub fn subpastas(raiz: &str) -> Result<Vec<String>, String> {
    Ok(listar(raiz)?.into_iter().filter(|e| e.pasta && !e.nome.starts_with('.')).map(|e| format!("{raiz}/{}", e.nome)).collect())
}

#[cfg(test)]
mod testes {
    use super::*;

    #[test]
    fn repos_so_com_git() {
        let d = tempfile::tempdir().unwrap();
        let r = para_a_tela(&fs::canonicalize(d.path()).unwrap());
        for (pasta, arquivo) in [("repos/atelie-site/.git", "HEAD"), ("repos/arvore", ".git"), ("repos/solta", "nota.md")] {
            fs::create_dir_all(d.path().join(pasta)).unwrap();
            fs::write(d.path().join(pasta).join(arquivo), "").unwrap();
        }
        assert_eq!(repos(&r).unwrap(), vec![format!("{r}/repos/arvore"), format!("{r}/repos/atelie-site")]);
        assert_eq!(listar(&format!("{r}/nada")).unwrap(), vec![]);
        assert!(listar("notas").is_err(), "caminho relativo não vale");
    }
}
