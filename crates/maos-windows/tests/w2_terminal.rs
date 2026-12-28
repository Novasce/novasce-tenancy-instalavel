//! W2 (spec v0.2, seção 7): o terminal pelo ConPTY. No CI: modo cru, redimensionar, cores e colar 10 mil linhas, com o
//! PowerShell no lugar da CLI. Com `--ignored`, o Claude Code e o Codex de verdade (sem login: a tela de entrar é
//! tela cheia do mesmo jeito).
#![cfg(windows)]

use std::thread::sleep;
use std::time::{Duration, Instant};

use maos_windows::terminal::{limpo, Terminal};

fn ps(comando: &str, colunas: u16, linhas: u16) -> Terminal {
    Terminal::abrir("powershell", &["-NoProfile", "-NoLogo", "-Command", comando], None, "teste-w2", colunas, linhas)
        .expect("abrir o PowerShell no ConPTY")
}

#[test]
fn w2_tamanho_acompanha_a_tela_e_as_cores_chegam() {
    let mut t = ps(
        "Write-Host -ForegroundColor Red vermelho; $s=$Host.UI.RawUI.WindowSize; Write-Host ('tam=' + $s.Width + 'x' + $s.Height); \
         Start-Sleep -Seconds 4; $s=$Host.UI.RawUI.WindowSize; Write-Host ('tam=' + $s.Width + 'x' + $s.Height); Start-Sleep -Seconds 2",
        100,
        30,
    );
    assert!(t.esperar("tam=100x30", Duration::from_secs(30)), "sem o tamanho inicial; cru: {}", t.amostra(300));
    t.redimensionar(140, 40).expect("redimensionar");
    assert!(t.esperar("tam=140x40", Duration::from_secs(15)), "o tamanho não acompanhou; cru: {}", t.amostra(600));
    let bruto = t.saida();
    assert!(bruto.contains("vermelho"));
    // O vermelho chega como sequência VT (SGR com 31, 91 ou 38;...), não como atributo de console.
    let i = bruto.find("vermelho").unwrap();
    let antes = &bruto[bruto[..i].char_indices().rev().nth(80).map(|(k, _)| k).unwrap_or(0)..i];
    let vermelho = antes.split('\u{1b}').filter_map(|seq| seq.strip_prefix('[')).filter_map(|seq| seq.split('m').next().filter(|_| seq.contains('m')))
        .any(|p| p.split(';').any(|n| n == "31" || n == "91") || p.starts_with("38;"));
    assert!(vermelho, "a cor não veio em VT; antes da palavra: {}", antes.escape_debug());
    println!("W2: tamanho 100x30 e depois 140x40, vermelho em VT ({} bytes)", t.bytes());
    t.encerrar();
}

#[test]
fn w2_modo_cru_uma_tecla_sem_enter() {
    let mut t = ps("$k=[Console]::ReadKey($true); Write-Host ('tecla=' + $k.KeyChar)", 100, 30);
    // Espera o PowerShell subir antes da tecla.
    sleep(Duration::from_secs(4));
    t.escrever(b"x").expect("escrever");
    assert!(t.esperar("tecla=x", Duration::from_secs(20)), "a tecla não chegou sem Enter; cru: {}", t.amostra(300));
    println!("W2: uma tecla sem Enter chegou ao programa (modo cru)");
    t.encerrar();
}

#[test]
fn w2_colar_10_mil_linhas_chegam_inteiras() {
    let mut t = ps(
        "$n=0; while($true){ $l=[Console]::ReadLine(); if($l -eq 'FIM'){ break }; $n++ }; Write-Host ('linhas=' + $n)",
        120,
        30,
    );
    sleep(Duration::from_secs(4));
    let inicio = Instant::now();
    let mut lote = String::new();
    for i in 0..10_000 {
        lote.push_str(&format!("linha {i} de exemplo\r"));
        if i % 500 == 499 {
            t.escrever(lote.as_bytes()).expect("colar");
            lote.clear();
            sleep(Duration::from_millis(20));
        }
    }
    t.escrever(b"FIM\r").expect("fim");
    assert!(t.esperar("linhas=10000", Duration::from_secs(120)), "não chegaram as 10 mil; {} bytes, fim limpo: {:?}", t.bytes(), limpo(&t.saida()).chars().rev().take(200).collect::<String>());
    println!("W2: 10 mil linhas coladas chegaram inteiras em {} ms", inicio.elapsed().as_millis());
    t.encerrar();
}

/// O Claude Code e o Codex do PATH, de tela cheia no ConPTY. Precisa dos dois instalados (o CI instala pelo npm).
fn tela_de_verdade(cli: &str) {
    let mut t = Terminal::abrir("cmd", &["/c", cli], None, "teste-w2-cli", 120, 36).expect("abrir");
    let ate = Instant::now() + Duration::from_secs(60);
    while Instant::now() < ate && t.bytes() < 400 {
        sleep(Duration::from_millis(200));
    }
    let antes = t.bytes();
    assert!(antes >= 400, "{cli} não desenhou a tela: {} bytes, {:?}", antes, limpo(&t.saida()));
    t.redimensionar(90, 30).expect("redimensionar");
    sleep(Duration::from_secs(3));
    let depois = t.bytes();
    let texto = limpo(&t.saida());
    let amostra: String = texto.chars().filter(|c| !c.is_control()).take(160).collect();
    println!("W2: {cli} pediu a colagem marcada: {}", t.saida().contains("\u{1b}[?2004h"));
    println!("W2: {cli} desenhou {antes} bytes; depois de redimensionar, {depois}; saiu={:?}; começo: {amostra:?}", t.saiu());
    assert!(t.saiu().is_none(), "{cli} saiu sozinho");
    assert!(t.saida().contains('\u{1b}'), "{cli} sem sequência VT");
    t.encerrar();
}

#[test]
#[ignore]
fn w2_claude_code_de_tela_cheia() {
    tela_de_verdade("claude");
}

#[test]
#[ignore]
fn w2_codex_de_tela_cheia() {
    tela_de_verdade("codex");
}
