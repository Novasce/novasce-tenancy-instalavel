//! O ajudante de verdade (`maos-host servir`) falando com o lado do app, como no
//! Flatpak, só sem o `flatpak-spawn` no meio: o G2 e o G3 pelo caminho B.
#![cfg(target_os = "linux")]

use std::process::Command;
use std::sync::mpsc::{channel, Receiver};
use std::time::{Duration, Instant};

use maos_host::ajudante::Cliente;
use maos_host::processos;
use maos_host::protocolo::{Evento, MARCA};
use maos_host::terminal::LIMITE_SEM_DESENHAR;
use serde_json::{json, Value};

const PRAZO: Duration = Duration::from_secs(20);

fn ajudante() -> (Cliente, Receiver<Evento>) {
    let (manda, recebe) = channel();
    let c = Cliente::abrir(Command::new(env!("CARGO_BIN_EXE_maos-host")).arg("servir"), move |e| {
        let _ = manda.send(e);
    })
    .expect("o ajudante sobe e fala o mesmo protocolo");
    (c, recebe)
}

fn abrir(c: &Cliente, args: &[&str], marca: &str) -> Value {
    let pedido = json!({
        "op": "abrir", "programa": "bash", "args": args, "pasta": std::env::temp_dir(),
        "ambiente": { "TERM": "xterm-256color", "PS1": "$ ", MARCA: marca },
        "tirar": ["CLAUDECODE"], "colunas": 80, "linhas": 24
    });
    c.pedir(pedido).expect("abrir")
}

fn escrever(c: &Cliente, id: &Value, dados: &str) {
    c.pedir(json!({ "op": "escrever", "id": id, "dados": dados })).unwrap();
}

/// Abrir a pasta pelo ajudante, com um `xdg-open` de mentira no PATH: só pasta de dentro da raiz chega nele.
#[test]
fn abrir_pasta_so_mostra_pasta_de_dentro_e_diz_quando_o_sistema_nao_abriu() {
    use std::os::unix::fs::{symlink, PermissionsExt};
    let d = tempfile::tempdir().unwrap();
    let b = d.path().join("Brain");
    let peca = b.join("envios/a-enviar/2026-10-28 Lia Pereira, ação - $(x)");
    std::fs::create_dir_all(&peca).unwrap();
    std::fs::write(peca.join("mensagem.txt"), "Oi").unwrap();
    symlink(d.path(), b.join("fora")).unwrap();
    let falso = d.path().join("xdg-open");
    let anotar = |codigo: i32| {
        std::fs::write(&falso, format!("#!/bin/sh\nprintf '%s|' \"$@\" >> \"$ANOTA\"\nexit {codigo}\n")).unwrap();
        std::fs::set_permissions(&falso, std::fs::Permissions::from_mode(0o755)).unwrap();
    };
    anotar(0);
    let anota = d.path().join("anota");
    let path = format!("{}:{}", d.path().display(), std::env::var("PATH").unwrap());
    let c = Cliente::abrir(Command::new(env!("CARGO_BIN_EXE_maos-host")).arg("servir").env("PATH", path).env("ANOTA", &anota), |_| {}).unwrap();
    let pedir = |p: std::path::PathBuf| c.pedir(json!({ "op": "abrir-pasta", "raiz": b, "caminho": p }));
    assert_eq!(pedir(peca.clone()), Ok(json!({ "ok": null })));
    assert_eq!(pedir(b.join("fora")), Ok(json!("fora")));
    assert!(pedir(peca.join("mensagem.txt")).is_err());
    assert!(pedir(b.join("sumiu")).is_err());
    assert_eq!(std::fs::read_to_string(&anota).unwrap(), format!("{}|", peca.canonicalize().unwrap().display()));
    anotar(3);
    assert_eq!(pedir(peca), Err("o sistema não abriu a pasta".into()));
}

