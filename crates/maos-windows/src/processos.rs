//! A árvore de uma sessão num Job Object. Tudo o que a sessão abrir (a CLI, o shell dela, o que eles abrirem) nasce no
//! mesmo job, e encerrar a sessão é encerrar o job: no Windows não há SIGTERM para a árvore.
//!
//! Encerrar: primeiro pede (Ctrl+Break ao grupo da raiz, que nasce com grupo próprio), olha a cada 100 ms até o prazo e
//! só então força (`TerminateJobObject`). O job leva `KILL_ON_JOB_CLOSE`: se o app cair, a árvore cai junto.

use std::ffi::c_void;
use std::io;
use std::mem::{size_of, zeroed};
use std::os::windows::io::AsRawHandle;
use std::os::windows::process::CommandExt;
use std::process::{Child, Command};
use std::thread::sleep;
use std::time::{Duration, Instant};

use windows_sys::Win32::Foundation::{CloseHandle, FILETIME, HANDLE, INVALID_HANDLE_VALUE, STILL_ACTIVE};
use windows_sys::Win32::System::Console::{GenerateConsoleCtrlEvent, CTRL_BREAK_EVENT};
use windows_sys::Win32::System::Diagnostics::ToolHelp::{
    CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, Thread32First, Thread32Next, PROCESSENTRY32W,
    TH32CS_SNAPPROCESS, TH32CS_SNAPTHREAD, THREADENTRY32,
};
use windows_sys::Win32::System::JobObjects::{
    AssignProcessToJobObject, CreateJobObjectW, JobObjectBasicAccountingInformation, JobObjectBasicProcessIdList,
    JobObjectExtendedLimitInformation, QueryInformationJobObject, SetInformationJobObject, TerminateJobObject,
    JOBOBJECT_BASIC_ACCOUNTING_INFORMATION, JOBOBJECT_BASIC_PROCESS_ID_LIST, JOBOBJECT_EXTENDED_LIMIT_INFORMATION,
    JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE,
};
use windows_sys::Win32::System::Threading::{
    GetCurrentProcessId, GetExitCodeProcess, GetProcessTimes, OpenProcess, OpenThread, ResumeThread, CREATE_NEW_PROCESS_GROUP,
    CREATE_SUSPENDED, PROCESS_QUERY_LIMITED_INFORMATION, PROCESS_SET_QUOTA, PROCESS_TERMINATE, THREAD_SUSPEND_RESUME,
};

pub use maos_comum::protocolo::MARCA;

/// Quanto a sessão tem para sair sozinha depois do pedido (a mesma régua do CP-PRC-02).
pub const PRAZO_PADRAO: Duration = Duration::from_secs(3);

struct Job(HANDLE);

// O handle do job é do processo inteiro, e as chamadas de job do Windows valem de qualquer thread.
unsafe impl Send for Job {}
unsafe impl Sync for Job {}

impl Drop for Job {
    fn drop(&mut self) {
        unsafe { CloseHandle(self.0) };
    }
}

/// O que o encerrar fez, para a tela e para o registro.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Encerramento {
    /// O Ctrl+Break chegou ao grupo (sem console em comum, não chega, e o prazo corre igual).
    pub pediu: bool,
    /// Passou do prazo e o job foi encerrado à força.
    pub forcou: bool,
    pub levou: Duration,
    /// Processos do job ainda vivos no fim (o esperado é zero).
    pub sobraram: u32,
}

/// Os filhos que ainda não estão em `dentro`. O Windows reaproveita o pid e não corrige o pai de quem o perdeu: um
/// programa alheio pode apontar para o pid da raiz. Filho de verdade nasceu depois do pai, e o pid do pai não é hoje de
/// outro processo; na dúvida, fica de fora.
pub fn filhos_de_verdade(dentro: &[(u32, Option<u64>)], tabela: &[Processo], nasceu: impl Fn(u32) -> Option<u64>) -> Vec<(u32, Option<u64>)> {
    tabela
        .iter()
        .filter(|p| !dentro.iter().any(|(d, _)| *d == p.pid))
        .filter_map(|p| {
            let pai = dentro.iter().find(|(d, _)| *d == p.ppid)?.1?;
            if nasceu(p.ppid).is_some_and(|hoje| hoje != pai) {
                return None;
            }
            let filho = nasceu(p.pid)?;
            (filho >= pai).then_some((p.pid, Some(filho)))
        })
        .collect()
}

