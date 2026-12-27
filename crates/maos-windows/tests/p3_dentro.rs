//! P3 no Windows: ler, gravar e mover só dentro da raiz, com junção (não pede administrador) no meio do caminho.
#![cfg(windows)]

use std::fs;
use std::path::PathBuf;
use std::process::Command;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{Duration, Instant};

use maos_windows::arquivos::para_a_tela;
use maos_windows::dentro::{apagar, ler, mover, trocar, Dentro};

const RESERVADO: &str = "conteudo-reservado-de-exemplo";

struct Casa(PathBuf);

impl Drop for Casa {
    fn drop(&mut self) {
        // As junções saem primeiro: apagar a árvore não pode seguir nenhuma.
        for j in ["Cérebro de exemplo/juncao", "Cérebro de exemplo/continuar/continuados"] {
            let _ = fs::remove_dir(self.0.join(j));
        }
        let _ = fs::remove_dir_all(&self.0);
    }
}

fn casa(nome: &str) -> (Casa, String, PathBuf) {
    let raiz = std::env::temp_dir().join(format!("p3 dentro {nome} {}", std::process::id()));
    let brain = raiz.join("Cérebro de exemplo");
    fs::create_dir_all(brain.join("continuar/a-continuar/peça A")).unwrap();
    fs::create_dir_all(raiz.join("fora")).unwrap();
    fs::write(brain.join("continuar/a-continuar/peça A/prompt.txt"), "Siga.").unwrap();
    fs::write(raiz.join("fora/prompt.txt"), RESERVADO).unwrap();
    (Casa(raiz.clone()), para_a_tela(&brain), raiz.join("fora"))
}

fn juncao(em: &str, para: &std::path::Path) {
    let em = em.replace('/', "\\");
    let r = Command::new("cmd").args(["/d", "/c", "mklink", "/J", &em]).arg(para).output().unwrap();
    assert!(r.status.success(), "{}", String::from_utf8_lossy(&r.stderr));
}

#[test]
fn p3_le_troca_move_e_apaga_dentro_das_notas() {
    let (_c, b, _) = casa("certo");
    let a = format!("{b}/continuar/a-continuar/peça A");
    assert_eq!(ler(&b, &format!("{a}/prompt.txt")), Ok(Dentro::Ok(Some("Siga.".into()))));
    assert_eq!(ler(&b, &format!("{a}/nada.txt")), Ok(Dentro::Ok(None)));
    assert_eq!(ler(&b, &a), Ok(Dentro::Ok(None)));
    let r = format!("{b}/.claude/regras.json");
    assert_eq!(trocar(&b, &r, None, "um"), Ok(Dentro::Ok(true)));
    assert_eq!(trocar(&b, &r, None, "dois"), Ok(Dentro::Ok(false)));
    assert_eq!(trocar(&b, &r, Some("velho"), "dois"), Ok(Dentro::Ok(false)));
    assert_eq!(trocar(&b, &r, Some("um"), "dois"), Ok(Dentro::Ok(true)));
    assert_eq!(ler(&b, &r), Ok(Dentro::Ok(Some("dois".into()))));
    let c = format!("{b}/continuar/continuados/peça A");
    assert_eq!(mover(&b, &a, &c), Ok(Dentro::Ok(())));
    fs::create_dir_all(&a).unwrap();
    assert!(mover(&b, &c, &a).unwrap_err().contains("já existe"));
    assert_eq!(apagar(&b, &format!("{c}/prompt.txt")), Ok(Dentro::Ok(())));
    assert!(apagar(&b, &c).is_err());
}