/// Conta nova: sem a pasta das notas, a primeira nota a cria. A de um espaço que não está lá, não.
#[test]
fn conta_nova_a_pasta_das_notas_nasce_com_a_primeira_nota() {
    let d = tempfile::tempdir().unwrap();
    let casa = d.path().canonicalize().unwrap();
    let c = Cliente::abrir(Command::new(env!("CARGO_BIN_EXE_maos-host")).arg("servir").env("HOME", &casa), |_| {}).unwrap();
    let brain = c.pedir(json!({ "op": "lugar" })).unwrap()["brain"].as_str().unwrap().to_string();
    assert_eq!(brain, casa.join("Brain").to_str().unwrap());
    let trocar = |raiz: &str, antes: Value| c.pedir(json!({ "op": "trocar-dentro", "raiz": raiz, "caminho": format!("{raiz}/Diário/teste.md"), "antes": antes, "depois": "# teste\n" }));
    assert_eq!(c.pedir(json!({ "op": "notas-listar", "raiz": brain, "pular": [] })).unwrap()["existe"], json!(false));
    assert!(!casa.join("Brain").exists(), "ler não cria");
    assert_eq!(trocar(&brain, json!("o que havia")), Ok(json!({ "ok": false })));
    assert!(!casa.join("Brain").exists(), "mudar uma nota que sumiu não cria");
    let espaco = casa.join("Espaços/Ateliê");
    assert!(trocar(espaco.to_str().unwrap(), Value::Null).is_err());
    assert!(!casa.join("Espaços").exists());
    assert_eq!(trocar(&brain, Value::Null), Ok(json!({ "ok": true })));
    assert_eq!(std::fs::read_to_string(casa.join("Brain/Diário/teste.md")).unwrap(), "# teste\n");
}

/// A Nova sessão já vem na pasta das notas: numa conta nova ela abre, e outra pasta que não existe continua a ser erro.
#[test]
fn conta_nova_a_primeira_sessao_abre_na_pasta_das_notas() {
    let d = tempfile::tempdir().unwrap();
    let casa = d.path().canonicalize().unwrap();
    let c = Cliente::abrir(Command::new(env!("CARGO_BIN_EXE_maos-host")).arg("servir").env("HOME", &casa), |_| {}).unwrap();
    let abrir = |pasta: std::path::PathBuf| c.pedir(json!({ "op": "abrir", "programa": "bash", "args": ["-c", "pwd > onde"], "pasta": pasta, "ambiente": {}, "tirar": [], "colunas": 80, "linhas": 24 }));
    assert_eq!(abrir(casa.join("Outra")).unwrap_err(), format!("a pasta não existe: {}", casa.join("Outra").display()));
    assert!(!casa.join("Outra").exists());
    abrir(casa.join("Brain")).unwrap();
    let fim = Instant::now() + PRAZO;
    while std::fs::read_to_string(casa.join("Brain/onde")).unwrap_or_default().is_empty() {
        assert!(Instant::now() < fim, "a sessão não rodou na pasta das notas");
        std::thread::sleep(Duration::from_millis(20));
    }
    assert_eq!(std::fs::read_to_string(casa.join("Brain/onde")).unwrap().trim(), casa.join("Brain").to_str().unwrap());
}

/// Lê até aparecer o texto, devolvendo o crédito como a tela faz.
fn ler_ate(c: &Cliente, r: &Receiver<Evento>, texto: &str) -> String {
    let fim = Instant::now() + PRAZO;
    let mut tudo = String::new();
    while !tudo.contains(texto) {
        match r.recv_timeout(fim.saturating_duration_since(Instant::now())) {
            Ok(Evento::Dados { id, texto, bytes }) => {
                tudo.push_str(&texto);
                c.pedir(json!({ "op": "recebi", "id": id, "bytes": bytes })).unwrap();
            }
            outro => panic!("esperava {texto:?}, veio {outro:?}; até aqui: {tudo:?}"),
        }
    }
    tudo
}

fn sumiu(pid: i32) -> bool {
    let fim = Instant::now() + Duration::from_secs(5);
    while processos::inicio_de(pid).is_some() {
        if Instant::now() > fim {
            return false;
        }
        std::thread::sleep(Duration::from_millis(20));
    }
    true
}

#[test]
fn g2_terminal_de_controle_e_a_tela_que_redesenha() {
    let (c, r) = ajudante();
    let t = abrir(&c, &["--norc", "--noprofile", "-i"], "g2");
    let id = &t["id"];
    // O que falhou no G2 pelo flatpak-spawn: `tty ?` e `tpgid -1`.
    escrever(&c, id, "ps -o tty=,tpgid= -p $$; echo FIM-$((1+1))\n");
    let saida = ler_ate(&c, &r, "FIM-2");
    assert!(saida.contains("pts/"), "sem terminal de controle: {saida:?}");
    assert!(!saida.contains(" -1"), "sem grupo na frente: {saida:?}");
    // Um programa de tela cheia ouve a mudança de tamanho.
    escrever(&c, id, "trap 'echo REDESENHOU-$(stty size)' WINCH; echo ARMADO-$((1+1))\n");
    ler_ate(&c, &r, "ARMADO-2");
    c.pedir(json!({ "op": "redimensionar", "id": id, "colunas": 140, "linhas": 40 })).unwrap();
    escrever(&c, id, "\n");
    ler_ate(&c, &r, "REDESENHOU-40 140");
    // Controle de tarefas: o Ctrl+Z para e o `fg` devolve.
    escrever(&c, id, "sleep 30\n");
    std::thread::sleep(Duration::from_millis(300));
    escrever(&c, id, "\u{1a}");
    ler_ate(&c, &r, "Stopped");
}

