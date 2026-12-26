//! Os arquivos da pessoa, do lado do host. Os caminhos entram e saem com `/`,
//! também no Windows. Nada é sobrescrito ao mover e gravar troca o arquivo
//! inteiro de uma vez (temporário ao lado e troca de nome).

use std::fs;
use std::io::{self, Read, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{SystemTime, UNIX_EPOCH};

use serde::Serialize;

/// Um texto maior que isto não é nota nem pedido: a leitura recusa.
pub const LIMITE_DE_LEITURA: u64 = 8 * 1024 * 1024;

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

fn absoluto(caminho: &str) -> Result<PathBuf, String> {
    let p = do_sistema(caminho);
    if p.is_absolute() { Ok(p) } else { Err(format!("o caminho não é inteiro: {caminho}")) }
}

fn dizer(caminho: &str) -> impl Fn(io::Error) -> String + '_ {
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

/// O texto, ou None quando o arquivo não existe. Byte inválido vira `U+FFFD`.
pub fn ler(caminho: &str) -> Result<Option<String>, String> {
    let p = absoluto(caminho)?;
    let arquivo = match fs::File::open(&p) {
        Ok(a) => a,
        Err(e) if matches!(e.kind(), io::ErrorKind::NotFound | io::ErrorKind::NotADirectory) => return Ok(None),
        Err(e) => return Err(dizer(caminho)(e)),
    };
    let meta = arquivo.metadata().map_err(dizer(caminho))?;
    if meta.is_dir() {
        return Ok(None);
    }
    if !meta.is_file() {
        return Err(format!("{caminho}: não é um arquivo comum"));
    }
    if meta.len() > LIMITE_DE_LEITURA {
        return Err(format!("{caminho}: passa de 8 MB"));
    }
    let mut bytes = Vec::new();
    arquivo.take(LIMITE_DE_LEITURA).read_to_end(&mut bytes).map_err(dizer(caminho))?;
    Ok(Some(String::from_utf8_lossy(&bytes).into_owned()))
}

pub fn existe(caminho: &str) -> Result<bool, String> {
    // Um atalho quebrado também ocupa o nome.
    Ok(fs::symlink_metadata(absoluto(caminho)?).is_ok())
}

/// Um arquivo novo ao lado do que vai ser trocado. O `create_new` recusa o que já
/// existe, também um atalho posto ali de propósito, e o nome não se repete entre
/// duas gravações ao mesmo tempo. Trocando um arquivo, nasce só da pessoa, e as
/// permissões do antigo entram depois do texto.
fn temporario_em(pai: &Path, trocando: bool) -> io::Result<(fs::File, PathBuf)> {
    static VEZ: AtomicU64 = AtomicU64::new(0);
    let mut o = fs::OpenOptions::new();
    o.write(true).create_new(true);
    #[cfg(unix)]
    if trocando {
        std::os::unix::fs::OpenOptionsExt::mode(&mut o, 0o600);
    }
    #[cfg(not(unix))]
    let _ = trocando;
    for _ in 0..100 {
        let agora = SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.subsec_nanos()).unwrap_or_default();
        let p = pai.join(format!(".tenancy-{}-{}-{agora:x}.tmp", std::process::id(), VEZ.fetch_add(1, Ordering::Relaxed)));
        match o.open(&p) {
            Ok(a) => return Ok((a, p)),
            Err(e) if e.kind() == io::ErrorKind::AlreadyExists => continue,
            Err(e) => return Err(e),
        }
    }
    Err(io::ErrorKind::AlreadyExists.into())
}

pub fn gravar(caminho: &str, texto: &str) -> Result<(), String> {
    let pedido = absoluto(caminho)?;
    // Atalho: quem muda é o arquivo de verdade, o atalho fica.
    let p = fs::canonicalize(&pedido).unwrap_or(pedido);
    let pai = p.parent().ok_or_else(|| format!("{caminho}: sem pasta"))?;
    fs::create_dir_all(pai).map_err(dizer(caminho))?;
    let antigo = fs::metadata(&p).ok();
    let (mut a, temporario) = temporario_em(pai, antigo.is_some()).map_err(dizer(caminho))?;
    let r = (|| {
        a.write_all(texto.as_bytes())?;
        a.sync_all()?;
        if let Some(meta) = &antigo {
            a.set_permissions(meta.permissions())?;
        }
        drop(a);
        fs::rename(&temporario, &p)
    })();
    if r.is_err() {
        let _ = fs::remove_file(&temporario);
    }
    r.map_err(dizer(caminho))
}