/// A árvore de uma sessão: o job que segura todos os processos dela.
pub struct Arvore {
    job: Job,
}

impl Arvore {
    /// Um job novo com um processo que já nasceu, e com quem ele já tiver aberto.
    ///
    /// O terminal (ConPTY, pelo `portable-pty`) não deixa nascer suspenso: entre o nascer e o entrar no job, a raiz
    /// poderia abrir um filho de fora. Por isso, depois da raiz, os filhos que já existirem entram também, até não
    /// aparecer nenhum novo. Dali em diante todo filho nasce dentro.
    pub fn adotar(raiz: u32) -> io::Result<Self> {
        let arvore = Arvore { job: criar_job()? };
        // Quem abriu o terminal ainda segura o processo da raiz: o pid dela não volta como outro.
        let hora = nasceu(raiz);
        if let Err(e) = arvore.por(raiz, hora) {
            // Um comando curto pode acabar antes de entrar: não há árvore para segurar, e a saída dele ainda vale.
            return if vivo(raiz) { Err(e) } else { Ok(arvore) };
        }
        let mut dentro = vec![(raiz, hora)];
        for _ in 0..10 {
            let novos = filhos_de_verdade(&dentro, &listar(), nasceu);
            if novos.is_empty() {
                break;
            }
            for (p, hora) in novos {
                // Quem já nasceu dentro do job, ou já saiu, não precisa entrar; quem virou outro processo entre a foto e
                // agora, `por` recusa.
                let _ = arvore.por(p, hora);
                dentro.push((p, hora));
            }
        }
        Ok(arvore)
    }

    /// Põe o processo no job só se ele ainda é o que nasceu em `hora`. A conferência e a entrada são pelo mesmo
    /// handle: enquanto ele está aberto, o Windows não dá o pid a outro.
    fn por(&self, pid: u32, hora: Option<u64>) -> io::Result<()> {
        let h = Aberto::abrir(pid, PROCESS_SET_QUOTA | PROCESS_TERMINATE | PROCESS_QUERY_LIMITED_INFORMATION)?;
        if hora.is_none() || h.nasceu() != hora {
            return Err(io::Error::new(io::ErrorKind::NotFound, "o pid já é de outro processo"));
        }
        if unsafe { AssignProcessToJobObject(self.job.0, h.0) } != 0 { Ok(()) } else { Err(io::Error::last_os_error()) }
    }

    /// Pede com `pedir` (chamado de novo no meio do caminho: a CLI de IA só sai no segundo Ctrl+C), espera até o
    /// `prazo` e só então força. Recusa se o app estiver no job.
    pub fn encerrar(&self, prazo: Duration, pedir: &dyn Fn()) -> io::Result<(bool, u32)> {
        let eu = unsafe { GetCurrentProcessId() };
        if !pode_encerrar(&self.pids(), eu, &pais_de(eu)) {
            return Err(io::Error::new(io::ErrorKind::PermissionDenied, "o app está na árvore da sessão: não encerra"));
        }
        let inicio = Instant::now();
        let segundo = prazo / 4;
        let mut pedidos = 1;
        pedir();
        while inicio.elapsed() < prazo && self.vivos_ou_todos() > 0 {
            if pedidos == 1 && inicio.elapsed() >= segundo {
                pedidos = 2;
                pedir();
            }
            sleep(Duration::from_millis(100));
        }
        Ok((self.forcar(), self.vivos()))
    }

    /// Encerra à força quem sobrou. Devolve se precisou.
    pub fn forcar(&self) -> bool {
        if self.vivos_ou_todos() == 0 {
            return false;
        }
        unsafe { TerminateJobObject(self.job.0, 1) };
        let ate = Instant::now() + Duration::from_secs(1);
        while Instant::now() < ate && self.vivos() > 0 {
            sleep(Duration::from_millis(20));
        }
        true
    }

