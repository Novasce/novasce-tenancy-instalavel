//! O cofre do login do OS: o Secret Service (`service=novasce`, conta
//! `tenancy-pessoa`) e, na falta dele, a reserva em arquivo 0600. Daqui só sai
//! presença para log e tela; o valor só serve à troca, do lado do host.
//!
//! A chave de acesso da conta do app mora em outra conta do mesmo cofre
//! (`tenancy-sessao`, em `CofreDaSessao`): entrar no app não troca o login do OS.

use std::fs;
use std::io::{ErrorKind, Read, Write};
use std::os::unix::fs::{OpenOptionsExt, PermissionsExt};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::thread;
use std::time::{Duration, Instant};

pub const SERVICO: &str = "novasce";
pub const CONTA: &str = "tenancy-pessoa";
/// A chave de acesso da conta do app.
pub const SESSAO: &str = "tenancy-sessao";
/// O token deste computador no Tenancy, para aprovar de longe.
pub const MAQUINA: &str = "tenancy-maquina";

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Onde {
    Chaveiro,
    Reserva(PathBuf),
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Presenca {
    Tem(Onde),
    NaoTem,
    /// A reserva existe com permissão aberta a outros: não é lida.
    ReservaAberta(PathBuf),
}

impl Presenca {
    /// O que pode ir para log: nunca o valor.
    pub fn para_log(&self) -> &'static str {
        match self {
            Presenca::Tem(Onde::Chaveiro) => "login no chaveiro",
            Presenca::Tem(Onde::Reserva(_)) => "login na reserva",
            Presenca::NaoTem => "sem login",
            Presenca::ReservaAberta(_) => "reserva com permissão aberta, ignorada",
        }
    }
}

/// O valor, só para a troca. Não implementa Debug nem Display.
pub struct Segredo(String);

impl Segredo {
    pub fn expor_para_a_troca(&self) -> &str {
        &self.0
    }
}

fn ler_reserva(caminho: &Path) -> Result<Option<Segredo>, Presenca> {
    let Ok(meta) = fs::metadata(caminho) else { return Ok(None) };
    if meta.permissions().mode() & 0o077 != 0 {
        return Err(Presenca::ReservaAberta(caminho.to_path_buf()));
    }
    let texto = fs::read_to_string(caminho).unwrap_or_default();
    let valor = texto.trim();
    Ok(if valor.is_empty() { None } else { Some(Segredo(valor.to_string())) })
}

fn ler_chaveiro() -> Option<Segredo> {
    let o = Command::new("secret-tool").args(["lookup", "service", SERVICO, "account", CONTA]).output().ok()?;
    if !o.status.success() {
        return None;
    }
    let valor = String::from_utf8(o.stdout).ok()?.trim().to_string();
    if valor.is_empty() { None } else { Some(Segredo(valor)) }
}

/// O caminho da reserva: `~/.local/state/novasce/tenancy-pessoa`.
pub fn reserva_padrao(home: &Path) -> PathBuf {
    home.join(".local/state/novasce").join(CONTA)
}

/// Lê o login: primeiro o chaveiro (se `usar_chaveiro`), depois a reserva.
pub fn ler(reserva: &Path, usar_chaveiro: bool) -> (Presenca, Option<Segredo>) {
    if usar_chaveiro {
        if let Some(s) = ler_chaveiro() {
            return (Presenca::Tem(Onde::Chaveiro), Some(s));
        }
    }
    match ler_reserva(reserva) {
        Ok(Some(s)) => (Presenca::Tem(Onde::Reserva(reserva.to_path_buf())), Some(s)),
        Ok(None) => (Presenca::NaoTem, None),
        Err(p) => (p, None),
    }
}

/// Quanto o cofre espera a pessoa destrancar o chaveiro.
const PRAZO: Duration = Duration::from_secs(60);

/// A chave de acesso da conta do app, ou o token deste computador: no chaveiro e, na falta dele, na reserva 0600.
pub struct CofreDaSessao {
    conta: &'static str,
    programa: PathBuf,
    reserva: PathBuf,
    prazo: Duration,
}

impl CofreDaSessao {
    pub fn novo(home: &Path) -> Self {
        Self::com("secret-tool".into(), home.join(".local/state/novasce").join(SESSAO), PRAZO)
    }

    /// O token deste computador, na conta dele.
    pub fn da_maquina(home: &Path) -> Self {
        Self::com("secret-tool".into(), home.join(".local/state/novasce").join(MAQUINA), PRAZO).na_conta(MAQUINA)
    }

    pub fn na_conta(self, conta: &'static str) -> Self {
        Self { conta, ..self }
    }

    /// Para as provas: outro programa no lugar do `secret-tool`.
    pub fn com(programa: PathBuf, reserva: PathBuf, prazo: Duration) -> Self {
        Self { conta: SESSAO, programa, reserva, prazo }
    }

