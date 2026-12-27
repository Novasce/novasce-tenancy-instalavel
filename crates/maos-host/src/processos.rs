//! A tabela de processos do host por `/proc` e o sinal com conferência do início.
//!
//! O início de um processo é a identidade desta ligada da máquina (`boot_id`) mais
//! o campo 22 do `stat` (em jiffies desde que ela ligou), escrito como
//! `<boot>+<jiffies>`. Pid igual com início diferente é outro processo: não recebe
//! sinal. A hora em que a máquina ligou (`btime`) não serve de identidade: ela muda
//! de um segundo quando o relógio é acertado.

use std::fs;
use std::os::fd::{AsRawFd, FromRawFd, OwnedFd};
use std::path::Path;

pub use maos_comum::protocolo::{Processo, Recusa, Sinal, MARCA};

fn numero(s: Sinal) -> i32 {
    match s {
        Sinal::Hup => libc::SIGHUP,
        Sinal::Term => libc::SIGTERM,
        Sinal::Kill => libc::SIGKILL,
    }
}

/// Os campos do `/proc/<pid>/stat` que importam. O nome do programa fica entre
/// parênteses e pode ter espaço e parêntese: corta pelo último `)`.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Stat {
    /// Já acabou e só espera o pai recolher (zumbi): não roda nem recebe sinal.
    pub acabou: bool,
    pub ppid: i32,
    pub pgid: i32,
    pub sid: i32,
    pub jiffies: u64,
}

pub fn ler_stat(texto: &str) -> Option<Stat> {
    let fim = texto.rfind(')')?;
    let campos: Vec<&str> = texto[fim + 1..].split_whitespace().collect();
    // campos[0] é o estado (campo 3); ppid é o 4, pgrp o 5, session o 6, starttime o 22.
    Some(Stat {
        acabou: matches!(*campos.first()?, "Z" | "X"),
        ppid: campos.get(1)?.parse().ok()?,
        pgid: campos.get(2)?.parse().ok()?,
        sid: campos.get(3)?.parse().ok()?,
        jiffies: campos.get(19)?.parse().ok()?,
    })
}

/// O que vale para a tabela inteira: a identidade desta ligada, a hora dela e o tique.
#[derive(Debug, Clone)]
pub struct Maquina {
    boot: String,
    ligou_em: Option<i64>,
    tiques_por_segundo: u64,
}

impl Maquina {
    pub fn ler() -> Option<Self> {
        let id = fs::read_to_string("/proc/sys/kernel/random/boot_id").ok()?;
        let boot: String = id.trim().chars().filter(|c| *c != '-').take(12).collect();
        if boot.is_empty() {
            return None;
        }
        let ligou_em = fs::read_to_string("/proc/stat")
            .ok()
            .and_then(|s| s.lines().find_map(|l| l.strip_prefix("btime ")).and_then(|v| v.trim().parse::<i64>().ok()));
        // SAFETY: sysconf(3) só lê uma constante do sistema.
        let tiques = unsafe { libc::sysconf(libc::_SC_CLK_TCK) };
        Some(Self { boot, ligou_em, tiques_por_segundo: if tiques > 0 { tiques as u64 } else { 100 } })
    }

    pub fn inicio(&self, jiffies: u64) -> String {
        format!("{}+{jiffies}", self.boot)
    }

    fn comecou_em(&self, jiffies: u64) -> Option<i64> {
        Some(self.ligou_em? * 1000 + (jiffies * 1000 / self.tiques_por_segundo) as i64)
    }
}

/// O valor da marca num `environ` (pares `NOME=valor` separados por `\0`).
pub fn marca_do_ambiente(environ: &[u8]) -> Option<String> {
    let prefixo = format!("{MARCA}=");
    environ
        .split(|b| *b == 0)
        .find_map(|par| par.strip_prefix(prefixo.as_bytes()))
        .map(|v| String::from_utf8_lossy(v).into_owned())
}

pub fn argv_do_cmdline(cmdline: &[u8]) -> Vec<String> {
    cmdline
        .split(|b| *b == 0)
        .filter(|p| !p.is_empty())
        .map(|p| String::from_utf8_lossy(p).into_owned())
        .collect()
}

/// `Pss:` de `smaps_rollup`, em MB.
pub fn mb_do_smaps(texto: &str) -> Option<f64> {
    let kb: f64 = texto.lines().find_map(|l| l.strip_prefix("Pss:"))?.trim().trim_end_matches("kB").trim().parse().ok()?;
    Some((kb / 1024.0 * 10.0).round() / 10.0)
}

fn ler_um(raiz: &Path, pid: i32, maquina: &Maquina) -> Option<Processo> {
    let dir = raiz.join(pid.to_string());
    let st = ler_stat(&fs::read_to_string(dir.join("stat")).ok()?)?;
    if st.acabou {
        return None;
    }
    let marca = fs::read(dir.join("environ")).ok().and_then(|b| marca_do_ambiente(&b));
    Some(Processo {
        pid,
        ppid: st.ppid,
        pgid: st.pgid,
        sid: st.sid,
        inicio: maquina.inicio(st.jiffies),
        comecou_em: maquina.comecou_em(st.jiffies),
        argv: fs::read(dir.join("cmdline")).map(|b| argv_do_cmdline(&b)).unwrap_or_default(),
        // A conta da memória passa por todas as páginas do processo: só para as sessões do app.
        mb: marca.as_ref().and_then(|_| fs::read_to_string(dir.join("smaps_rollup")).ok()).and_then(|t| mb_do_smaps(&t)),
        marca,
    })
}