    /// Os processos do job agora.
    pub fn pids(&self) -> Vec<u32> {
        // Cabeçalho (dois u32) e até 4096 ids; no Windows de 64 bits cada id ocupa um usize.
        const MAX: usize = 4096;
        let mut buf = vec![0usize; 1 + MAX];
        let tamanho = (buf.len() * size_of::<usize>()) as u32;
        let ok = unsafe {
            QueryInformationJobObject(
                self.job.0,
                JobObjectBasicProcessIdList,
                buf.as_mut_ptr() as *mut c_void,
                tamanho,
                std::ptr::null_mut(),
            )
        } != 0;
        if !ok {
            return vec![];
        }
        // Os ids lidos pelo ponteiro do buffer inteiro (não pelo campo de um elemento da struct) e pelo deslocamento
        // de verdade do campo: vale em 32 e 64 bits.
        let base = buf.as_ptr() as *const u8;
        let lista = base as *const JOBOBJECT_BASIC_PROCESS_ID_LIST;
        let deslocamento = std::mem::offset_of!(JOBOBJECT_BASIC_PROCESS_ID_LIST, ProcessIdList);
        let cabem = (tamanho as usize - deslocamento) / size_of::<usize>();
        let n = (unsafe { (*lista).NumberOfProcessIdsInList } as usize).min(cabem);
        let ids = unsafe { std::slice::from_raw_parts(base.add(deslocamento) as *const usize, n) };
        ids.iter().map(|p| *p as u32).collect()
    }

    /// Quantos processos do job estão vivos (zero também quando a consulta falha; o encerrar usa `vivos_ou_todos`).
    pub fn vivos(&self) -> u32 {
        self.contar().unwrap_or(0)
    }

    /// Na dúvida, vivo: a consulta que falha não pode pular o encerrar à força e prender o `wait`.
    fn vivos_ou_todos(&self) -> u32 {
        self.contar().unwrap_or(u32::MAX)
    }

    fn contar(&self) -> Option<u32> {
        let mut info: JOBOBJECT_BASIC_ACCOUNTING_INFORMATION = unsafe { zeroed() };
        let ok = unsafe {
            QueryInformationJobObject(
                self.job.0,
                JobObjectBasicAccountingInformation,
                &mut info as *mut _ as *mut c_void,
                size_of::<JOBOBJECT_BASIC_ACCOUNTING_INFORMATION>() as u32,
                std::ptr::null_mut(),
            )
        } != 0;
        ok.then_some(info.ActiveProcesses)
    }
}

/// Uma sessão com a árvore dela num job.
pub struct SessaoNoJob {
    arvore: Arvore,
    filho: Child,
    raiz: u32,
}

/// O app e os pais dele nunca são alvo: o job que os contiver não é encerrado.
pub fn pode_encerrar(pids_do_job: &[u32], eu: u32, pais: &[u32]) -> bool {
    !pids_do_job.iter().any(|p| *p == eu || pais.contains(p))
}

impl SessaoNoJob {
    /// Abre o comando com a marca da sessão, num grupo próprio e já dentro do job: nasce suspenso, entra no job e só
    /// então anda, para nada da árvore escapar.
    pub fn abrir(cmd: &mut Command, marca: &str) -> io::Result<Self> {
        let arvore = Arvore { job: criar_job()? };
        cmd.env(MARCA, marca).creation_flags(CREATE_NEW_PROCESS_GROUP | CREATE_SUSPENDED);
        let mut filho = cmd.spawn()?;
        let raiz = filho.id();
        let ok = unsafe { AssignProcessToJobObject(arvore.job.0, filho.as_raw_handle() as HANDLE) } != 0;
        let falha = if !ok { Some(io::Error::last_os_error()) } else { retomar(raiz).err() };
        if let Some(e) = falha {
            let _ = filho.kill();
            let _ = filho.wait();
            return Err(e);
        }
        Ok(SessaoNoJob { arvore, filho, raiz })
    }

    pub fn raiz(&self) -> u32 {
        self.raiz
    }

    /// Os processos do job agora.
    pub fn pids(&self) -> Vec<u32> {
        self.arvore.pids()
    }

    /// Quantos processos do job estão vivos.
    pub fn vivos(&self) -> u32 {
        self.arvore.vivos()
    }

