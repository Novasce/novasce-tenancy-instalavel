//! P3 no Windows: a sessão pelo servidor das mãos, como o app a usa. ConPTY, árvore num job, o encerrar pelo Ctrl+C
//! escrito no terminal e a pasta acima de 260 caracteres.
#![cfg(windows)]

use std::sync::mpsc::{channel, Receiver};
use std::time::{Duration, Instant};

use maos_windows::arquivos::para_a_tela;
use maos_windows::processos;
use maos_windows::protocolo::Evento;
use maos_windows::servidor::Servidor;
use maos_windows::sistema::{achar, passa_pelo_cmd, pasta_que_abre, sem_aspas_na_opcao, Windows, LIMITE_DA_PASTA};
use serde_json::{json, Value};

const PRAZO: Duration = Duration::from_secs(60);

fn servidor() -> (Servidor<Windows>, Receiver<Evento>) {
    let (manda, recebe) = channel();
    (Servidor::novo(Windows::default(), move |e| { let _ = manda.send(e); }), recebe)
}

fn abrir(s: &Servidor<Windows>, programa: &str, args: &[&str], pasta: &str) -> Result<Value, String> {
    s.pedir(json!({ "op": "abrir", "programa": programa, "args": args, "pasta": pasta, "ambiente": { "TENANCY_SESSAO": "p3" }, "colunas": 100, "linhas": 30 }))
}

/// Faz o papel da tela: devolve o crédito e responde a pergunta do cursor que o ConPTY faz ao abrir.
fn ler_ate(s: &Servidor<Windows>, r: &Receiver<Evento>, texto: &str) -> String {
    let fim = Instant::now() + PRAZO;
    let mut tudo = String::new();
    while !maos_windows::terminal::limpo(&tudo).contains(texto) {
        match r.recv_timeout(fim.saturating_duration_since(Instant::now())) {
            Ok(Evento::Dados { id, texto, bytes }) => {
                if texto.contains("\u{1b}[6n") {
                    s.pedir(json!({ "op": "escrever", "id": id, "dados": "\u{1b}[1;1R" })).unwrap();
                }
                tudo.push_str(&texto);
                s.pedir(json!({ "op": "recebi", "id": id, "bytes": bytes })).unwrap();
            }
            outro => panic!("esperava {texto:?}, veio {outro:?}; até aqui: {tudo:?}"),
        }
    }
    tudo
}

fn pasta() -> String {
    para_a_tela(&std::env::temp_dir())
}

#[test]
fn p3_a_sessao_recebe_a_marca_e_o_codigo_de_saida() {
    let (s, r) = servidor();
    abrir(&s, "cmd", &["/d", "/c", "echo MARCA-%TENANCY_SESSAO%& exit 7"], &pasta()).expect("abrir");
    ler_ate(&s, &r, "MARCA-p3");
    loop {
        if let Evento::Saiu { codigo, .. } = r.recv_timeout(PRAZO).expect("a saída") {
            assert_eq!(codigo, 7);
            break;
        }
    }
}

#[test]
fn p3_encerrar_leva_a_arvore_e_o_app_fica() {
    let (s, r) = servidor();
    let t = abrir(&s, "powershell.exe", &["-NoProfile", "-Command", "Start-Process -NoNewWindow ping -ArgumentList '-n','300','127.0.0.1'; Write-Host PRONTO; Start-Sleep 300"], &pasta()).expect("abrir");
    ler_ate(&s, &r, "PRONTO");
    let raiz = t["pid"].as_u64().unwrap() as u32;
    let filhos: Vec<u32> = processos::listar().into_iter().filter(|p| p.ppid == raiz).map(|p| p.pid).collect();
    assert!(!filhos.is_empty(), "o ping não nasceu");
    let inicio = Instant::now();
    let fim = s.pedir(json!({ "op": "encerrar", "ids": [t["id"]] })).expect("encerrar");
    println!("P3: encerrar levou {} ms: {fim}", inicio.elapsed().as_millis());
    assert_eq!(fim[0]["sobraram"], 0);
    assert!(inicio.elapsed() < Duration::from_millis(4500));
    assert!(!processos::vivo(raiz));
    for f in filhos {
        assert!(!processos::vivo(f), "o {f} sobrou");
    }
    assert!(processos::vivo(std::process::id()));
}

/// O Ctrl+C chega pelo terminal: um programa que o atende sai antes do prazo, sem força.
#[test]
fn p3_o_ctrl_c_pelo_terminal_encerra_sem_forca() {
    let (s, r) = servidor();
    let t = abrir(&s, "ping", &["-n", "300", "127.0.0.1"], &pasta()).expect("abrir");
    ler_ate(&s, &r, "127.0.0.1");
    std::thread::sleep(Duration::from_secs(1));
    let inicio = Instant::now();
    let fim = s.pedir(json!({ "op": "encerrar", "ids": [t["id"]] })).expect("encerrar");
    println!("P3: o ping saiu em {} ms: {fim}", inicio.elapsed().as_millis());
    assert_eq!(fim[0]["forcou"], false, "o Ctrl+C não chegou");
}

