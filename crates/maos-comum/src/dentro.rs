//! Ler, gravar, mover e apagar sempre dentro de uma raiz que quem pede autoriza
//! (as notas, a pasta da sessão). Não há outro jeito de mexer em arquivo por aqui.
//!
//! A conferência é sobre o que já está aberto, nunca sobre o texto do caminho: numa
//! pasta compartilhada, outra pessoa pode trocar uma pasta por um atalho entre o
//! conferir e o usar. A pasta fica aberta até o fim, e a operação é feita a partir dela.

use std::fs::{self, File, OpenOptions};
use std::io::{self, Read, Write};
use std::path::{Component, Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};

use serde::Serialize;

use crate::arquivos::{absoluto, dizer};

/// Um texto maior que isto não é nota nem pedido: a leitura recusa.
pub const LIMITE_DE_LEITURA: u64 = 8 * 1024 * 1024;

/// O que voltou de um pedido com raiz.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum Dentro<T> {
    Ok(T),
    /// O caminho, ou um atalho nele, leva para fora da raiz. Nada foi feito.
    Fora,
}

/// O erro por dentro: do sistema, ou fora da raiz.
enum Falha {
    Fora,
    Io(io::Error),
}

impl From<io::Error> for Falha {
    fn from(e: io::Error) -> Self {
        Falha::Io(e)
    }
}

fn responder<T>(caminho: &str, r: Result<T, Falha>) -> Result<Dentro<T>, String> {
    match r {
        Ok(v) => Ok(Dentro::Ok(v)),
        Err(Falha::Fora) => Ok(Dentro::Fora),
        Err(Falha::Io(e)) => Err(dizer(caminho)(e)),
    }
}

fn nao_existe(e: &io::Error) -> bool {
    matches!(e.kind(), io::ErrorKind::NotFound | io::ErrorKind::NotADirectory)
}

/// O que muda de um sistema para o outro: abrir sem prender e perguntar ao sistema onde está o que foi aberto.
#[cfg(unix)]
mod sistema {
    use super::*;
    #[cfg(target_os = "linux")]
    use std::os::fd::AsRawFd;
    use std::os::unix::fs::OpenOptionsExt;

    pub fn abrir_pasta(p: &Path) -> io::Result<File> {
        #[cfg(target_os = "linux")]
        let so_o_lugar = libc::O_PATH;
        #[cfg(not(target_os = "linux"))]
        let so_o_lugar = 0;
        OpenOptions::new().read(true).custom_flags(libc::O_DIRECTORY | so_o_lugar).open(p)
    }

    /// `O_NONBLOCK`: um cano no lugar do arquivo não pode prender quem lê.
    pub fn abrir_arquivo(p: &Path, seguir: bool) -> io::Result<File> {
        OpenOptions::new().read(true).custom_flags(libc::O_NONBLOCK | if seguir { 0 } else { libc::O_NOFOLLOW }).open(p)
    }

    #[cfg(target_os = "linux")]
    pub fn onde_esta(f: &File) -> io::Result<PathBuf> {
        fs::read_link(format!("/proc/self/fd/{}", f.as_raw_fd()))
    }

    #[cfg(target_os = "macos")]
    pub fn onde_esta(f: &File) -> io::Result<PathBuf> {
        use std::os::{fd::AsRawFd, unix::ffi::OsStringExt};
        let mut buf = vec![0u8; libc::PATH_MAX as usize];
        // SAFETY: F_GETPATH escreve no máximo PATH_MAX bytes, com o zero do fim.
        if unsafe { libc::fcntl(f.as_raw_fd(), libc::F_GETPATH, buf.as_mut_ptr()) } != 0 {
            return Err(io::Error::last_os_error());
        }
        buf.truncate(buf.iter().position(|b| *b == 0).unwrap_or(buf.len()));
        Ok(PathBuf::from(std::ffi::OsString::from_vec(buf)))
    }

    /// No Linux, o caminho passa pela pasta aberta: trocar um nome lá fora não muda onde ele cai.
    pub fn em(_aberta: &File, _real: &Path, nome: &std::ffi::OsStr) -> PathBuf {
        #[cfg(target_os = "linux")]
        return PathBuf::from(format!("/proc/self/fd/{}", _aberta.as_raw_fd())).join(nome);
        #[cfg(not(target_os = "linux"))]
        return _real.join(nome);
    }