    /// Pede, espera até `prazo` olhando a cada 100 ms e só então força. Recusa se o app estiver no job.
    pub fn encerrar(&mut self, prazo: Duration) -> io::Result<Encerramento> {
        let eu = unsafe { GetCurrentProcessId() };
        let pais = pais_de(eu);
        if !pode_encerrar(&self.pids(), eu, &pais) {
            return Err(io::Error::new(io::ErrorKind::PermissionDenied, "o app está na árvore da sessão: não encerra"));
        }
        let inicio = Instant::now();
        let pediu = unsafe { GenerateConsoleCtrlEvent(CTRL_BREAK_EVENT, self.raiz) } != 0;
        while inicio.elapsed() < prazo && self.arvore.vivos_ou_todos() > 0 {
            sleep(Duration::from_millis(100));
        }
        let forcou = self.arvore.forcar();
        let _ = self.filho.wait();
        Ok(Encerramento { pediu, forcou, levou: inicio.elapsed(), sobraram: self.vivos() })
    }
}

fn criar_job() -> io::Result<Job> {
    let h = unsafe { CreateJobObjectW(std::ptr::null(), std::ptr::null()) };
    if h.is_null() {
        return Err(io::Error::last_os_error());
    }
    let job = Job(h);
    let mut info: JOBOBJECT_EXTENDED_LIMIT_INFORMATION = unsafe { zeroed() };
    info.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
    let ok = unsafe {
        SetInformationJobObject(
            job.0,
            JobObjectExtendedLimitInformation,
            &info as *const _ as *const c_void,
            size_of::<JOBOBJECT_EXTENDED_LIMIT_INFORMATION>() as u32,
        )
    } != 0;
    if !ok {
        return Err(io::Error::last_os_error());
    }
    Ok(job)
}

/// Solta as threads do processo que nasceu suspenso.
fn retomar(pid: u32) -> io::Result<()> {
    let foto = unsafe { CreateToolhelp32Snapshot(TH32CS_SNAPTHREAD, 0) };
    if foto == INVALID_HANDLE_VALUE {
        return Err(io::Error::last_os_error());
    }
    let mut t: THREADENTRY32 = unsafe { zeroed() };
    t.dwSize = size_of::<THREADENTRY32>() as u32;
    let mut soltas = 0;
    let mut tem = unsafe { Thread32First(foto, &mut t) } != 0;
    while tem {
        if t.th32OwnerProcessID == pid {
            let h = unsafe { OpenThread(THREAD_SUSPEND_RESUME, 0, t.th32ThreadID) };
            if !h.is_null() {
                if unsafe { ResumeThread(h) } != u32::MAX {
                    soltas += 1;
                }
                unsafe { CloseHandle(h) };
            }
        }
        tem = unsafe { Thread32Next(foto, &mut t) } != 0;
    }
    unsafe { CloseHandle(foto) };
    if soltas == 0 {
        return Err(io::Error::new(io::ErrorKind::Other, "nenhuma thread da sessão para soltar"));
    }
    Ok(())
}

/// Um processo do sistema: pid, pai e o executável.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Processo {
    pub pid: u32,
    pub ppid: u32,
    pub exe: String,
}

/// A tabela de processos do sistema (Toolhelp32).
pub fn listar() -> Vec<Processo> {
    let foto = unsafe { CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0) };
    if foto == INVALID_HANDLE_VALUE {
        return vec![];
    }
    let mut p: PROCESSENTRY32W = unsafe { zeroed() };
    p.dwSize = size_of::<PROCESSENTRY32W>() as u32;
    let mut saida = vec![];
    let mut tem = unsafe { Process32FirstW(foto, &mut p) } != 0;
    while tem {
        let fim = p.szExeFile.iter().position(|c| *c == 0).unwrap_or(p.szExeFile.len());
        saida.push(Processo { pid: p.th32ProcessID, ppid: p.th32ParentProcessID, exe: String::from_utf16_lossy(&p.szExeFile[..fim]) });
        tem = unsafe { Process32NextW(foto, &mut p) } != 0;
    }
    unsafe { CloseHandle(foto) };
    saida
}

/// Os pais de um processo, do mais perto ao mais longe (sem repetir, para o pid reaproveitado não girar em volta).
pub fn pais_de(pid: u32) -> Vec<u32> {
    let tabela = listar();
    let mut pais = vec![];
    let mut aqui = pid;
    while let Some(p) = tabela.iter().find(|p| p.pid == aqui) {
        if p.ppid == 0 || p.ppid == aqui || pais.contains(&p.ppid) {
            break;
        }
        pais.push(p.ppid);
        aqui = p.ppid;
    }
    pais
}