    /// O `secret-tool`, com o valor sempre pela entrada, nunca nos argumentos (qualquer
    /// processo da pessoa lê os argumentos dos outros). None: não há chaveiro. Erro: ele não respondeu.
    fn chaveiro(&self, verbo: &[&str], valor: Option<&str>) -> Result<Option<(bool, String)>, String> {
        let mut c = Command::new(&self.programa);
        c.args(verbo).args(["service", SERVICO, "account", self.conta]);
        c.stdin(if valor.is_some() { Stdio::piped() } else { Stdio::null() }).stdout(Stdio::piped()).stderr(Stdio::null());
        let fim = Instant::now() + self.prazo;
        // Só a falta do programa quer dizer que não há chaveiro. Ocupado (acabou de ser trocado), espera;
        // o resto é erro: dizer que não há chaveiro faria a pessoa parecer sem conta.
        let mut filho = loop {
            match c.spawn() {
                Ok(f) => break f,
                Err(e) if matches!(e.kind(), ErrorKind::NotFound | ErrorKind::PermissionDenied) => return Ok(None),
                Err(e) if e.kind() == ErrorKind::ExecutableFileBusy && Instant::now() < fim => thread::sleep(Duration::from_millis(20)),
                Err(e) => return Err(format!("o chaveiro do sistema não abriu: {}", e.kind())),
            }
        };
        if let (Some(v), Some(mut entrada)) = (valor, filho.stdin.take()) {
            // Se ele saiu sem ler, o código de saída diz.
            let _ = entrada.write_all(v.as_bytes());
        }
        let codigo = loop {
            match filho.try_wait() {
                Ok(Some(s)) => break s,
                Ok(None) if Instant::now() < fim => thread::sleep(Duration::from_millis(20)),
                _ => {
                    let _ = filho.kill();
                    let _ = filho.wait();
                    return Err("o chaveiro do sistema não respondeu".into());
                }
            }
        };
        let mut saida = String::new();
        if let Some(mut s) = filho.stdout.take() {
            let _ = s.read_to_string(&mut saida);
        }
        Ok(Some((codigo.success(), saida)))
    }

    fn no_chaveiro(&self) -> Result<Option<String>, String> {
        Ok(self.chaveiro(&["lookup"], None)?.filter(|(ok, _)| *ok).map(|(_, v)| v.trim().to_string()).filter(|v| !v.is_empty()))
    }

    pub fn ler(&self) -> Result<Option<String>, String> {
        if let Some(v) = self.no_chaveiro()? {
            return Ok(Some(v));
        }
        match ler_reserva(&self.reserva) {
            Ok(s) => Ok(s.map(|s| s.0)),
            Err(p) => Err(p.para_log().into()),
        }
    }

    /// Guarda e confere. A cópia que não vale mais sai: a leitura prefere o chaveiro.
    pub fn gravar(&self, valor: &str) -> Result<(), String> {
        let guardou = self.chaveiro(&["store", "--label=Tenancy"], Some(valor))?.is_some_and(|(ok, _)| ok);
        if guardou && self.no_chaveiro()?.as_deref() == Some(valor) {
            return self.apagar_reserva();
        }
        self.chaveiro(&["clear"], None)?;
        self.gravar_reserva(valor).map_err(|e| format!("a reserva do cofre não gravou: {}", e.kind()))?;
        if self.ler()?.as_deref() == Some(valor) { Ok(()) } else { Err("o chaveiro do sistema ficou com uma chave antiga".into()) }
    }

    pub fn apagar(&self) -> Result<(), String> {
        // A reserva sai mesmo se o chaveiro não responder.
        let reserva = self.apagar_reserva();
        self.chaveiro(&["clear"], None)?;
        reserva?;
        if self.no_chaveiro()?.is_some() { Err("o chaveiro do sistema não apagou a chave".into()) } else { Ok(()) }
    }

    fn apagar_reserva(&self) -> Result<(), String> {
        match fs::remove_file(&self.reserva) {
            Err(e) if e.kind() != ErrorKind::NotFound => Err(format!("a reserva do cofre não saiu: {}", e.kind())),
            _ => Ok(()),
        }
    }

    /// Nasce 0600 num nome novo e toma o lugar de uma vez: nunca há um instante aberto a outros.
    fn gravar_reserva(&self, valor: &str) -> std::io::Result<()> {
        if let Some(pasta) = self.reserva.parent() {
            fs::create_dir_all(pasta)?;
        }
        let nova = self.reserva.with_extension(format!("nova-{}", std::process::id()));
        let _ = fs::remove_file(&nova);
        let r = fs::OpenOptions::new().write(true).create_new(true).mode(0o600).open(&nova).and_then(|mut f| {
            f.write_all(valor.as_bytes())?;
            f.sync_all()?;
            fs::rename(&nova, &self.reserva)
        });
        if r.is_err() {
            let _ = fs::remove_file(&nova);
        }
        r
    }
}
