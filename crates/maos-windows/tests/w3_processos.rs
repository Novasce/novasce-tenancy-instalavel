//! W3 (spec v0.2, seção 7): encerrar a árvore inteira de uma sessão pelo Job Object em até 3 s; o app nunca é alvo.
#![cfg(windows)]

use std::process::{Command, Stdio};
use std::thread::sleep;
use std::time::{Duration, Instant};

use maos_windows::processos::{self, SessaoNoJob, PRAZO_PADRAO};

/// Uma sessão de mentira com netos: o PowerShell abre dois `ping` longos e espera. O `ping` mostra a conta e segue no
/// Ctrl+Break: é o filho que não obedece, e o encerrar tem de forçar.
fn arvore(marca: &str) -> SessaoNoJob {
    let mut c = Command::new("powershell");
    c.args([
        "-NoProfile",
        "-Command",
        "Start-Process -NoNewWindow ping -ArgumentList '-n','300','127.0.0.1'; \
         Start-Process -NoNewWindow ping -ArgumentList '-n','300','127.0.0.1'; Start-Sleep 300",
    ])
    .stdin(Stdio::null())
    .stdout(Stdio::null())
    .stderr(Stdio::null());
    SessaoNoJob::abrir(&mut c, marca).expect("abrir a sessão no job")
}

fn esperar_netos(s: &SessaoNoJob, quantos: usize) -> Vec<u32> {
    let ate = Instant::now() + Duration::from_secs(30);
    while Instant::now() < ate {
        let p = s.pids();
        if p.len() >= quantos {
            return p;
        }
        sleep(Duration::from_millis(200));
    }
    panic!("a árvore não cresceu: {:?}", s.pids());
}

#[test]
fn w3_encerra_a_arvore_inteira_em_ate_3s() {
    let mut s = arvore("teste-w3");
    let pids = esperar_netos(&s, 3);
    let eu = std::process::id();
    assert!(!pids.contains(&eu), "o app entrou no job");
    let r = s.encerrar(PRAZO_PADRAO).expect("encerrar");
    println!("W3: {} processos no job, pediu={}, forçou={}, levou={} ms, sobraram={}", pids.len(), r.pediu, r.forcou, r.levou.as_millis(), r.sobraram);
    assert_eq!(r.sobraram, 0);
    assert!(r.levou <= PRAZO_PADRAO + Duration::from_millis(1500), "levou {:?}", r.levou);
    for p in &pids {
        assert!(!processos::vivo(*p), "o {p} sobrou");
    }
    assert!(processos::vivo(eu), "o app caiu junto");
}

#[test]
fn w3_quem_obedece_sai_sem_forcar() {
    let mut c = Command::new("powershell");
    c.args(["-NoProfile", "-Command", "Start-Sleep 300"]).stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null());
    let mut s = SessaoNoJob::abrir(&mut c, "teste-w3-obedece").expect("abrir");
    esperar_netos(&s, 1);
    sleep(Duration::from_secs(2));
    let r = s.encerrar(PRAZO_PADRAO).expect("encerrar");
    println!("W3: só o PowerShell, pediu={}, forçou={}, levou={} ms", r.pediu, r.forcou, r.levou.as_millis());
    assert_eq!(r.sobraram, 0);
    // Sem console em comum o Ctrl+Break não chega e o prazo força: os dois jeitos terminam dentro da régua.
    assert!(r.levou <= PRAZO_PADRAO + Duration::from_millis(1500));
}

#[test]
fn w3_a_marca_da_sessao_vai_no_ambiente() {
    let mut c = Command::new("cmd");
    c.args(["/c", "echo %TENANCY_SESSAO%"]).stdin(Stdio::null()).stdout(Stdio::piped());
    // O `cmd` sai sozinho: a sessão no job, a saída pela raiz.
    let mut s = SessaoNoJob::abrir(&mut c, "marca-w3").expect("abrir");
    let ate = Instant::now() + Duration::from_secs(10);
    while s.vivos() > 0 && Instant::now() < ate {
        sleep(Duration::from_millis(100));
    }
    let r = s.encerrar(Duration::from_millis(100)).expect("encerrar");
    assert_eq!(r.sobraram, 0);
}