    /// No Linux o próprio sistema recusa o destino que já existe. Onde o disco não
    /// tem essa opção, vale a conferência de antes.
    #[cfg(target_os = "linux")]
    pub fn renomear_sem_sobrescrever(de: &Path, para: &Path) -> io::Result<()> {
        use std::os::unix::ffi::OsStrExt;
        let c = |p: &Path| std::ffi::CString::new(p.as_os_str().as_bytes()).map_err(|_| io::Error::from(io::ErrorKind::InvalidInput));
        let (a, b) = (c(de)?, c(para)?);
        // SAFETY: renameat2(2) pela syscall (o musl não tem a função), com dois caminhos terminados em zero.
        let r = unsafe { libc::syscall(libc::SYS_renameat2, libc::AT_FDCWD, a.as_ptr(), libc::AT_FDCWD, b.as_ptr(), 1u32) };
        if r == 0 {
            return Ok(());
        }
        let e = io::Error::last_os_error();
        match e.raw_os_error() {
            Some(libc::EINVAL) | Some(libc::ENOSYS) => conferir_e_renomear(de, para),
            _ => Err(e),
        }
    }

    #[cfg(not(target_os = "linux"))]
    pub fn renomear_sem_sobrescrever(de: &Path, para: &Path) -> io::Result<()> {
        conferir_e_renomear(de, para)
    }

    fn conferir_e_renomear(de: &Path, para: &Path) -> io::Result<()> {
        if fs::symlink_metadata(para).is_ok() {
            return Err(io::ErrorKind::AlreadyExists.into());
        }
        fs::rename(de, para)
    }
}

#[cfg(windows)]
mod sistema {
    use super::*;
    use std::os::windows::ffi::{OsStrExt, OsStringExt};
    use std::os::windows::fs::OpenOptionsExt;
    use std::os::windows::io::AsRawHandle;
    use windows_sys::Win32::Storage::FileSystem::{
        GetFinalPathNameByHandleW, MoveFileExW, FILE_FLAG_BACKUP_SEMANTICS, FILE_FLAG_OPEN_REPARSE_POINT, FILE_SHARE_DELETE,
        FILE_SHARE_READ, FILE_SHARE_WRITE,
    };

    /// Sem `FILE_SHARE_DELETE`: enquanto a pasta está aberta, ela e as de cima não mudam de nome nem viram atalho.
    pub fn abrir_pasta(p: &Path) -> io::Result<File> {
        let f = OpenOptions::new().read(true).share_mode(FILE_SHARE_READ | FILE_SHARE_WRITE).custom_flags(FILE_FLAG_BACKUP_SEMANTICS).open(p)?;
        if f.metadata()?.is_dir() { Ok(f) } else { Err(io::ErrorKind::NotADirectory.into()) }
    }

    pub fn abrir_arquivo(p: &Path, seguir: bool) -> io::Result<File> {
        let f = OpenOptions::new()
            .read(true)
            .share_mode(FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE)
            .custom_flags(FILE_FLAG_BACKUP_SEMANTICS | if seguir { 0 } else { FILE_FLAG_OPEN_REPARSE_POINT })
            .open(p)?;
        if !seguir && f.metadata()?.file_type().is_symlink() {
            return Err(io::Error::other("virou um atalho no meio do caminho"));
        }
        Ok(f)
    }

    pub fn onde_esta(f: &File) -> io::Result<PathBuf> {
        let mut buf = vec![0u16; 512];
        loop {
            // SAFETY: o tamanho dito é o do buffer; a função devolve quanto precisa quando não cabe.
            let n = unsafe { GetFinalPathNameByHandleW(f.as_raw_handle() as _, buf.as_mut_ptr(), buf.len() as u32, 0) } as usize;
            if n == 0 {
                return Err(io::Error::last_os_error());
            }
            if n < buf.len() {
                return Ok(PathBuf::from(std::ffi::OsString::from_wide(&buf[..n])));
            }
            buf.resize(n + 1, 0);
        }
    }

    /// O caminho real da pasta presa não tem atalho, e ninguém troca nada nele enquanto ela está aberta.
    pub fn em(_aberta: &File, real: &Path, nome: &std::ffi::OsStr) -> PathBuf {
        real.join(nome)
    }

    /// Sem a opção de sobrescrever, o Windows recusa o destino que já existe.
    pub fn renomear_sem_sobrescrever(de: &Path, para: &Path) -> io::Result<()> {
        let largo = |p: &Path| p.as_os_str().encode_wide().chain([0]).collect::<Vec<u16>>();
        let (a, b) = (largo(de), largo(para));
        // SAFETY: dois textos largos terminados em zero, vivos até o fim da chamada.
        if unsafe { MoveFileExW(a.as_ptr(), b.as_ptr(), 0) } != 0 { Ok(()) } else { Err(io::Error::last_os_error()) }
    }
}

/// Uma pasta aberta e conferida: está dentro da raiz, e o que se faz por ela cai nela.
struct Pasta {
    aberta: File,
    real: PathBuf,
    /// No Windows, as de cima ficam presas enquanto esta vale.
    _de_cima: Vec<File>,
}

