//! Os rascunhos das notas: a cópia do que a pessoa digitou e ainda não está no arquivo, para o
//! texto voltar se o app cair. Ficam na pasta de dados do app neste computador (nunca nas notas,
//! nem no perfil que o Windows leva para a rede), e só o usuário lê.
//!
//! Cada app aberto tem a própria pasta e uma trava que o sistema solta quando ele morre, seja como
//! for. Quem abre depois fica com as pastas sem dono; a de um app vivo não se toca.
//!
//! Um rascunho é um arquivo de linhas, cada uma com a soma dela na frente. A última pode ter ficado
//! pela metade: não vale, e o resto vale. O texto de uma nota nunca entra em mensagem de erro.

use std::fs::{self, File, OpenOptions};
use std::io::{self, Write};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};

use serde::Serialize;
use tauri::{Manager, State};

#[derive(Debug, PartialEq, Serialize)]
pub struct Lido {
    id: String,
    linhas: Vec<String>,
    /// Uma linha do meio não confere: o que vem depois dela não vale.
    inteiro: bool,
}

struct Minha {
    pasta: PathBuf,
    /// Presa enquanto o app vive.
    _trava: File,
}

pub struct Rascunhos {
    /// None: no ensaio, ou sem pasta de dados.
    raiz: Option<PathBuf>,
    minha: Mutex<Option<Minha>>,
}

const FIM: &str = "rascunho";

fn soma(texto: &[u8]) -> u64 {
    texto.iter().fold(0xcbf2_9ce4_8422_2325, |h, b| (h ^ u64::from(*b)).wrapping_mul(0x0100_0000_01b3))
}

fn com_soma(linha: &str) -> Result<String, String> {
    if linha.contains('\n') {
        return Err("a linha do rascunho tem quebra".into());
    }
    Ok(format!("{:016x} {linha}\n", soma(linha.as_bytes())))
}

/// As linhas que conferem, do começo até a primeira que não confere.
fn conferir(bytes: &[u8]) -> (Vec<String>, bool) {
    let mut linhas = Vec::new();
    let mut resto = bytes;
    while let Some(fim) = resto.iter().position(|b| *b == b'\n') {
        let linha = std::str::from_utf8(&resto[..fim]).ok().and_then(|l| {
            let (s, l) = l.split_at_checked(16)?;
            let l = l.strip_prefix(' ')?;
            (u64::from_str_radix(s, 16).ok()? == soma(l.as_bytes())).then(|| l.to_string())
        });
        match linha {
            Some(l) => linhas.push(l),
            None => return (linhas, false),
        }
        resto = &resto[fim + 1..];
    }
    // O pedaço sem fim de linha é a escrita que a queda cortou. A primeira linha vai inteira ou não vai.
    let inteiro = !linhas.is_empty();
    (linhas, inteiro)
}

fn criar_pasta(p: &Path) -> io::Result<()> {
    let mut c = fs::DirBuilder::new();
    c.recursive(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::{DirBuilderExt, PermissionsExt};
        c.mode(0o700).create(p)?;
        fs::set_permissions(p, fs::Permissions::from_mode(0o700))
    }
    #[cfg(not(unix))]
    c.create(p)
}

fn so_minha(o: &mut OpenOptions) -> &mut OpenOptions {
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        o.mode(0o600);
    }
    o
}

/// O nome novo de um arquivo só resiste à falta de luz depois disto. No Windows, o sistema cuida.
fn assentar_a_pasta(p: &Path) {
    if cfg!(unix) {
        let _ = File::open(p).and_then(|d| d.sync_all());
    }
}

fn dizer(e: io::Error) -> String {
    format!("o rascunho não foi: {e}")
}

/// Prende a trava de uma pasta. None: o dono dela está vivo.
fn prender(raiz: &Path, nome: &str) -> io::Result<Option<File>> {
    let f = so_minha(OpenOptions::new().create(true).truncate(false).write(true)).open(raiz.join(format!("{nome}.trava")))?;
    match f.try_lock() {
        Ok(()) => Ok(Some(f)),
        Err(fs::TryLockError::WouldBlock) => Ok(None),
        // Disco que não sabe travar: melhor oferecer de novo do que esconder o texto.
        Err(fs::TryLockError::Error(_)) => Ok(Some(f)),
    }
}

impl Rascunhos {
    pub fn em(raiz: Option<PathBuf>) -> Self {
        Self { raiz, minha: Mutex::new(None) }
    }

