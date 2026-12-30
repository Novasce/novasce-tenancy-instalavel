//! Comandos curtos do host, sem terminal: o `git` e a conferência das CLIs
//! (`--version` e `--help`). Têm prazo, não têm entrada e não conseguem pedir
//! senha: rodam numa sessão própria, sem terminal de controle.

use std::io::{self, Read};
use std::path::Path;
use std::process::{Child, Command, ExitStatus, Stdio};
use std::sync::mpsc;
use std::thread;
use std::time::{Duration, Instant};

use serde::Serialize;

pub const PRAZO_DO_GIT: Duration = Duration::from_secs(120);
/// O mesmo da tela (CP-CON-05).
pub const PRAZO_DA_CLI: Duration = Duration::from_secs(5);
const LIMITE_DA_SAIDA: u64 = 4 * 1024 * 1024;

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct SaidaDoGit {
    pub codigo: i32,
    pub saida: String,
    pub erro: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(untagged)]
pub enum RespostaDaCli {
    Respondeu { codigo: i32, saida: String },
    Esgotou { esgotou: bool },
}

enum Fim {
    Saiu { status: ExitStatus, saida: String, erro: String },
    Esgotou,
}

fn em_thread(leitor: Option<impl Read + Send + 'static>) -> mpsc::Receiver<String> {
    let (manda, recebe) = mpsc::channel();
    thread::spawn(move || {
        let mut bytes = Vec::new();
        if let Some(mut l) = leitor {
            let _ = l.by_ref().take(LIMITE_DA_SAIDA).read_to_end(&mut bytes);
            // O que passa do limite é lido e jogado fora, para o programa não travar escrevendo.
            let _ = io::copy(&mut l, &mut io::sink());
        }
        let _ = manda.send(String::from_utf8_lossy(&bytes).into_owned());
    });
    recebe
}

#[cfg(unix)]
fn isolar(cmd: &mut Command) {
    use std::os::unix::process::CommandExt;
    // SAFETY: setsid(2) é segura entre o fork e o exec.
    unsafe {
        cmd.pre_exec(|| {
            if libc::setsid() < 0 {
                return Err(io::Error::last_os_error());
            }
            Ok(())
        });
    }
}

#[cfg(windows)]
fn isolar(cmd: &mut Command) {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    cmd.creation_flags(CREATE_NO_WINDOW);
}

#[cfg(unix)]
fn matar(filho: &mut Child) {
    // SAFETY: o filho é líder do próprio grupo (setsid) e ainda não foi recolhido.
    unsafe { libc::killpg(filho.id() as i32, libc::SIGKILL) };
    let _ = filho.wait();
}

#[cfg(windows)]
fn matar(filho: &mut Child) {
    let _ = filho.kill();
    let _ = filho.wait();
}

/// Lança um programa da área de trabalho e deixa seguir: ele nunca é encerrado daqui. Com `conferir`, sair com
/// erro no primeiro segundo e meio é falha.
pub fn lancar(cmd: &mut Command, conferir: bool) -> Result<(), String> {
    isolar(cmd);
    let nome = cmd.get_program().to_string_lossy().into_owned();
    let mut filho = cmd.stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null()).spawn().map_err(|e| format!("{nome}: {e}"))?;
    let fim = Instant::now() + Duration::from_millis(1500);
    while conferir && Instant::now() < fim {
        match filho.try_wait() {
            Ok(Some(s)) if s.success() => return Ok(()),
            Ok(Some(_)) => return Err("o sistema não abriu a pasta".into()),
            _ => thread::sleep(Duration::from_millis(20)),
        }
    }
    thread::spawn(move || filho.wait());
    Ok(())
}