impl Pasta {
    fn em(&self, nome: &std::ffi::OsStr) -> PathBuf {
        sistema::em(&self.aberta, &self.real, nome)
    }
}

/// Desce de `raiz` até `pasta`, abrindo e conferindo cada degrau. Atalho para dentro da raiz vale.
fn descer(raiz: &Path, pasta: &Path, criar: bool) -> Result<Pasta, Falha> {
    let resto = pasta.strip_prefix(raiz).map_err(|_| Falha::Fora)?;
    let aberta = sistema::abrir_pasta(raiz)?;
    let casa = sistema::onde_esta(&aberta)?;
    let mut aqui = Pasta { aberta, real: casa.clone(), _de_cima: Vec::new() };
    for degrau in resto.components() {
        let Component::Normal(nome) = degrau else { return Err(Falha::Fora) };
        let caminho = aqui.em(nome);
        let aberta = match sistema::abrir_pasta(&caminho) {
            Err(e) if criar && e.kind() == io::ErrorKind::NotFound => {
                match fs::create_dir(&caminho) {
                    Err(e) if e.kind() != io::ErrorKind::AlreadyExists => return Err(e.into()),
                    _ => sistema::abrir_pasta(&caminho)?,
                }
            }
            r => r?,
        };
        let real = sistema::onde_esta(&aberta)?;
        if !real.starts_with(&casa) {
            return Err(Falha::Fora);
        }
        let mut de_cima = std::mem::take(&mut aqui._de_cima);
        de_cima.push(aqui.aberta);
        aqui = Pasta { aberta, real, _de_cima: de_cima };
    }
    Ok(aqui)
}

/// A pasta onde um caminho mora e o nome dele nela.
fn lugar_de<'a>(raiz: &Path, caminho: &'a Path, criar: bool) -> Result<(Pasta, &'a std::ffi::OsStr), Falha> {
    let (Some(pai), Some(nome)) = (caminho.parent(), caminho.file_name()) else { return Err(Falha::Fora) };
    if caminho == raiz {
        return Err(Falha::Fora);
    }
    Ok((descer(raiz, pai, criar)?, nome))
}

/// O texto de um arquivo já aberto; pasta não é texto.
fn texto_de(arquivo: File) -> io::Result<Option<String>> {
    let meta = arquivo.metadata()?;
    if meta.is_dir() {
        return Ok(None);
    }
    if !meta.is_file() {
        return Err(io::Error::other("não é um arquivo comum"));
    }
    if meta.len() > LIMITE_DE_LEITURA {
        return Err(io::Error::other("passa de 8 MB"));
    }
    let mut bytes = Vec::new();
    arquivo.take(LIMITE_DE_LEITURA).read_to_end(&mut bytes)?;
    Ok(Some(String::from_utf8_lossy(&bytes).into_owned()))
}

/// O arquivo aberto e conferido dentro da raiz, ou None quando não existe.
fn abrir(raiz: &Path, caminho: &Path) -> Result<Option<File>, Falha> {
    let abertos = sistema::abrir_pasta(raiz).and_then(|casa| Ok((casa, sistema::abrir_arquivo(caminho, true)?)));
    let (casa, arquivo) = match abertos {
        Err(e) if nao_existe(&e) => return Ok(None),
        a => a?,
    };
    if !sistema::onde_esta(&arquivo)?.starts_with(sistema::onde_esta(&casa)?) {
        return Err(Falha::Fora);
    }
    Ok(Some(arquivo))
}

/// Para quem lê aos pedaços (os registros das CLIs): fora da raiz é erro.
pub(crate) fn abrir_para_ler(raiz: &Path, caminho: &Path) -> io::Result<Option<File>> {
    abrir(raiz, caminho).map_err(|f| match f {
        Falha::Fora => io::Error::other("leva para fora da pasta"),
        Falha::Io(e) => e,
    })
}

/// O texto, ou None quando o arquivo não existe. Byte inválido vira `U+FFFD`.
/// O que se confere e o que se lê é o mesmo arquivo aberto.
pub fn ler(raiz: &str, caminho: &str) -> Result<Dentro<Option<String>>, String> {
    let (r, p) = (absoluto(raiz)?, absoluto(caminho)?);
    responder(caminho, (|| match abrir(&r, &p)? {
        None => Ok(None),
        Some(arquivo) => Ok(texto_de(arquivo)?),
    })())
}