    fn raiz(&self) -> Result<&Path, String> {
        self.raiz.as_deref().ok_or_else(|| "sem pasta para os rascunhos".to_string())
    }

    /// A pasta deste app, que nasce na primeira vez. A trava vem antes: pasta à vista já tem dono.
    fn na_minha<T>(&self, f: impl FnOnce(&Path) -> io::Result<T>) -> Result<T, String> {
        let raiz = self.raiz()?;
        let mut minha = self.minha.lock().unwrap_or_else(|e| e.into_inner());
        if minha.as_ref().is_none_or(|m| !m.pasta.is_dir()) {
            *minha = None;
            let nascer = || -> io::Result<Minha> {
                criar_pasta(raiz)?;
                let agora = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_nanos()).unwrap_or(0);
                let nome = format!("{}-{agora:x}", std::process::id());
                let trava = prender(raiz, &nome)?.ok_or_else(|| io::Error::other("a trava já tem dono"))?;
                let pasta = raiz.join(nome);
                criar_pasta(&pasta)?;
                assentar_a_pasta(raiz);
                Ok(Minha { pasta, _trava: trava })
            };
            *minha = Some(nascer().map_err(dizer)?);
        }
        f(&minha.as_ref().expect("acabou de nascer").pasta).map_err(dizer)
    }

    fn arquivo(pasta: &Path, id: &str) -> io::Result<PathBuf> {
        let vale = (1..=64).contains(&id.len()) && id.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit());
        if vale { Ok(pasta.join(format!("{id}.{FIM}"))) } else { Err(io::Error::other("nome que não vale")) }
    }

    /// O arquivo inteiro, de uma vez: ou fica o de antes, ou o novo.
    pub fn comecar(&self, id: &str, linhas: &[String]) -> Result<(), String> {
        let texto = linhas.iter().map(|l| com_soma(l)).collect::<Result<String, _>>()?;
        self.na_minha(|pasta| {
            let alvo = Self::arquivo(pasta, id)?;
            let novo = alvo.with_extension("novo");
            let foi = (|| {
                let mut f = so_minha(OpenOptions::new().create(true).truncate(true).write(true)).open(&novo)?;
                f.write_all(texto.as_bytes())?;
                f.sync_all()?;
                drop(f);
                fs::rename(&novo, &alvo)
            })();
            if foi.is_err() {
                let _ = fs::remove_file(&novo);
            } else {
                assentar_a_pasta(pasta);
            }
            foi
        })
    }

    pub fn somar(&self, id: &str, linha: &str) -> Result<(), String> {
        let texto = com_soma(linha)?;
        self.na_minha(|pasta| {
            let mut f = OpenOptions::new().append(true).open(Self::arquivo(pasta, id)?)?;
            f.write_all(texto.as_bytes())?;
            f.sync_data()
        })
    }

    pub fn apagar(&self, id: &str) -> Result<(), String> {
        self.na_minha(|pasta| match fs::remove_file(Self::arquivo(pasta, id)?) {
            Err(e) if e.kind() != io::ErrorKind::NotFound => Err(e),
            _ => Ok(()),
        })
    }

    /// O que não se lê sai do caminho com outro nome, nunca é apagado.
    pub fn separar(&self, id: &str) -> Result<String, String> {
        let raiz = self.raiz()?;
        self.na_minha(|pasta| {
            let de = Self::arquivo(pasta, id)?;
            let nome = (1..).map(|n| format!("ilegivel-{n}.txt")).find(|n| !raiz.join(n).exists()).expect("sempre há um número");
            fs::rename(de, raiz.join(&nome))?;
            Ok(nome)
        })
    }

    /// Traz para a pasta deste app o que os que morreram deixaram, e lê tudo.
    pub fn ler(&self) -> Result<Vec<Lido>, String> {
        let raiz = self.raiz()?;
        let pastas: Vec<String> = match fs::read_dir(raiz) {
            Err(e) if e.kind() == io::ErrorKind::NotFound => return Ok(Vec::new()),
            Err(e) => return Err(dizer(e)),
            Ok(d) => d.flatten().filter(|e| e.file_type().is_ok_and(|t| t.is_dir())).map(|e| e.file_name().to_string_lossy().into_owned()).collect(),
        };
        self.na_minha(|minha| {
            for nome in pastas {
                let deles = raiz.join(&nome);
                if deles == minha {
                    continue;
                }
                // Uma pasta que não abre não esconde as outras: fica para a próxima abertura.
                let Ok(Some(trava)) = prender(raiz, &nome) else { continue };
                for e in fs::read_dir(&deles).into_iter().flatten().flatten() {
                    let p = e.path();
                    if p.extension().is_some_and(|x| x == FIM) {
                        let livre = (0..).map(|n| minha.join(if n == 0 { e.file_name().to_string_lossy().into_owned() } else { format!("{}{n}.{FIM}", p.file_stem().unwrap_or_default().to_string_lossy()) })).find(|p| !p.exists()).expect("sempre há um número");
                        let _ = fs::rename(&p, livre);
                    } else if p.extension().is_some_and(|x| x == "novo") {
                        // A cópia que não chegou a valer: a de antes está ao lado.
                        let _ = fs::remove_file(&p);
                    }
                }
                assentar_a_pasta(minha);
                // Só vazia: o que o app não conhece fica.
                let _ = fs::remove_dir(&deles);
                if !deles.exists() {
                    let _ = fs::remove_file(raiz.join(format!("{nome}.trava")));
                }
                drop(trava);
            }
            let mut lidos = Vec::new();
            for e in fs::read_dir(minha)?.flatten() {
                let p = e.path();
                if p.extension().is_some_and(|x| x == FIM) {
                    let (linhas, inteiro) = fs::read(&p).map(|b| conferir(&b)).unwrap_or_default();
                    lidos.push(Lido { id: p.file_stem().unwrap_or_default().to_string_lossy().into_owned(), linhas, inteiro });
                }
            }
            lidos.sort_by(|a, b| a.id.cmp(&b.id));
            Ok(lidos)
        })
    }
}