/// Só arquivo: pasta nunca se apaga por aqui.
pub fn apagar(caminho: &str) -> Result<(), String> {
    let p = absoluto(caminho)?;
    match fs::symlink_metadata(&p) {
        Err(e) if e.kind() == io::ErrorKind::NotFound => Ok(()),
        Err(e) => Err(dizer(caminho)(e)),
        Ok(m) if m.is_dir() => Err(format!("{caminho}: é uma pasta, não se apaga por aqui")),
        Ok(_) => fs::remove_file(&p).map_err(dizer(caminho)),
    }
}

/// Move arquivo ou pasta, cria a pasta de destino e nunca sobrescreve.
pub fn mover(origem: &str, destino: &str) -> Result<(), String> {
    let (de, para) = (absoluto(origem)?, absoluto(destino)?);
    if fs::symlink_metadata(&de).is_err() {
        return Err(format!("não existe: {origem}"));
    }
    if fs::symlink_metadata(&para).is_ok() {
        return Err(format!("já existe: {destino}"));
    }
    if let Some(pai) = para.parent() {
        fs::create_dir_all(pai).map_err(dizer(destino))?;
    }
    renomear_sem_sobrescrever(&de, &para).map_err(|e| match e.kind() {
        io::ErrorKind::AlreadyExists => format!("já existe: {destino}"),
        _ => format!("não moveu {origem}: {e}"),
    })
}

/// No Linux o próprio sistema recusa se o destino nasceu entre a conferência e
/// a troca. Onde o disco não tem essa opção, vale a conferência de antes.
#[cfg(target_os = "linux")]
fn renomear_sem_sobrescrever(de: &Path, para: &Path) -> io::Result<()> {
    use std::ffi::CString;
    use std::os::unix::ffi::OsStrExt;
    let c = |p: &Path| CString::new(p.as_os_str().as_bytes()).map_err(|_| io::Error::from(io::ErrorKind::InvalidInput));
    let (a, b) = (c(de)?, c(para)?);
    // SAFETY: renameat2(2) pela syscall (o musl não tem a função), com dois caminhos terminados em zero.
    let r = unsafe { libc::syscall(libc::SYS_renameat2, libc::AT_FDCWD, a.as_ptr(), libc::AT_FDCWD, b.as_ptr(), 1u32) };
    if r == 0 {
        return Ok(());
    }
    let e = io::Error::last_os_error();
    match e.raw_os_error() {
        Some(libc::EINVAL) | Some(libc::ENOSYS) => fs::rename(de, para),
        _ => Err(e),
    }
}