/// A tabela inteira. Processo que some no meio da leitura fica de fora.
pub fn tabela() -> Vec<Processo> {
    let Some(maquina) = Maquina::ler() else { return Vec::new() };
    let raiz = Path::new("/proc");
    let Ok(entradas) = fs::read_dir(raiz) else { return Vec::new() };
    let mut lista: Vec<Processo> = entradas
        .filter_map(|e| e.ok()?.file_name().to_str()?.parse::<i32>().ok())
        .filter_map(|pid| ler_um(raiz, pid, &maquina))
        .collect();
    lista.sort_by_key(|p| p.pid);
    lista
}

/// O início atual de um pid, ou None se ele não existe mais.
pub fn inicio_de(pid: i32) -> Option<String> {
    let st = ler_stat(&fs::read_to_string(format!("/proc/{pid}/stat")).ok()?).filter(|s| !s.acabou)?;
    Some(Maquina::ler()?.inicio(st.jiffies))
}

fn conferir(pid: i32, esperado: &str) -> Result<(), Recusa> {
    if pid <= 1 {
        return Err(Recusa::Proibido);
    }
    match inicio_de(pid) {
        None => Err(Recusa::Saiu),
        Some(i) if i != esperado => Err(Recusa::OutroProcesso),
        Some(_) => Ok(()),
    }
}

/// Um processo preso por um descritor (`pidfd`): o sinal mandado por ele nunca cai
/// em outro que tenha herdado o pid. None no sistema sem `pidfd` (antes do Linux 5.3).
fn prender(pid: i32) -> Option<OwnedFd> {
    // SAFETY: pidfd_open(2) só recebe números; o descritor novo é nosso.
    let fd = unsafe { libc::syscall(libc::SYS_pidfd_open, pid, 0) };
    (fd >= 0).then(|| unsafe { OwnedFd::from_raw_fd(fd as i32) })
}

/// `PIDFD_SIGNAL_PROCESS_GROUP` (Linux 6.9): o sinal vai ao grupo de que o processo é líder.
const AO_GRUPO: libc::c_ulong = 1 << 2;

/// Prende, confere e só então manda, pelo que foi preso: a conferência vale para
/// quem recebe. Sem `pidfd`, sobra o instante entre conferir e mandar.
fn mandar(pid: i32, inicio: &str, s: Sinal, grupo: bool) -> Result<(), Recusa> {
    let preso = if pid > 1 { prender(pid) } else { None };
    conferir(pid, inicio)?;
    let erro = || std::io::Error::last_os_error().raw_os_error().unwrap_or(-1);
    if let Some(fd) = preso {
        // SAFETY: pidfd_send_signal(2) com um descritor vivo e sem dados a mais.
        let r = unsafe { libc::syscall(libc::SYS_pidfd_send_signal, fd.as_raw_fd(), numero(s), std::ptr::null::<libc::siginfo_t>(), if grupo { AO_GRUPO } else { 0 }) };
        if r == 0 {
            return Ok(());
        }
        match erro() {
            // O sistema não tem a chamada, ou não tem a do grupo: vai pelo pid, já conferido.
            libc::ENOSYS | libc::EINVAL => {}
            libc::ESRCH => return Err(Recusa::Saiu),
            e => return Err(Recusa::Falhou(e)),
        }
    }
    // SAFETY: kill(2) e killpg(2) com número positivo conferido acima; não tocam memória.
    let r = unsafe { if grupo { libc::killpg(pid, numero(s)) } else { libc::kill(pid, numero(s)) } };
    if r == 0 { Ok(()) } else { Err(Recusa::Falhou(erro())) }
}

/// Sinal para um processo, só se ele ainda é o mesmo.
pub fn sinal(pid: i32, inicio: &str, s: Sinal) -> Result<(), Recusa> {
    mandar(pid, inicio, s, false)
}

/// Sinal para o grupo de que o processo é líder, conferindo o líder.
pub fn sinal_ao_grupo(lider: i32, inicio: &str, s: Sinal) -> Result<(), Recusa> {
    mandar(lider, inicio, s, true)
}

#[cfg(test)]
mod testes {
    use super::*;

    #[test]
    fn stat_com_parentese_e_espaco_no_nome() {
        let t = "4242 (meu (prog) x) S 10 4242 4242 34816 4242 4194560 1 0 0 0 0 0 0 0 20 0 1 0 987654 1000 100 0";
        assert_eq!(ler_stat(t), Some(Stat { acabou: false, ppid: 10, pgid: 4242, sid: 4242, jiffies: 987654 }));
    }

    #[test]
    fn zumbi_ja_acabou() {
        assert!(ler_stat("7 (sleep) Z 1 7 7 0 -1 4 0 0 0 0 0 0 0 0 20 0 1 0 55 0 0").unwrap().acabou);
    }

    #[test]
    fn so_a_marca_sai_do_ambiente() {
        let env = b"HOME=/home/lia\0CHAVE_DE_EXEMPLO=valor-de-exemplo\0TENANCY_SESSAO=s7\0";
        assert_eq!(marca_do_ambiente(env), Some("s7".into()));
        assert_eq!(marca_do_ambiente(b"HOME=/home/lia\0"), None);
    }

    #[test]
    fn memoria_pelo_pss() {
        assert_eq!(mb_do_smaps("Rss:  20480 kB\nPss:  10240 kB\n"), Some(10.0));
    }
}