/// No ensaio não há pasta: dado fictício nunca entra na da pessoa.
pub fn do_app(app: &tauri::App) -> Rascunhos {
    let raiz = (crate::mao::tipo_da_mao() != "ensaio").then(|| app.path().app_local_data_dir().ok()).flatten();
    Rascunhos::em(raiz.map(|p| p.join("rascunhos")))
}

/// Fora do fio da janela: o disco pode demorar, e a digitação não espera.
async fn no_fundo<T: Send + 'static>(r: State<'_, Arc<Rascunhos>>, f: impl FnOnce(&Rascunhos) -> Result<T, String> + Send + 'static) -> Result<T, String> {
    let r = r.inner().clone();
    tauri::async_runtime::spawn_blocking(move || f(&r)).await.map_err(|_| "o rascunho parou".to_string())?
}

#[tauri::command]
pub async fn rascunhos_ler(r: State<'_, Arc<Rascunhos>>) -> Result<Vec<Lido>, String> {
    no_fundo(r, |r| r.ler()).await
}

#[tauri::command]
pub async fn rascunho_comecar(r: State<'_, Arc<Rascunhos>>, id: String, linhas: Vec<String>) -> Result<(), String> {
    no_fundo(r, move |r| r.comecar(&id, &linhas)).await
}

#[tauri::command]
pub async fn rascunho_somar(r: State<'_, Arc<Rascunhos>>, id: String, linha: String) -> Result<(), String> {
    no_fundo(r, move |r| r.somar(&id, &linha)).await
}

#[tauri::command]
pub async fn rascunho_apagar(r: State<'_, Arc<Rascunhos>>, id: String) -> Result<(), String> {
    no_fundo(r, move |r| r.apagar(&id)).await
}

#[tauri::command]
pub async fn rascunho_separar(r: State<'_, Arc<Rascunhos>>, id: String) -> Result<String, String> {
    no_fundo(r, move |r| r.separar(&id)).await
}

#[cfg(test)]
mod testes {
    use super::*;

    fn casa(nome: &str) -> PathBuf {
        let p = std::env::temp_dir().join(format!("tenancy rascunhos {nome} {}", std::process::id()));
        let _ = fs::remove_dir_all(&p);
        p.join("dados do app")
    }
    fn linhas(v: &[&str]) -> Vec<String> {
        v.iter().map(|s| s.to_string()).collect()
    }
    fn o_arquivo(raiz: &Path) -> PathBuf {
        let pasta = fs::read_dir(raiz).unwrap().flatten().find(|e| e.path().is_dir()).unwrap().path();
        fs::read_dir(pasta).unwrap().flatten().next().unwrap().path()
    }