#[test]
fn a_ultima_linha_chega_antes_do_codigo_de_saida() {
    let (c, r) = ajudante();
    abrir(&c, &["-c", "printf 'última: ❯'; exit 7"], "fim");
    let mut tudo = String::new();
    loop {
        match r.recv_timeout(PRAZO).unwrap() {
            Evento::Dados { texto, .. } => tudo.push_str(&texto),
            Evento::Saiu { codigo, .. } => {
                assert_eq!(codigo, 7);
                break;
            }
            outro => panic!("{outro:?}"),
        }
    }
    assert_eq!(tudo, "última: ❯");
}

#[test]
fn quem_despeja_texto_espera_a_tela() {
    let (c, r) = ajudante();
    // 6 MB sem a tela desenhar nada: a saída para perto do limite.
    let t = abrir(&c, &["-c", "head -c 6000000 /dev/zero | tr '\\0' x; echo; echo ACABOU"], "despejo");
    let mut sem_desenhar = 0;
    while let Ok(e) = r.recv_timeout(Duration::from_secs(1)) {
        match e {
            Evento::Dados { bytes, .. } => sem_desenhar += bytes,
            outro => panic!("saiu sem a tela ler: {outro:?}"),
        }
    }
    assert!(sem_desenhar >= LIMITE_SEM_DESENHAR, "parou cedo: {sem_desenhar}");
    assert!(sem_desenhar < LIMITE_SEM_DESENHAR + 64 * 1024, "não parou: {sem_desenhar}");
    // A tela desenhou: o resto vem inteiro.
    c.pedir(json!({ "op": "recebi", "id": t["id"], "bytes": sem_desenhar })).unwrap();
    let resto = ler_ate(&c, &r, "ACABOU");
    assert!(sem_desenhar + resto.len() >= 6_000_000);
}

#[test]
fn g3_o_app_que_some_leva_as_sessoes() {
    let (c, _r) = ajudante();
    let t = abrir(&c, &["-c", "sleep 300"], "some");
    let pid = t["pid"].as_i64().unwrap() as i32;
    assert_eq!(processos::inicio_de(pid).as_deref(), t["inicio"].as_str());
    drop(c);
    assert!(sumiu(pid), "a sessão seguiu sem dona");
}

#[test]
fn g3_acha_pela_marca_e_nunca_atinge_o_ajudante() {
    let (c, _r) = ajudante();
    let t = abrir(&c, &["-c", "sleep 300; true"], "marca-g3");
    let do_app = c.pedir(json!({ "op": "do-app" })).unwrap();
    assert_eq!(do_app["pid"].as_u64().unwrap() as u32, c.pid());
    std::thread::sleep(Duration::from_millis(200));
    let tabela = c.pedir(json!({ "op": "tabela" })).unwrap();
    let marcados: Vec<&Value> = tabela.as_array().unwrap().iter().filter(|p| p["marca"] == "marca-g3").collect();
    assert_eq!(marcados.len(), 2, "o bash e o sleep: {marcados:?}");
    assert!(marcados.iter().all(|p| p["sid"] == t["pid"] && p["mb"].is_number() && p["comecouEm"].is_number()));
    let agora = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_millis() as i64;
    let comecou = marcados[0]["comecouEm"].as_i64().unwrap();
    assert!((agora - comecou).abs() < 60_000, "a hora do começo está longe: {comecou} e agora {agora}");

    let ajudante = c.pid() as i32;
    let alvo = json!({ "pid": ajudante, "inicio": processos::inicio_de(ajudante).unwrap() });
    assert_eq!(c.pedir(json!({ "op": "sinal", "alvos": [alvo], "sinal": "KILL" })).unwrap(), json!(["Proibido"]));
    assert_eq!(c.pedir(json!({ "op": "sinal-ao-grupo", "lider": alvo, "sinal": "KILL" })).unwrap(), json!("Proibido"));
    let raiz = json!({ "pid": t["pid"], "inicio": t["inicio"] });
    assert_eq!(c.pedir(json!({ "op": "sinal-ao-grupo", "lider": raiz, "sinal": "KILL" })).unwrap(), Value::Null);
    assert!(sumiu(t["pid"].as_i64().unwrap() as i32));
}