/// Um arquivo novo ao lado do que vai ser trocado. O `create_new` recusa o que já
/// existe, também um atalho posto ali de propósito, e o nome não se repete entre
/// duas gravações ao mesmo tempo. Trocando um arquivo, nasce só da pessoa, e as
/// permissões do antigo entram depois do texto.
fn temporario_em(pai: &Pasta, trocando: bool) -> io::Result<(File, PathBuf)> {
    static VEZ: AtomicU64 = AtomicU64::new(0);
    let mut o = OpenOptions::new();
    o.write(true).create_new(true);
    #[cfg(unix)]
    if trocando {
        std::os::unix::fs::OpenOptionsExt::mode(&mut o, 0o600);
    }
    #[cfg(not(unix))]
    let _ = trocando;
    for _ in 0..100 {
        let agora = SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.subsec_nanos()).unwrap_or_default();
        let nome = format!(".tenancy-{}-{}-{agora:x}.tmp", std::process::id(), VEZ.fetch_add(1, Ordering::Relaxed));
        let p = pai.em(nome.as_ref());
        match o.open(&p) {
            Ok(a) => return Ok((a, p)),
            Err(e) if e.kind() == io::ErrorKind::AlreadyExists => continue,
            Err(e) => return Err(e),
        }
    }
    Err(io::ErrorKind::AlreadyExists.into())
}

/// Cria a pasta da raiz se ela não existe. Só o último degrau: sem a pasta de cima, é erro.
/// Um atalho que aponta para um disco fora do ar não é "não existe": fica como está.
pub fn nascer(raiz: &str) -> Result<(), String> {
    match fs::create_dir(absoluto(raiz)?) {
        Err(e) if e.kind() != io::ErrorKind::AlreadyExists => Err(dizer(raiz)(e)),
        _ => Ok(()),
    }
}

/// Troca o arquivo inteiro de uma vez, só se o texto dele ainda é `antes` (None: ele
/// não existe). Devolve se trocou: false é "mudou desde que você leu, leia de novo".
///
/// Entre dois pedidos do app a troca é uma por vez. Outro programa que grave entre a
/// última conferência e a troca de nome (microssegundos) ainda perde a vez.
pub fn trocar(raiz: &str, caminho: &str, antes: Option<&str>, depois: &str) -> Result<Dentro<bool>, String> {
    static UMA_POR_VEZ: Mutex<()> = Mutex::new(());
    let _vez = UMA_POR_VEZ.lock().unwrap_or_else(|e| e.into_inner());
    let (r, p) = (absoluto(raiz)?, absoluto(caminho)?);
    responder(caminho, (|| {
        let (mut pai, nome) = match lugar_de(&r, &p, antes.is_none()) {
            Err(Falha::Io(e)) if antes.is_some() && nao_existe(&e) => return Ok(false),
            l => l?,
        };
        let mut nome = nome.to_os_string();
        // Atalho: quem muda é o arquivo de verdade, o atalho fica.
        if fs::symlink_metadata(pai.em(&nome)).is_ok_and(|m| m.file_type().is_symlink()) {
            let real = sistema::onde_esta(&sistema::abrir_arquivo(&pai.em(&nome), true)?)?;
            let casa = sistema::onde_esta(&sistema::abrir_pasta(&r)?)?;
            let (outro, dele) = lugar_de(&casa, &real, false)?;
            (pai, nome) = (outro, dele.to_os_string());
        }
        let alvo = pai.em(&nome);
        let agora = || match sistema::abrir_arquivo(&alvo, false) {
            Err(e) if e.kind() == io::ErrorKind::NotFound => Ok((None, None)),
            Err(e) => Err(e),
            Ok(a) => {
                let meta = a.metadata()?;
                Ok((Some(texto_de(a)?.ok_or_else(|| io::Error::other("é uma pasta"))?), Some(meta)))
            }
        };
        let (texto, antigo) = agora()?;
        if texto.as_deref() != antes {
            return Ok(false);
        }
        // Trocar o nome por cima passaria pela proteção de quem marcou o arquivo como só de leitura.
        if antigo.as_ref().is_some_and(|m| m.permissions().readonly()) {
            return Err(io::Error::from_raw_os_error(if cfg!(windows) { 5 } else { 13 }).into());
        }
        let (mut novo, temporario) = temporario_em(&pai, antigo.is_some())?;
        let trocou = (|| {
            novo.write_all(depois.as_bytes())?;
            novo.sync_all()?;
            if let Some(meta) = &antigo {
                novo.set_permissions(meta.permissions())?;
            }
            drop(novo);
            if agora()?.0.as_deref() != antes {
                return Ok(false);
            }
            if antigo.is_some() {
                return fs::rename(&temporario, &alvo).map(|_| true);
            }
            match sistema::renomear_sem_sobrescrever(&temporario, &alvo) {
                Err(e) if e.kind() == io::ErrorKind::AlreadyExists => Ok(false),
                r => r.map(|_| true),
            }
        })();
        if !matches!(trocou, Ok(true)) {
            let _ = fs::remove_file(&temporario);
        }
        Ok(trocou?)
    })())
}