fn rodar(cmd: &mut Command, prazo: Duration) -> io::Result<Fim> {
    isolar(cmd);
    let mut filho = cmd.stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::piped()).spawn()?;
    let (saida, erro) = (em_thread(filho.stdout.take()), em_thread(filho.stderr.take()));
    let fim = Instant::now() + prazo;
    let status = loop {
        if let Some(s) = filho.try_wait()? {
            break s;
        }
        if Instant::now() >= fim {
            matar(&mut filho);
            return Ok(Fim::Esgotou);
        }
        thread::sleep(Duration::from_millis(10));
    };
    // Um neto pode ficar com a saída aberta: espera um pouco e segue com o que veio.
    let resto = Duration::from_secs(1);
    Ok(Fim::Saiu { status, saida: saida.recv_timeout(resto).unwrap_or_default(), erro: erro.recv_timeout(resto).unwrap_or_default() })
}

/// O `git` do PATH da pessoa, nunca por caminho fixo.
pub fn git(pasta: &Path, args: &[impl AsRef<std::ffi::OsStr>]) -> SaidaDoGit {
    if !pasta.is_dir() {
        return SaidaDoGit { codigo: 128, saida: String::new(), erro: format!("a pasta não existe: {}", pasta.display()) };
    }
    let mut cmd = Command::new("git");
    cmd.args(args).current_dir(pasta).env("GIT_TERMINAL_PROMPT", "0");
    match rodar(&mut cmd, PRAZO_DO_GIT) {
        Ok(Fim::Saiu { status, saida, erro }) => SaidaDoGit { codigo: status.code().unwrap_or(-1), saida, erro },
        Ok(Fim::Esgotou) => SaidaDoGit { codigo: 124, saida: String::new(), erro: format!("o git não respondeu em {} s", PRAZO_DO_GIT.as_secs()) },
        Err(e) => SaidaDoGit { codigo: 127, saida: String::new(), erro: format!("git não encontrado no PATH: {e}") },
    }
}

/// O nome de uma CLI: letra, número, ponto, hífen e sublinhado. Nada que o shell leia.
pub fn nome_de_cli(cli: &str) -> bool {
    !cli.is_empty() && !cli.starts_with('-') && cli.chars().all(|c| c.is_ascii_alphanumeric() || "._-".contains(c))
}

/// Roda o comando já montado e devolve as duas saídas juntas (há CLI que
/// escreve o `--help` na saída de erro).
pub fn cli(cmd: &mut Command, prazo: Duration) -> RespostaDaCli {
    match rodar(cmd, prazo) {
        Ok(Fim::Saiu { status, saida, erro }) => RespostaDaCli::Respondeu { codigo: status.code().unwrap_or(-1), saida: saida + &erro },
        Ok(Fim::Esgotou) => RespostaDaCli::Esgotou { esgotou: true },
        Err(_) => RespostaDaCli::Respondeu { codigo: 127, saida: String::new() },
    }
}

#[cfg(test)]
mod testes {
    use super::*;

    #[test]
    fn nome_de_cli_sem_nada_do_shell() {
        assert!(nome_de_cli("claude"));
        assert!(nome_de_cli("codex-cli_1.2"));
        for ruim in ["", "-c", "claude; ls", "a b", "$(x)", "../x", "a/b"] {
            assert!(!nome_de_cli(ruim), "{ruim}");
        }
    }

    #[cfg(unix)]
    #[test]
    fn prazo_encerra_o_grupo_inteiro() {
        let inicio = Instant::now();
        let r = cli(Command::new("sh").args(["-c", "sleep 30 & sleep 30"]), Duration::from_millis(300));
        assert_eq!(r, RespostaDaCli::Esgotou { esgotou: true });
        assert!(inicio.elapsed() < Duration::from_secs(3));
    }

    #[cfg(unix)]
    #[test]
    fn saida_grande_nao_trava() {
        let r = cli(Command::new("sh").args(["-c", "head -c 9000000 /dev/zero | tr '\\0' a; exit 3"]), Duration::from_secs(20));
        match r {
            RespostaDaCli::Respondeu { codigo, saida } => {
                assert_eq!(codigo, 3);
                assert_eq!(saida.len() as u64, LIMITE_DA_SAIDA);
            }
            outro => panic!("{outro:?}"),
        }
    }
}