#[cfg(not(target_os = "linux"))]
fn renomear_sem_sobrescrever(de: &Path, para: &Path) -> io::Result<()> {
    fs::rename(de, para)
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

    fn raiz() -> (tempfile::TempDir, String) {
        let d = tempfile::tempdir().unwrap();
        let r = para_a_tela(&fs::canonicalize(d.path()).unwrap());
        (d, r)
    }

    #[test]
    fn grava_le_lista_e_move_sem_sobrescrever() {
        let (_d, r) = raiz();
        let a = format!("{r}/Cérebro de exemplo/a-continuar/2026-10-28 Peça A/prompt.txt");
        gravar(&a, "Siga.\n").unwrap();
        assert_eq!(ler(&a).unwrap().as_deref(), Some("Siga.\n"));
        assert_eq!(ler(&format!("{r}/nada")).unwrap(), None);
        assert_eq!(ler(&r).unwrap(), None);
        assert_eq!(listar(&format!("{r}/nada")).unwrap(), vec![]);
        let pasta = format!("{r}/Cérebro de exemplo/a-continuar");
        assert_eq!(listar(&pasta).unwrap(), vec![Entrada { nome: "2026-10-28 Peça A".into(), pasta: true }]);

        let destino = format!("{r}/continuados/2026-10-28 Peça A");
        mover(&format!("{pasta}/2026-10-28 Peça A"), &destino).unwrap();
        assert!(existe(&format!("{destino}/prompt.txt")).unwrap());
        // Pasta vazia no destino também conta: o rename comum a trocaria calado.
        fs::create_dir_all(do_sistema(&format!("{r}/tomado"))).unwrap();
        assert!(mover(&destino, &format!("{r}/tomado")).unwrap_err().contains("já existe"));
        assert!(existe(&destino).unwrap());
        assert!(mover(&format!("{r}/nada"), &format!("{r}/x")).unwrap_err().contains("não existe"));
    }

    #[test]
    fn gravar_troca_o_arquivo_inteiro_e_nao_deixa_resto() {
        let (_d, r) = raiz();
        let a = format!("{r}/regras.json");
        gravar(&a, "um texto comprido\n").unwrap();
        gravar(&a, "curto\n").unwrap();
        assert_eq!(ler(&a).unwrap().as_deref(), Some("curto\n"));
        assert_eq!(listar(&r).unwrap().len(), 1, "sobrou temporário");
        apagar(&a).unwrap();
        apagar(&a).unwrap();
        assert!(apagar(&r).is_err(), "pasta não se apaga");
    }

    #[test]
    fn caminho_relativo_nao_vale() {
        assert!(ler("notas/a.md").is_err());
        assert!(gravar("a.md", "").is_err());
    }

    #[cfg(unix)]
    #[test]
    fn atalho_fica_e_quem_muda_e_o_arquivo() {
        let (_d, r) = raiz();
        gravar(&format!("{r}/de verdade.md"), "a").unwrap();
        std::os::unix::fs::symlink(format!("{r}/de verdade.md"), format!("{r}/atalho.md")).unwrap();
        gravar(&format!("{r}/atalho.md"), "b").unwrap();
        assert_eq!(ler(&format!("{r}/de verdade.md")).unwrap().as_deref(), Some("b"));
        assert!(fs::symlink_metadata(format!("{r}/atalho.md")).unwrap().file_type().is_symlink());
        assert_eq!(caminho_real(&format!("{r}/atalho.md")).unwrap(), format!("{r}/de verdade.md"));
    }

    #[cfg(unix)]
    #[test]
    fn gravar_nao_passa_por_atalho_deixado_no_lugar_do_temporario() {
        use std::os::unix::fs::PermissionsExt;
        let (_d, r) = raiz();
        gravar(&format!("{r}/vitima.txt"), "intacta").unwrap();
        let a = format!("{r}/regras.json");
        // O nome que a gravação usava até aqui: o pid diz qual seria.
        std::os::unix::fs::symlink(format!("{r}/vitima.txt"), format!("{r}/.regras.json.{}.tmp", std::process::id())).unwrap();
        gravar(&a, "novo").unwrap();
        assert_eq!(ler(&format!("{r}/vitima.txt")).unwrap().as_deref(), Some("intacta"));
        assert_eq!(ler(&a).unwrap().as_deref(), Some("novo"));
        assert!(!fs::symlink_metadata(&a).unwrap().file_type().is_symlink());
        // Quem já era só da pessoa continua só dela.
        fs::set_permissions(&a, fs::Permissions::from_mode(0o600)).unwrap();
        gravar(&a, "outro").unwrap();
        assert_eq!(fs::metadata(&a).unwrap().permissions().mode() & 0o777, 0o600);
    }

    #[test]
    fn gravacoes_ao_mesmo_tempo_deixam_um_texto_inteiro() {
        let (_d, r) = raiz();
        let a = format!("{r}/regras.json");
        let textos: Vec<String> = (0..8).map(|n| n.to_string().repeat(200_000 + n)).collect();
        for _ in 0..5 {
            std::thread::scope(|s| {
                let feitas: Vec<_> = textos.iter().map(|t| s.spawn(|| gravar(&a, t))).collect();
                for f in feitas {
                    f.join().unwrap().unwrap();
                }
            });
            let ficou = ler(&a).unwrap().unwrap();
            assert!(textos.contains(&ficou), "o arquivo ficou misturado, com {} bytes", ficou.len());
        }
        assert_eq!(listar(&r).unwrap().len(), 1, "sobrou temporário");
    }

    #[test]
    fn repos_so_com_git() {
        let (_d, r) = raiz();
        gravar(&format!("{r}/repos/atelie-site/.git/HEAD"), "ref: refs/heads/main\n").unwrap();
        gravar(&format!("{r}/repos/arvore/.git"), "gitdir: x\n").unwrap();
        gravar(&format!("{r}/repos/solta/nota.md"), "").unwrap();
        assert_eq!(repos(&r).unwrap(), vec![format!("{r}/repos/arvore"), format!("{r}/repos/atelie-site")]);
    }
}