/// Onde está de verdade uma pasta de dentro da raiz. Arquivo e o que não existe dão erro.
pub fn pasta(raiz: &str, caminho: &str) -> Result<Dentro<PathBuf>, String> {
    let (r, p) = (absoluto(raiz)?, absoluto(caminho)?);
    responder(caminho, descer(&r, &p, false).map(|p| p.real))
}

/// Só arquivo: pasta nunca se apaga por aqui.
pub fn apagar(raiz: &str, caminho: &str) -> Result<Dentro<()>, String> {
    let (r, p) = (absoluto(raiz)?, absoluto(caminho)?);
    responder(caminho, (|| {
        let (pai, nome) = match lugar_de(&r, &p, false) {
            Err(Falha::Io(e)) if nao_existe(&e) => return Ok(()),
            l => l?,
        };
        let alvo = pai.em(nome);
        match fs::symlink_metadata(&alvo) {
            Err(e) if nao_existe(&e) => Ok(()),
            Err(e) => Err(e.into()),
            Ok(m) if m.is_dir() => Err(io::Error::other("é uma pasta, não se apaga por aqui").into()),
            Ok(_) => Ok(fs::remove_file(&alvo)?),
        }
    })())
}

/// Move arquivo ou pasta, cria a pasta de destino e nunca sobrescreve. A pasta de
/// onde sai e a pasta para onde vai estão as duas dentro da raiz, e abertas.
pub fn mover(raiz: &str, origem: &str, destino: &str) -> Result<Dentro<()>, String> {
    let (r, de, para) = (absoluto(raiz)?, absoluto(origem)?, absoluto(destino)?);
    let feito = (|| {
        let (de_onde, nome) = lugar_de(&r, &de, false)?;
        let de = de_onde.em(nome);
        fs::symlink_metadata(&de)?;
        // Só cria o destino depois de saber que há o que mover.
        let (para_onde, novo) = lugar_de(&r, &para, true)?;
        Ok(sistema::renomear_sem_sobrescrever(&de, &para_onde.em(novo))?)
    })();
    match feito {
        Err(Falha::Io(e)) if nao_existe(&e) => Err(format!("não existe: {origem}")),
        Err(Falha::Io(e)) if e.kind() == io::ErrorKind::AlreadyExists => Err(format!("já existe: {destino}")),
        Err(Falha::Io(e)) => Err(format!("não moveu {origem}: {e}")),
        r => responder(origem, r),
    }
}

#[cfg(all(test, unix))]
mod testes {
    use super::*;
    use std::os::unix::fs::{symlink, PermissionsExt};
    use std::sync::atomic::AtomicBool;

    const RESERVADO: &str = "conteudo-reservado-de-exemplo";

    /// Uma casa com as notas e, ao lado, uma pasta que não é delas.
    struct Casa(tempfile::TempDir, String, String);

    fn casa() -> Casa {
        let d = tempfile::tempdir().unwrap();
        let r = fs::canonicalize(d.path()).unwrap().to_string_lossy().into_owned();
        fs::create_dir_all(format!("{r}/Cérebro de exemplo/continuar/a-continuar")).unwrap();
        fs::create_dir_all(format!("{r}/fora")).unwrap();
        let (brain, fora) = (format!("{r}/Cérebro de exemplo"), format!("{r}/fora"));
        Casa(d, brain, fora)
    }

    fn por(caminho: &str, texto: &str) {
        fs::create_dir_all(Path::new(caminho).parent().unwrap()).unwrap();
        fs::write(caminho, texto).unwrap();
    }

    fn lido(raiz: &str, caminho: &str) -> Option<String> {
        match ler(raiz, caminho).unwrap() {
            Dentro::Ok(t) => t,
            Dentro::Fora => panic!("fora: {caminho}"),
        }
    }

    #[test]
    fn a_raiz_nasce_uma_vez_e_so_o_ultimo_degrau() {
        let d = tempfile::tempdir().unwrap();
        let casa = crate::arquivos::para_a_tela(&fs::canonicalize(d.path()).unwrap());
        let r = format!("{casa}/Notas de exemplo");
        let a = format!("{r}/Diário/nota.md");
        assert!(trocar(&r, &a, None, "um").unwrap_err().contains("(os error "), "sem a raiz, a troca não cria nada");
        assert!(!Path::new(&r).exists());
        assert_eq!(nascer(&r), Ok(()));
        assert_eq!(trocar(&r, &a, None, "um"), Ok(Dentro::Ok(true)));
        assert_eq!(nascer(&r), Ok(()), "a que já existe fica como está");
        assert_eq!(fs::read_to_string(&a).unwrap(), "um");
        assert!(nascer(&format!("{casa}/nada/Notas")).is_err());
        assert!(!Path::new(&format!("{casa}/nada")).exists());
    }

