//! O atualizador do Windows em qualquer sistema, com servidor falso e uma chave que
//! nasce e morre no teste. É um teste de integração porque o Windows só abre um
//! programa com o Tauri inteiro se ele levar o manifesto (`build.rs`), e o cargo não
//! deixa pôr um nos testes de dentro da biblioteca.

// O mesmo arquivo do app: fora do Windows a biblioteca não o leva.
#[path = "../src/atualizar/tauri_updater.rs"]
#[allow(dead_code)] // o que só o app chama
mod tauri_updater;

use std::io::{Read, Write};
use std::net::TcpListener;
use std::sync::Arc;

use base64::{engine::general_purpose::STANDARD, Engine};
use tauri::Manager;
use tauri_updater::*;
use tenancy_app::{api, atualizar::Falha};

const PACOTE: &[u8] = b"o pacote de mentira da versao nova";

/// Um par de chaves que nasce e morre no teste.
struct Chave(minisign::KeyPair);

impl Chave {
    fn nova() -> Self {
        Self(minisign::KeyPair::generate_unencrypted_keypair().unwrap())
    }
    fn publica(&self) -> String {
        STANDARD.encode(self.0.pk.to_box().unwrap().to_string())
    }
    /// Como a CLI do Tauri assina: a versão vai no comentário que a assinatura cobre.
    fn assinar(&self, dados: &[u8], versao: Option<&str>) -> String {
        let comentario = versao.map_or("timestamp:0\tfile:x".into(), |v| format!("timestamp:0\tfile:x\tversion:{v}"));
        STANDARD.encode(minisign::sign(None, &self.0.sk, dados, Some(&comentario), None).unwrap().to_string())
    }
}