#[test]
fn p3_pasta_longa_abre_pelo_nome_curto_ou_diz_por_que() {
    let (s, r) = servidor();
    let raiz = std::env::temp_dir().join(format!("p3 pasta longa {}", std::process::id()));
    let mut longa = raiz.clone();
    while longa.as_os_str().len() <= LIMITE_DA_PASTA + 20 {
        longa = longa.join("uma pasta com nome comprido de exemplo");
    }
    std::fs::create_dir_all(&longa).expect("criar a pasta longa");
    let texto = para_a_tela(&longa);
    match pasta_que_abre(&texto) {
        Ok(curta) => {
            println!("P3: {} caracteres abrem por {} ({curta})", texto.len(), curta.len());
            abrir(&s, "cmd", &["/d", "/c", "echo ABRIU"], &texto).expect("abrir na pasta longa");
            ler_ate(&s, &r, "ABRIU");
        }
        Err(e) => {
            println!("P3: o disco não tem nome curto: {e}");
            assert!(e.contains("caminho mais curto"));
            assert_eq!(abrir(&s, "cmd", &["/d", "/c", "echo ABRIU"], &texto).unwrap_err(), e);
        }
    }
    let _ = std::fs::remove_dir_all(&raiz);
}

#[test]
fn p3_o_exe_ganha_do_cmd_e_o_pedido_perigoso_nao_passa_pelo_cmd() {
    let d = std::env::temp_dir().join(format!("p3-achar-{}", std::process::id()));
    std::fs::create_dir_all(&d).unwrap();
    std::fs::write(d.join("cli-de-exemplo.cmd"), "@echo off\r\n").unwrap();
    assert_eq!(achar("cli-de-exemplo", d.as_os_str()), Some(d.join("cli-de-exemplo.cmd")));
    std::fs::write(d.join("cli-de-exemplo.exe"), "").unwrap();
    assert_eq!(achar("cli-de-exemplo", d.as_os_str()), Some(d.join("cli-de-exemplo.exe")));
    assert_eq!(achar("nao-existe", d.as_os_str()), None);
    let _ = std::fs::remove_dir_all(&d);
    assert!(passa_pelo_cmd("--model") && passa_pelo_cmd("claude-exemplo"));
    for ruim in ["duas\nlinhas", "a & b", "100%", "\"aspas\""] {
        assert!(!passa_pelo_cmd(ruim), "{ruim:?}");
    }
    assert_eq!(sem_aspas_na_opcao("model_reasoning_effort=\"high\""), "model_reasoning_effort=high");
    assert_eq!(sem_aspas_na_opcao("texto=\"a & b\""), "texto=\"a & b\"");
}

/// O pedido do "Para continuar" entra como colagem marcada: 256 KB com quebras de linha e acento, por um programa que
/// lê o terminal em modo cru (o `cli-de-mentira.mjs`, a mesma da prova do Linux).
#[test]
fn p3_a_colagem_marcada_de_256_kb_chega_inteira() {
    let (s, r) = servidor();
    let casa = std::env::temp_dir().join(format!("p3 colagem {}", std::process::id()));
    std::fs::create_dir_all(&casa).unwrap();
    let roteiro = para_a_tela(&std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../../scripts/linux/cli-de-mentira.mjs"));
    let t = s
        .pedir(json!({ "op": "abrir", "programa": "node", "args": [roteiro], "pasta": pasta(), "ambiente": { "HOME": para_a_tela(&casa) }, "colunas": 100, "linhas": 30 }))
        .expect("abrir o node");
    let abriu = ler_ate(&s, &r, "shortcuts");
    assert!(abriu.contains("\u{1b}[?2004h"), "o pedido da colagem marcada não chegou à tela: {}", abriu.escape_debug());
    let linha = "Peça de exemplo: ação e \"aspas\" & 100%\n";
    let texto = linha.repeat(256 * 1024 / linha.len());
    let inicio = Instant::now();
    s.pedir(json!({ "op": "escrever", "id": t["id"], "dados": format!("\u{1b}[200~{}\u{1b}[201~", texto.replace('\n', "\r")) })).unwrap();
    ler_ate(&s, &r, "Pasted text");
    println!("P3: {} bytes colados em {} ms", texto.len(), inicio.elapsed().as_millis());
    s.pedir(json!({ "op": "escrever", "id": t["id"], "dados": "\r" })).unwrap();
    let pedido = casa.join("pedido.txt");
    let fim = Instant::now() + PRAZO;
    while !pedido.exists() && Instant::now() < fim {
        std::thread::sleep(Duration::from_millis(100));
    }
    std::thread::sleep(Duration::from_millis(300));
    let chegou = std::fs::read_to_string(&pedido).expect("o pedido");
    assert_eq!(chegou.len(), texto.len());
    assert!(chegou == texto, "o texto chegou mudado");
    s.pedir(json!({ "op": "encerrar", "ids": [t["id"]] })).unwrap();
    let _ = std::fs::remove_dir_all(&casa);
}