#[test]
fn erros_dizem_o_que_houve() {
    let (c, _r) = ajudante();
    let sem_pasta = json!({ "op": "abrir", "programa": "bash", "pasta": "/nao/existe", "colunas": 80, "linhas": 24 });
    assert_eq!(c.pedir(sem_pasta).unwrap_err(), "a pasta não existe: /nao/existe");
    let sem_programa = json!({ "op": "abrir", "programa": "cli-que-nao-existe", "pasta": "/tmp", "colunas": 80, "linhas": 24 });
    assert!(c.pedir(sem_programa).unwrap_err().contains("não subiu"));
    assert_eq!(c.pedir(json!({ "op": "escrever", "id": "t99", "dados": "x" })).unwrap_err(), "o terminal já fechou");
    assert!(c.pedir(json!({ "op": "inventado" })).unwrap_err().contains("desconhecido"));
    // A CLI ausente responde 127; o nome com coisa de shell nem roda.
    assert_eq!(c.pedir(json!({ "op": "cli", "cli": "cli-que-nao-existe", "args": ["--version"] })).unwrap()["codigo"], 127);
    assert!(c.pedir(json!({ "op": "cli", "cli": "x; touch /tmp/ruim", "args": [] })).is_err());
    let r = c.pedir(json!({ "op": "cli", "cli": "bash", "args": ["-c", "echo \"$1\"", "x", "a b; c"] })).unwrap();
    assert_eq!(r, json!({ "codigo": 0, "saida": "a b; c\n" }));
}

#[test]
fn ajudante_que_nao_e_ajudante_nao_serve() {
    let e = Cliente::abrir(Command::new("cat").arg("/dev/null"), |_| {}).err().unwrap();
    assert!(e.contains("parou"), "{e}");
    assert!(Cliente::abrir(&mut Command::new("/nao/existe/maos-host"), |_| {}).is_err());
}

/// A chave de acesso pelo ajudante, como no Flatpak: na casa de mentira e sem chaveiro, vai para a reserva 0600.
#[test]
fn a_chave_de_acesso_pelo_ajudante() {
    use std::os::unix::fs::PermissionsExt;
    let casa = tempfile::tempdir().unwrap();
    let c = Cliente::abrir(Command::new(env!("CARGO_BIN_EXE_maos-host")).arg("servir").env("HOME", casa.path()).env("PATH", "/nao/existe"), |_| {}).unwrap();
    assert_eq!(c.pedir(json!({ "op": "cofre-ler" })).unwrap(), Value::Null);
    c.pedir(json!({ "op": "cofre-gravar", "valor": "chave-de-exemplo" })).unwrap();
    let reserva = casa.path().join(".local/state/novasce/tenancy-sessao");
    assert_eq!(std::fs::metadata(&reserva).unwrap().permissions().mode() & 0o777, 0o600);
    assert_eq!(c.pedir(json!({ "op": "cofre-ler" })).unwrap(), json!("chave-de-exemplo"));
    let argumentos = std::fs::read(format!("/proc/{}/cmdline", c.pid())).unwrap();
    assert!(!String::from_utf8_lossy(&argumentos).contains("chave-de-exemplo"));
    c.pedir(json!({ "op": "cofre-da-maquina-gravar", "valor": "token-de-exemplo" })).unwrap();
    assert_eq!(c.pedir(json!({ "op": "cofre-da-maquina-ler" })).unwrap(), json!("token-de-exemplo"));
    assert_eq!(std::fs::metadata(casa.path().join(".local/state/novasce/tenancy-maquina")).unwrap().permissions().mode() & 0o777, 0o600);
    c.pedir(json!({ "op": "cofre-apagar" })).unwrap();
    assert!(!reserva.exists());
    assert_eq!(c.pedir(json!({ "op": "cofre-da-maquina-ler" })).unwrap(), json!("token-de-exemplo"), "sair da conta não leva o token do computador");
    c.pedir(json!({ "op": "cofre-da-maquina-apagar" })).unwrap();
    assert_eq!(c.pedir(json!({ "op": "cofre-da-maquina-ler" })).unwrap(), Value::Null);
    // Não há pedido que leia outra conta do cofre: o nome a mais não muda nada.
    std::fs::write(casa.path().join(".local/state/novasce/tenancy-pessoa"), "login-do-os").unwrap();
    assert_eq!(c.pedir(json!({ "op": "cofre-ler", "conta": "tenancy-pessoa" })).unwrap(), Value::Null);
}