/// Um processo aberto: o que se pergunta e o que se faz por aqui é sempre com o mesmo.
struct Aberto(HANDLE);

impl Drop for Aberto {
    fn drop(&mut self) {
        unsafe { CloseHandle(self.0) };
    }
}

impl Aberto {
    fn abrir(pid: u32, acesso: u32) -> io::Result<Self> {
        let h = unsafe { OpenProcess(acesso, 0, pid) };
        if h.is_null() { Err(io::Error::last_os_error()) } else { Ok(Aberto(h)) }
    }

    fn nasceu(&self) -> Option<u64> {
        let zero = FILETIME { dwLowDateTime: 0, dwHighDateTime: 0 };
        let (mut criado, mut saiu, mut nucleo, mut usuario) = (zero, zero, zero, zero);
        let ok = unsafe { GetProcessTimes(self.0, &mut criado, &mut saiu, &mut nucleo, &mut usuario) } != 0;
        ok.then(|| (u64::from(criado.dwHighDateTime) << 32) | u64::from(criado.dwLowDateTime))
    }
}

/// Os 100 nanossegundos desde 1601 em que o processo nasceu: a identidade dele, junto com o pid.
pub fn nasceu(pid: u32) -> Option<u64> {
    Aberto::abrir(pid, PROCESS_QUERY_LIMITED_INFORMATION).ok()?.nasceu()
}

/// O processo ainda roda?
pub fn vivo(pid: u32) -> bool {
    let Ok(h) = Aberto::abrir(pid, PROCESS_QUERY_LIMITED_INFORMATION) else { return false };
    let mut codigo = 0u32;
    unsafe { GetExitCodeProcess(h.0, &mut codigo) != 0 && codigo == STILL_ACTIVE as u32 }
}

#[cfg(test)]
mod testes {
    use super::*;

    #[test]
    fn o_app_e_os_pais_nunca_sao_alvo() {
        assert!(!pode_encerrar(&[10, 20], 20, &[]));
        assert!(!pode_encerrar(&[10, 30], 20, &[30, 40]));
        assert!(pode_encerrar(&[10, 11], 20, &[30, 40]));
    }

    /// O pid trocou de dono entre a conferência e a entrada: o processo de agora fica fora do job e não cai com ele.
    #[test]
    fn pid_que_virou_outro_processo_nao_entra_no_job() {
        let mut alheio = Command::new("ping").args(["-n", "60", "127.0.0.1"]).stdout(std::process::Stdio::null()).spawn().unwrap();
        let hora = nasceu(alheio.id());
        assert!(hora.is_some());
        let arvore = Arvore { job: criar_job().unwrap() };
        for velha in [hora.map(|h| h - 1), None] {
            assert_eq!(arvore.por(alheio.id(), velha).unwrap_err().kind(), io::ErrorKind::NotFound);
            assert_eq!(arvore.pids(), Vec::<u32>::new());
        }
        assert!(!arvore.forcar());
        assert!(vivo(alheio.id()), "o processo alheio caiu com o job");
        arvore.por(alheio.id(), hora).unwrap();
        assert!(arvore.pids().contains(&alheio.id()));
        arvore.forcar();
        alheio.wait().unwrap();
    }

    #[test]
    fn programa_alheio_com_o_pai_de_pid_reaproveitado_fica_de_fora() {
        let p = |pid, ppid| Processo { pid, ppid, exe: "x".into() };
        // O 30 nasceu antes da raiz: o pai dele era outro 10, que já morreu.
        let tabela = [p(10, 1), p(20, 10), p(30, 10), p(40, 10)];
        let hora = |pid| match pid {
            20 => Some(200),
            30 => Some(50),
            _ => None,
        };
        assert_eq!(filhos_de_verdade(&[(10, Some(100))], &tabela, hora), vec![(20, Some(200))]);
        // O 10 já é outro processo: os filhos de agora são do outro.
        let trocado = |pid| if pid == 10 { Some(150) } else { hora(pid) };
        assert_eq!(filhos_de_verdade(&[(10, Some(100))], &tabela, trocado), vec![]);
    }
}