    #[cfg(unix)]
    #[test]
    fn atalho_para_um_disco_fora_do_ar_nao_vira_pasta() {
        let d = tempfile::tempdir().unwrap();
        let casa = fs::canonicalize(d.path()).unwrap().to_string_lossy().into_owned();
        let r = format!("{casa}/Notas");
        std::os::unix::fs::symlink(format!("{casa}/disco"), &r).unwrap();
        assert_eq!(nascer(&r), Ok(()));
        assert!(trocar(&r, &format!("{r}/a.md"), None, "um").is_err());
        assert!(!Path::new(&format!("{casa}/disco")).exists());
    }

    #[test]
    fn arquivo_so_de_leitura_nao_se_troca() {
        let d = tempfile::tempdir().unwrap();
        let r = crate::arquivos::para_a_tela(&fs::canonicalize(d.path()).unwrap());
        let a = format!("{r}/nota.md");
        fs::write(&a, "um").unwrap();
        let mut so_ler = fs::metadata(&a).unwrap().permissions();
        let como_era = so_ler.clone();
        so_ler.set_readonly(true);
        fs::set_permissions(&a, so_ler).unwrap();
        assert!(trocar(&r, &a, Some("um"), "dois").unwrap_err().contains("os error"));
        assert_eq!(fs::read_to_string(&a).unwrap(), "um");
        assert_eq!(fs::read_dir(d.path()).unwrap().count(), 1, "sobrou o temporário");
        fs::set_permissions(&a, como_era).unwrap();
    }

    #[test]
    fn le_troca_move_e_apaga_sem_sobrescrever() {
        let Casa(_d, b, _) = casa();
        let a = format!("{b}/continuar/a-continuar/2026-10-28 Peça A/prompt.txt");
        assert_eq!(trocar(&b, &a, None, "Siga.\n"), Ok(Dentro::Ok(true)));
        assert_eq!(lido(&b, &a).as_deref(), Some("Siga.\n"));
        assert_eq!(lido(&b, &format!("{b}/nada/nada.txt")), None);
        assert_eq!(lido(&b, &format!("{b}/continuar")), None);
        let (de, para) = (format!("{b}/continuar/a-continuar/2026-10-28 Peça A"), format!("{b}/continuar/continuados/2026-10-28 Peça A"));
        assert_eq!(mover(&b, &de, &para), Ok(Dentro::Ok(())));
        assert_eq!(lido(&b, &format!("{para}/prompt.txt")).as_deref(), Some("Siga.\n"));
        // Pasta vazia no destino também conta: o rename comum a trocaria calado.
        fs::create_dir_all(format!("{b}/tomado")).unwrap();
        assert!(mover(&b, &para, &format!("{b}/tomado")).unwrap_err().contains("já existe"));
        assert!(mover(&b, &format!("{b}/nada"), &format!("{b}/novo/x")).unwrap_err().contains("não existe"));
        assert!(!Path::new(&format!("{b}/novo")).exists(), "criou a pasta de destino sem ter o que mover");
        let p = format!("{para}/prompt.txt");
        assert_eq!(apagar(&b, &p), Ok(Dentro::Ok(())));
        assert_eq!(apagar(&b, &p), Ok(Dentro::Ok(())));
        assert!(apagar(&b, &para).is_err(), "pasta não se apaga");
        assert!(ler("notas", "notas/a.md").is_err(), "caminho relativo não vale");
    }

    #[test]
    fn pasta_so_diz_a_de_dentro() {
        let Casa(_d, b, fora) = casa();
        por(&format!("{b}/envios/Peça A/mensagem.txt"), "Oi");
        symlink(&fora, format!("{b}/envios/fora")).unwrap();
        assert_eq!(pasta(&b, &format!("{b}/envios/Peça A")), Ok(Dentro::Ok(PathBuf::from(format!("{b}/envios/Peça A")))));
        assert_eq!(pasta(&b, &format!("{b}/envios/fora")), Ok(Dentro::Fora));
        assert_eq!(pasta(&b, &format!("{b}/envios/../..")), Ok(Dentro::Fora));
        assert!(pasta(&b, &format!("{b}/envios/Peça A/mensagem.txt")).is_err());
        assert!(pasta(&b, &format!("{b}/envios/sumiu")).is_err());
    }