    #[test]
    fn quem_abre_depois_fica_com_o_do_morto_e_nao_toca_no_do_vivo() {
        let raiz = casa("dono");
        let a = Rascunhos::em(Some(raiz.clone()));
        assert_eq!(a.ler().unwrap(), vec![]);
        assert!(!raiz.exists(), "ler sem nada não cria pasta");
        a.comecar("aa", &linhas(&["cabeça", "um ç 🙂"])).unwrap();
        a.somar("aa", "dois").unwrap();
        let b = Rascunhos::em(Some(raiz.clone()));
        assert_eq!(b.ler().unwrap(), vec![], "o app vivo não perde o rascunho dele");
        a.somar("aa", "três").unwrap();
        drop(a);
        let certo = vec![Lido { id: "aa".into(), linhas: linhas(&["cabeça", "um ç 🙂", "dois", "três"]), inteiro: true }];
        assert_eq!(b.ler().unwrap(), certo);
        // Caiu de novo sem ninguém escolher: continua lá.
        drop(b);
        let c = Rascunhos::em(Some(raiz.clone()));
        assert_eq!(c.ler().unwrap(), certo);
        c.apagar("aa").unwrap();
        c.apagar("aa").unwrap();
        assert_eq!(c.ler().unwrap(), vec![]);
        fs::remove_dir_all(raiz.parent().unwrap()).unwrap();
    }

    #[test]
    fn cortado_no_fim_vale_ate_ali_e_estragado_no_meio_se_separa() {
        let raiz = casa("cortado");
        let a = Rascunhos::em(Some(raiz.clone()));
        a.comecar("aa", &linhas(&["cabeça", "um", "dois"])).unwrap();
        let p = o_arquivo(&raiz);
        let inteiro = fs::read(&p).unwrap();
        // Qualquer corte: nunca entra em pânico, nunca inventa linha.
        for n in 0..inteiro.len() {
            let (l, bom) = conferir(&inteiro[..n]);
            assert_eq!(l, linhas(&["cabeça", "um", "dois"])[..l.len()]);
            assert_eq!(bom, !l.is_empty());
        }
        let mut ruim = inteiro.clone();
        let no_meio = inteiro.windows(2).position(|w| w == b"um").unwrap();
        ruim[no_meio] = b'x';
        fs::write(&p, &ruim).unwrap();
        assert_eq!(a.ler().unwrap(), vec![Lido { id: "aa".into(), linhas: linhas(&["cabeça"]), inteiro: false }]);
        assert_eq!(a.separar("aa").unwrap(), "ilegivel-1.txt");
        assert_eq!(fs::read(raiz.join("ilegivel-1.txt")).unwrap(), ruim);
        assert_eq!(a.ler().unwrap(), vec![]);
        a.comecar("aa", &linhas(&["outra"])).unwrap();
        assert_eq!(a.separar("aa").unwrap(), "ilegivel-2.txt");
        fs::remove_dir_all(raiz.parent().unwrap()).unwrap();
    }

    #[test]
    fn recusa_nome_e_linha_que_nao_valem_e_a_falha_nao_estraga_o_de_antes() {
        let raiz = casa("nomes");
        let a = Rascunhos::em(Some(raiz.clone()));
        for id in ["", "../fora", "A", "a/b", "a.b", &"a".repeat(65)] {
            assert!(a.comecar(id, &linhas(&["x"])).is_err(), "{id}");
        }
        assert!(a.comecar("aa", &linhas(&["um\ndois"])).is_err());
        assert!(a.somar("aa", "sem começo").is_err());
        a.comecar("aa", &linhas(&["x"])).unwrap();
        // Uma pasta no lugar do arquivo novo faz a escrita falhar.
        let p = o_arquivo(&raiz);
        fs::create_dir(p.with_extension("novo")).unwrap();
        assert!(a.comecar("aa", &linhas(&["y"])).is_err());
        assert_eq!(a.ler().unwrap()[0].linhas, linhas(&["x"]));
        assert!(Rascunhos::em(None).comecar("aa", &[]).is_err());
        fs::remove_dir_all(raiz.parent().unwrap()).unwrap();
    }

    #[cfg(unix)]
    #[test]
    fn so_o_usuario_le() {
        use std::os::unix::fs::PermissionsExt;
        let raiz = casa("modo");
        let a = Rascunhos::em(Some(raiz.clone()));
        a.comecar("aa", &linhas(&["x"])).unwrap();
        let p = o_arquivo(&raiz);
        let modo = |p: &Path| fs::metadata(p).unwrap().permissions().mode() & 0o777;
        assert_eq!((modo(&raiz), modo(p.parent().unwrap()), modo(&p)), (0o700, 0o700, 0o600));
        fs::remove_dir_all(raiz.parent().unwrap()).unwrap();
    }
}