/// Serve cada caminho com o corpo dado; o resto é 404.
fn servidor(montar: impl FnOnce(&str) -> Vec<(&'static str, Vec<u8>)>) -> String {
    let l = TcpListener::bind("127.0.0.1:0").unwrap();
    let base = format!("http://{}", l.local_addr().unwrap());
    let rotas = Arc::new(montar(&base));
    std::thread::spawn(move || {
        for c in l.incoming() {
            let mut c = c.unwrap();
            let mut buf = [0u8; 8192];
            let n = c.read(&mut buf).unwrap_or(0);
            let pedido = String::from_utf8_lossy(&buf[..n]).into_owned();
            let caminho = pedido.split(' ').nth(1).unwrap_or("");
            let (status, corpo) = rotas.iter().find(|(r, _)| *r == caminho).map_or(("404 Not Found", &[][..]), |(_, c)| ("200 OK", &c[..]));
            let _ = write!(c, "HTTP/1.1 {status}\r\nContent-Length: {}\r\nConnection: close\r\n\r\n", corpo.len());
            let _ = c.write_all(corpo);
        }
    });
    base
}

fn latest(base: &str, versao: &str, assinatura: &str) -> Vec<u8> {
    let p = serde_json::json!({ "url": format!("{base}/pacote"), "signature": assinatura });
    let alvo = format!("{}-{}", if cfg!(target_os = "macos") { "darwin" } else { std::env::consts::OS }, std::env::consts::ARCH);
    serde_json::json!({ "version": versao, "notes": "", "pub_date": "2026-12-30T12:00:00Z", "platforms": { alvo: p } }).to_string().into_bytes()
}

/// O app na versão 0.2.0, com a configuração que o Windows leva.
fn app() -> tauri::App<tauri::test::MockRuntime> {
    let mut contexto = tauri::test::mock_context(tauri::test::noop_assets());
    contexto.package_info_mut().version = "0.2.0".parse().unwrap();
    let conf: serde_json::Value = serde_json::from_str(include_str!("../tauri.windows.conf.json")).unwrap();
    contexto.config_mut().plugins.0.insert("updater".into(), conf["plugins"]["updater"].clone());
    tauri::test::mock_builder().plugin(tauri_plugin_updater::Builder::new().build()).manage(Achada::default()).build(contexto).unwrap()
}

fn rodar<T>(f: impl std::future::Future<Output = T>) -> T {
    tauri::async_runtime::block_on(f)
}

fn servir(versao: &'static str, assinatura: String, pacote: &'static [u8]) -> String {
    servidor(|b| vec![("/latest.json", latest(b, versao, &assinatura)), ("/pacote", pacote.to_vec())]) + "/latest.json"
}

#[test]
fn acha_baixa_e_confere() {
    let k = Chave::nova();
    let app = app();
    let endereco = servir("0.3.0", k.assinar(PACOTE, Some("0.3.0")), PACOTE);
    let canal = Canal { endereco, chave: k.publica() };
    assert_eq!(rodar(conferir(app.handle(), &canal)), Ok(Some(("0.3.0".into(), false))));
    assert!(instalar(app.handle()).is_err(), "instalou sem baixar");
    let mut partes = vec![];
    assert_eq!(rodar(baixar(app.handle(), |p| partes.push(p))), Ok(()));
    assert_eq!(partes.last(), Some(&Some(1.0)));
    assert_eq!(app.state::<Achada>().0.lock().unwrap().as_ref().unwrap().1.as_deref(), Some(PACOTE));
}

#[test]
fn versao_igual_ou_menor_nao_e_nova() {
    let k = Chave::nova();
    let app = app();
    for v in ["0.2.0", "0.1.9"] {
        let canal = Canal { endereco: servir(v, k.assinar(PACOTE, Some(v)), PACOTE), chave: k.publica() };
        assert_eq!(rodar(conferir(app.handle(), &canal)), Ok(None), "{v}");
        assert_eq!(rodar(baixar(app.handle(), |_| {})), Err(Falha::Resposta), "baixou sem ter o que baixar");
    }
}

/// Cada jeito de a origem não conferir: nada fica guardado e nada se instala.
#[test]
fn pacote_sem_origem_conferida_e_recusado() {
    let (k, outra) = (Chave::nova(), Chave::nova());
    let app = app();
    let boa = k.assinar(PACOTE, Some("0.3.0"));
    for (nome, assinatura, pacote) in [
        ("adulterado", boa.clone(), &b"o pacote de mentira da versao n0va"[..]),
        ("outra chave", outra.assinar(PACOTE, Some("0.3.0")), PACOTE),
        ("a antiga com número novo", k.assinar(PACOTE, Some("0.1.0")), PACOTE),
        ("sem a versão na assinatura", k.assinar(PACOTE, None), PACOTE),
        ("assinatura que não se lê", "isto não é assinatura".into(), PACOTE),
    ] {
        let canal = Canal { endereco: servir("0.3.0", assinatura, pacote), chave: k.publica() };
        assert!(matches!(rodar(conferir(app.handle(), &canal)), Ok(Some(_))), "{nome}");
        assert_eq!(rodar(baixar(app.handle(), |_| {})), Err(Falha::Origem), "{nome}");
        assert!(app.state::<Achada>().0.lock().unwrap().as_ref().unwrap().1.is_none(), "{nome}: o pacote ficou");
        assert!(instalar(app.handle()).is_err(), "{nome}");
    }
}

#[test]
fn sem_rede_e_resposta_torta_sao_coisas_diferentes() {
    let k = Chave::nova();
    let app = app();
    let porta = TcpListener::bind("127.0.0.1:0").unwrap().local_addr().unwrap().port();
    let em = |endereco: String| rodar(conferir(app.handle(), &Canal { endereco, chave: k.publica() }));
    assert_eq!(em(format!("http://127.0.0.1:{porta}/latest.json")), Err(Falha::SemRede));
    let base = servidor(|_| vec![("/pagina", b"<html>".to_vec()), ("/vazio", b"{}".to_vec())]);
    for caminho in ["/latest.json", "/pagina", "/vazio"] {
        assert_eq!(em(format!("{base}{caminho}")), Err(Falha::Resposta), "{caminho}");
    }
    // O pacote que sumiu das versões públicas.
    let sem_pacote = servidor(|b| vec![("/latest.json", latest(b, "0.3.0", "x"))]);
    assert!(matches!(em(format!("{sem_pacote}/latest.json")), Ok(Some(_))));
    assert_eq!(rodar(baixar(app.handle(), |_| {})), Err(Falha::Resposta));
}

#[test]
fn sem_o_endereco_ou_a_chave_nao_ha_canal() {
    let bom = Some("https://exemplo.invalid/latest.json");
    assert!(canal(bom, Some("chave")).is_some());
    for (e, c) in [(None, Some("chave")), (bom, None), (bom, Some(" ")), (Some(""), Some("chave")), (Some("http://exemplo.invalid/latest.json"), Some("chave"))] {
        assert!(canal(e, c).is_none(), "{e:?} {c:?}");
    }
    assert!(do_pacote().is_none(), "os testes não montam canal");
}