    #[test]
    fn trocar_so_troca_o_que_foi_lido() {
        let Casa(_d, b, _) = casa();
        let a = format!("{b}/regras.json");
        assert_eq!(trocar(&b, &a, Some("x"), "y"), Ok(Dentro::Ok(false)));
        assert_eq!(trocar(&b, &a, None, "um texto comprido\n"), Ok(Dentro::Ok(true)));
        assert_eq!(trocar(&b, &a, None, "outro\n"), Ok(Dentro::Ok(false)), "não se cria por cima");
        assert_eq!(trocar(&b, &a, Some("velho"), "outro\n"), Ok(Dentro::Ok(false)));
        assert_eq!(lido(&b, &a).as_deref(), Some("um texto comprido\n"));
        fs::set_permissions(&a, fs::Permissions::from_mode(0o600)).unwrap();
        assert_eq!(trocar(&b, &a, Some("um texto comprido\n"), "curto\n"), Ok(Dentro::Ok(true)));
        assert_eq!(lido(&b, &a).as_deref(), Some("curto\n"));
        // Quem já era só da pessoa continua só dela, e não sobra temporário.
        assert_eq!(fs::metadata(&a).unwrap().permissions().mode() & 0o777, 0o600);
        assert_eq!(fs::read_dir(&b).unwrap().count(), 2);
        assert_eq!(trocar(&b, &format!("{b}/nada/x.json"), Some("x"), "y"), Ok(Dentro::Ok(false)));
        assert!(!Path::new(&format!("{b}/nada")).exists());
    }

    /// Cada linha tira a sua marca do mesmo arquivo, lendo e trocando: nenhuma volta.
    #[test]
    fn trocas_ao_mesmo_tempo_nao_perdem_nenhuma() {
        let Casa(_d, b, _) = casa();
        let a = format!("{b}/regras.json");
        let marcas: Vec<String> = (0..16).map(|n| format!("[{n}]")).collect();
        por(&a, &(marcas.concat() + &"x".repeat(100_000)));
        std::thread::scope(|s| {
            for m in &marcas {
                let (a, b) = (&a, &b);
                s.spawn(move || loop {
                    let antes = lido(b, a).unwrap();
                    if trocar(b, a, Some(&antes), &antes.replace(m, "")) == Ok(Dentro::Ok(true)) {
                        break;
                    }
                });
            }
        });
        assert_eq!(lido(&b, &a).unwrap(), "x".repeat(100_000));
        assert_eq!(fs::read_dir(&b).unwrap().count(), 2, "sobrou temporário");
    }

    #[test]
    fn atalho_para_dentro_vale_e_quem_muda_e_o_arquivo() {
        let Casa(_d, b, _) = casa();
        por(&format!("{b}/moldes/de verdade.md"), "a");
        symlink(format!("{b}/moldes/de verdade.md"), format!("{b}/atalho.md")).unwrap();
        assert_eq!(lido(&b, &format!("{b}/atalho.md")).as_deref(), Some("a"));
        assert_eq!(trocar(&b, &format!("{b}/atalho.md"), Some("a"), "b"), Ok(Dentro::Ok(true)));
        assert_eq!(fs::read_to_string(format!("{b}/moldes/de verdade.md")).unwrap(), "b");
        assert!(fs::symlink_metadata(format!("{b}/atalho.md")).unwrap().file_type().is_symlink());
        // As próprias notas podem estar atrás de um atalho.
        let outro = format!("{b} de sempre");
        symlink(&b, &outro).unwrap();
        assert_eq!(lido(&outro, &format!("{outro}/atalho.md")).as_deref(), Some("b"));
        assert_eq!(mover(&outro, &format!("{outro}/atalho.md"), &format!("{outro}/moldes/atalho.md")), Ok(Dentro::Ok(())));
    }

    /// Todo pedido com raiz, com o atalho em cada degrau do caminho: nada sai e nada entra.
    #[test]
    fn atalho_para_fora_nao_passa_em_nenhum_degrau_de_nenhum_pedido() {
        let Casa(_d, b, f) = casa();
        por(&format!("{f}/a/b/alvo.txt"), RESERVADO);
        por(&format!("{b}/nota.md"), "n");
        fs::create_dir_all(format!("{b}/um/dois")).unwrap();
        symlink(format!("{f}/a"), format!("{b}/a")).unwrap();
        symlink(format!("{f}/a/b"), format!("{b}/um/b")).unwrap();
        symlink(format!("{f}/a/b/alvo.txt"), format!("{b}/um/dois/alvo.txt")).unwrap();
        for c in ["a/b/alvo.txt", "um/b/alvo.txt", "um/dois/alvo.txt", "../fora/a/b/alvo.txt", "um/../../fora/a/b/alvo.txt"] {
            let c = format!("{b}/{c}");
            assert_eq!(ler(&b, &c), Ok(Dentro::Fora), "{c}");
            assert_eq!(trocar(&b, &c, Some(RESERVADO), "x"), Ok(Dentro::Fora), "{c}");
        }
        for pasta in ["a", "a/nova", "um/b", "../fora"] {
            let c = format!("{b}/{pasta}/novo.txt");
            assert_eq!(trocar(&b, &c, None, "x"), Ok(Dentro::Fora), "{c}");
            assert_eq!(mover(&b, &format!("{b}/nota.md"), &c), Ok(Dentro::Fora), "para {c}");
        }
        for c in ["a/b/alvo.txt", "a/b", "um/b/alvo.txt", "../fora/a"] {
            assert_eq!(mover(&b, &format!("{b}/{c}"), &format!("{b}/veio")), Ok(Dentro::Fora), "de {c}");
        }
        assert_eq!(apagar(&b, &format!("{b}/um/b/alvo.txt")), Ok(Dentro::Fora));
        // O atalho em si é da pasta: apagar tira só ele.
        assert_eq!(apagar(&b, &format!("{b}/um/dois/alvo.txt")), Ok(Dentro::Ok(())));
        assert_eq!(fs::read_to_string(format!("{f}/a/b/alvo.txt")).unwrap(), RESERVADO);
        assert_eq!(fs::read_dir(format!("{f}/a")).unwrap().count(), 1, "algo nasceu lá fora");
        assert_eq!(fs::read_to_string(format!("{b}/nota.md")).unwrap(), "n");
    }

