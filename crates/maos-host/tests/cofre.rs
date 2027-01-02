//! O cofre da chave de acesso, com um `secret-tool` de mentira que anota os argumentos e, onde há um chaveiro de
//! verdade aberto (`TENANCY_PROVA_CHAVEIRO=1`), com ele.
#![cfg(target_os = "linux")]

use std::fs;
use std::os::unix::fs::PermissionsExt;
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};

use maos_host::cofre::CofreDaSessao;

const VALOR: &str = "chave-de-exemplo-que-nao-pode-sair";

fn programa(pasta: &Path, corpo: &str) -> PathBuf {
    let p = pasta.join("secret-tool");
    fs::write(&p, format!("#!/bin/sh\necho \"$*\" >> \"{0}/argumentos\"\nG=\"{0}/guardado\"\n{corpo}\n", pasta.display())).unwrap();
    fs::set_permissions(&p, fs::Permissions::from_mode(0o755)).unwrap();
    p
}

/// Como o de verdade: `lookup` sem nada guardado sai com 1.
const COMO_O_DE_VERDADE: &str = r#"case "$1" in store) cat > "$G";; lookup) [ -f "$G" ] && cat "$G";; clear) rm -f "$G";; esac"#;

fn cofre(pasta: &Path, programa: PathBuf) -> (CofreDaSessao, PathBuf) {
    let reserva = pasta.join("com espaço/novasce/tenancy-sessao");
    (CofreDaSessao::com(programa, reserva.clone(), Duration::from_secs(5)), reserva)
}

#[test]
fn no_chaveiro_o_valor_vai_pela_entrada_e_nunca_nos_argumentos() {
    let d = tempfile::tempdir().unwrap();
    let (c, reserva) = cofre(d.path(), programa(d.path(), COMO_O_DE_VERDADE));
    assert_eq!(c.ler(), Ok(None));
    // Uma reserva de antes, quando não havia chaveiro, sai ao gravar nele.
    fs::create_dir_all(reserva.parent().unwrap()).unwrap();
    fs::write(&reserva, "antiga").unwrap();
    c.gravar(VALOR).unwrap();
    assert!(!reserva.exists());
    assert_eq!(c.ler().unwrap().as_deref(), Some(VALOR));
    c.apagar().unwrap();
    assert_eq!(c.ler(), Ok(None));
    c.apagar().unwrap();
    let argumentos = fs::read_to_string(d.path().join("argumentos")).unwrap();
    assert!(argumentos.contains("store --label=Tenancy service novasce account tenancy-sessao"), "{argumentos}");
    assert!(!argumentos.contains(VALOR));
    assert!(!argumentos.contains("tenancy-pessoa"), "o login do OS não é deste cofre");
}

#[test]
fn o_token_do_computador_mora_noutra_conta_e_nenhum_toca_o_outro() {
    let d = tempfile::tempdir().unwrap();
    // Um chaveiro que guarda por conta, como o de verdade.
    let por_conta = r#"for a in "$@"; do c="$a"; done; G="$G-$c"; case "$1" in store) cat > "$G";; lookup) [ -f "$G" ] && cat "$G";; clear) rm -f "$G";; esac"#;
    let p = programa(d.path(), por_conta);
    let (sessao, _) = cofre(d.path(), p.clone());
    let maquina = CofreDaSessao::com(p, d.path().join("com espaço/novasce/tenancy-maquina"), Duration::from_secs(5)).na_conta(maos_host::cofre::MAQUINA);
    sessao.gravar(VALOR).unwrap();
    assert_eq!(maquina.ler(), Ok(None));
    maquina.gravar("token-de-exemplo").unwrap();
    assert_eq!(sessao.ler().unwrap().as_deref(), Some(VALOR));
    maquina.apagar().unwrap();
    assert_eq!((sessao.ler().unwrap().as_deref(), maquina.ler()), (Some(VALOR), Ok(None)));
}

#[test]
fn sem_chaveiro_a_reserva_nasce_0600() {
    let d = tempfile::tempdir().unwrap();
    for programa in [PathBuf::from("/nao/existe/secret-tool"), programa(d.path(), "exit 1")] {
        let (c, reserva) = cofre(d.path(), programa);
        c.gravar(VALOR).unwrap();
        assert_eq!(fs::metadata(&reserva).unwrap().permissions().mode() & 0o777, 0o600);
        assert_eq!(fs::read_dir(reserva.parent().unwrap()).unwrap().count(), 1, "sobrou um arquivo");
        assert_eq!(c.ler().unwrap().as_deref(), Some(VALOR));
        // Aberta a outros, não é lida, e o aviso não leva o valor; gravar de novo a fecha.
        fs::set_permissions(&reserva, fs::Permissions::from_mode(0o644)).unwrap();
        let e = c.ler().unwrap_err();
        assert!(e.contains("permissão aberta") && !e.contains(VALOR));
        c.gravar(VALOR).unwrap();
        assert_eq!(fs::metadata(&reserva).unwrap().permissions().mode() & 0o777, 0o600);
        c.apagar().unwrap();
        assert!(!reserva.exists());
    }
}

#[test]
fn chaveiro_que_guarda_a_antiga_ou_nao_responde_vira_erro() {
    let d = tempfile::tempdir().unwrap();
    let (c, _) = cofre(d.path(), programa(d.path(), r#"case "$1" in lookup) echo antiga;; *) exit 1;; esac"#));
    assert!(c.gravar(VALOR).unwrap_err().contains("chave antiga"));
    assert!(c.apagar().unwrap_err().contains("não apagou"));

    let preso = CofreDaSessao::com(programa(d.path(), "exec sleep 30"), d.path().join("r"), Duration::from_millis(300));
    let comeco = Instant::now();
    assert!(preso.ler().unwrap_err().contains("não respondeu"));
    assert!(preso.gravar(VALOR).unwrap_err().contains("não respondeu"));
    assert!(comeco.elapsed() < Duration::from_secs(5));
}

#[test]
fn chaveiro_ocupado_por_um_instante_nao_vira_falta_de_chaveiro() {
    let d = tempfile::tempdir().unwrap();
    let p = programa(d.path(), "echo a-guardada");
    // Aberto para escrita, o Linux recusa rodar o programa (ETXTBSY).
    let aberto = fs::OpenOptions::new().append(true).open(&p).unwrap();
    let curto = CofreDaSessao::com(p.clone(), d.path().join("r"), Duration::from_millis(100));
    assert!(curto.ler().unwrap_err().contains("não abriu"));
    let solta = std::thread::spawn(move || {
        std::thread::sleep(Duration::from_millis(200));
        drop(aberto);
    });
    let (c, _) = cofre(d.path(), p);
    assert_eq!(c.ler().unwrap().as_deref(), Some("a-guardada"));
    solta.join().unwrap();
}

/// Só onde há um chaveiro de teste aberto: nunca no computador de alguém.
#[test]
fn no_secret_service_de_verdade() {
    if std::env::var_os("TENANCY_PROVA_CHAVEIRO").is_none() {
        return;
    }
    let d = tempfile::tempdir().unwrap();
    let (c, reserva) = cofre(d.path(), "secret-tool".into());
    c.gravar(VALOR).unwrap();
    assert!(!reserva.exists(), "foi para a reserva: o chaveiro não aceitou");
    assert_eq!(c.ler().unwrap().as_deref(), Some(VALOR));
    c.gravar("outra-chave-de-exemplo").unwrap();
    assert_eq!(c.ler().unwrap().as_deref(), Some("outra-chave-de-exemplo"));
    c.apagar().unwrap();
    assert_eq!(c.ler(), Ok(None));
}