#[test]
fn p3_juncao_para_fora_nao_le_nao_grava_e_nao_move() {
    let (_c, b, fora) = casa("fora");
    juncao(&format!("{b}/juncao"), &fora);
    juncao(&format!("{b}/continuar/continuados"), &fora);
    assert_eq!(ler(&b, &format!("{b}/juncao/prompt.txt")), Ok(Dentro::Fora));
    assert_eq!(trocar(&b, &format!("{b}/juncao/prompt.txt"), Some(RESERVADO), "x"), Ok(Dentro::Fora));
    assert_eq!(trocar(&b, &format!("{b}/juncao/novo.txt"), None, "x"), Ok(Dentro::Fora));
    assert_eq!(apagar(&b, &format!("{b}/juncao/prompt.txt")), Ok(Dentro::Fora));
    let a = format!("{b}/continuar/a-continuar/peça A");
    assert_eq!(mover(&b, &a, &format!("{b}/continuar/continuados/peça A")), Ok(Dentro::Fora));
    assert_eq!(mover(&b, &format!("{b}/juncao/prompt.txt"), &format!("{b}/veio.txt")), Ok(Dentro::Fora));
    assert_eq!(ler(&b, &format!("{b}/../fora/prompt.txt")), Ok(Dentro::Fora));
    assert_eq!(ler(&b, &format!("{a}/prompt.txt")), Ok(Dentro::Ok(Some("Siga.".into()))));
    assert_eq!(fs::read_dir(&fora).unwrap().count(), 1);
    assert_eq!(fs::read_to_string(fora.join("prompt.txt")).unwrap(), RESERVADO);
}

/// Alguém troca a pasta pela junção, sem parar, enquanto se lê, grava e move. Nada aqui cria a pasta `a` no vão entre
/// as duas trocas de nome, e quem troca desiste em vez de esperar para sempre.
#[test]
fn p3_a_troca_no_meio_nao_deixa_nada_passar() {
    const VOLTAS: usize = 4_000;
    let (_c, b, fora) = casa("troca");
    juncao(&format!("{b}/juncao"), &fora);
    fs::create_dir_all(format!("{b}/a")).unwrap();
    fs::write(format!("{b}/a/prompt.txt"), "Siga.").unwrap();
    fs::write(format!("{b}/a/regras.txt"), "x").unwrap();
    fs::write(fora.join("regras.txt"), "x").unwrap();
    for n in (0..VOLTAS).step_by(20) {
        fs::write(format!("{b}/a/n{n}.txt"), "n").unwrap();
    }
    let parar = AtomicBool::new(false);
    std::thread::scope(|s| {
        s.spawn(|| {
            let (a, j, x) = (format!("{b}/a"), format!("{b}/juncao"), format!("{b}/x"));
            let trocar_nome = |de: &str, para: &str| {
                let fim = Instant::now() + Duration::from_secs(5);
                while Instant::now() < fim {
                    if fs::rename(de, para).is_ok() {
                        return true;
                    }
                    std::thread::yield_now();
                }
                false
            };
            while !parar.load(Ordering::Relaxed) {
                if !(trocar_nome(&a, &x) && trocar_nome(&j, &a) && trocar_nome(&a, &j) && trocar_nome(&x, &a)) {
                    println!("P3: quem troca desistiu");
                    return;
                }
            }
        });
        let (mut dentro, mut fora_dela) = (0, 0);
        let mut vazou = 0;
        for n in 0..VOLTAS {
            match ler(&b, &format!("{b}/a/prompt.txt")) {
                Ok(Dentro::Ok(Some(t))) => {
                    // A conta sai no fim: parar aqui deixaria a outra linha trocando para sempre.
                    if t == RESERVADO { vazou += 1 } else { dentro += 1 }
                }
                Ok(Dentro::Fora) => fora_dela += 1,
                _ => {}
            }
            if n % 20 == 0 {
                let (de, para) = if n % 40 == 0 { ("x", "y") } else { ("y", "x") };
                let _ = trocar(&b, &format!("{b}/a/regras.txt"), Some(de), para);
                let _ = mover(&b, &format!("{b}/a/n{n}.txt"), &format!("{b}/m{n}.txt"));
            }
        }
        parar.store(true, Ordering::Relaxed);
        println!("P3: {dentro} leituras dentro e {fora_dela} recusadas");
        assert_eq!(vazou, 0, "leu lá fora");
    });
    assert_eq!(fs::read_dir(&fora).unwrap().count(), 2, "algo foi gravado ou movido para fora");
    assert_eq!(fs::read_to_string(fora.join("regras.txt")).unwrap(), "x");
    assert_eq!(fs::read_to_string(fora.join("prompt.txt")).unwrap(), RESERVADO);
}