    /// Alguém troca a pasta por um atalho, sem parar, enquanto se lê, grava e move.
    #[test]
    fn a_troca_no_meio_nao_deixa_ler_gravar_nem_mover_la_fora() {
        let Casa(_d, b, f) = casa();
        por(&format!("{f}/prompt.txt"), RESERVADO);
        por(&format!("{b}/a/prompt.txt"), "Siga.");
        symlink(&f, format!("{b}/atalho")).unwrap();
        let parar = AtomicBool::new(false);
        std::thread::scope(|s| {
            s.spawn(|| {
                let c = |p: &str| std::ffi::CString::new(format!("{b}/{p}")).unwrap();
                let (a, l) = (c("a"), c("atalho"));
                while !parar.load(Ordering::Relaxed) {
                    // SAFETY: renameat2(2) com a troca dos dois nomes de uma vez (2 = RENAME_EXCHANGE).
                    #[cfg(target_os = "linux")]
                    unsafe { libc::syscall(libc::SYS_renameat2, libc::AT_FDCWD, a.as_ptr(), libc::AT_FDCWD, l.as_ptr(), 2u32) };
                }
            });
            let (mut dentro, mut fora) = (0, 0);
            let mut vazou = 0;
            for n in 0..20_000 {
                match ler(&b, &format!("{b}/a/prompt.txt")) {
                    Ok(Dentro::Ok(t)) => {
                        // A conta sai no fim: parar aqui deixaria a outra linha trocando para sempre.
                        if t.as_deref() == Some(RESERVADO) { vazou += 1 } else { dentro += 1 }
                    }
                    Ok(Dentro::Fora) => fora += 1,
                    Err(_) => {}
                }
                if n % 20 == 0 {
                    let novo = format!("{b}/a/n{n}.txt");
                    let _ = trocar(&b, &novo, None, "x");
                    let _ = mover(&b, &novo, &format!("{b}/a/m{n}.txt"));
                }
            }
            parar.store(true, Ordering::Relaxed);
            assert_eq!(vazou, 0, "leu lá fora");
            #[cfg(target_os = "linux")]
            assert!(dentro > 100 && fora > 100, "a troca não aconteceu: {dentro} dentro e {fora} fora");
        });
        let la: Vec<_> = fs::read_dir(&f).unwrap().map(|e| e.unwrap().file_name()).collect();
        assert_eq!(la, ["prompt.txt"], "algo foi gravado ou movido para fora");
        assert_eq!(fs::read_to_string(format!("{f}/prompt.txt")).unwrap(), RESERVADO);
    }

    #[test]
    fn um_cano_no_lugar_do_arquivo_nao_prende() {
        let Casa(_d, b, _) = casa();
        let c = format!("{b}/prompt.txt");
        let nome = std::ffi::CString::new(c.clone()).unwrap();
        // SAFETY: mkfifo(3) com um caminho terminado em zero.
        assert_eq!(unsafe { libc::mkfifo(nome.as_ptr(), 0o600) }, 0);
        assert!(ler(&b, &c).unwrap_err().contains("não é um arquivo comum"));
    }

    #[test]
    fn gravar_nao_passa_por_atalho_deixado_no_lugar_do_temporario() {
        let Casa(_d, b, f) = casa();
        por(&format!("{f}/vitima.txt"), "intacta");
        let a = format!("{b}/regras.json");
        por(&a, "velho");
        symlink(format!("{f}/vitima.txt"), format!("{b}/.regras.json.{}.tmp", std::process::id())).unwrap();
        assert_eq!(trocar(&b, &a, Some("velho"), "novo"), Ok(Dentro::Ok(true)));
        assert_eq!(fs::read_to_string(format!("{f}/vitima.txt")).unwrap(), "intacta");
        assert!(!fs::symlink_metadata(&a).unwrap().file_type().is_symlink());
    }
}
