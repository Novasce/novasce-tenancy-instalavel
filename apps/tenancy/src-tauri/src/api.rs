//! A rede do app. A janela não alcança a internet (a CSP só deixa a ponte), então
//! o pedido à API sai daqui, e só para o endereço da configuração. Nada do que
//! passa por aqui vai para log: o corpo leva a senha e o cabeçalho, a chave de acesso.
//!
//! O endereço é configuração, nesta ordem: a variável `TENANCY_API`; o arquivo
//! `tenancy.json` (`{"api": "https://…"}`) na pasta de configuração da pessoa; e o
//! que o pacote trouxer, se foi montado com `TENANCY_API` no ambiente. O do Tenancy
//! web, que só se abre no navegador, segue a mesma ordem: `TENANCY_WEB` e `web`.

use std::collections::BTreeMap;
use std::path::PathBuf;
use std::sync::Arc;
use std::time::Duration;

use serde::{Deserialize, Serialize};
use tauri::{State, Url};
use ureq::http;

const PRAZO: Duration = Duration::from_secs(20);
/// Nenhuma resposta da API chega perto disto.
const MAIOR_CORPO: u64 = 16 * 1024 * 1024;

/// Só o que a tela pode mandar.
const METODOS: [&str; 5] = ["GET", "POST", "PATCH", "PUT", "DELETE"];
const CABECALHOS: [&str; 4] = ["authorization", "content-type", "x-linha", TOKEN_DA_MAQUINA];
/// A prova de que o pedido sai deste computador: só vai às rotas que a pedem.
const TOKEN_DA_MAQUINA: &str = "x-maquina-token";
const ROTAS_DA_MAQUINA: &str = "/os/esta-maquina/";
/// Onde a pessoa aprova a abertura de uma sessão. O sim é do navegador dela, e daqui nem sai.
const ROTAS_DO_SIM: &str = "/os/me/sessoes-pedidas";

/// Como o app se apresenta ao Tenancy, em todo pedido e na janela que mostra o web. É por este nome que o
/// Tenancy sabe que a sessão é a de um aplicativo, e não a do navegador.
pub fn apresentacao(versao: &str) -> String {
    let sistema = if cfg!(windows) {
        "windows"
    } else if cfg!(target_os = "macos") {
        "macos"
    } else {
        "linux"
    };
    format!("novasce-tenancy-{sistema}/{versao}")
}

#[derive(Deserialize)]
pub struct Pedido {
    metodo: String,
    url: String,
    #[serde(default)]
    cabecalhos: BTreeMap<String, String>,
    corpo: Option<String>,
}

#[derive(Debug, PartialEq, Serialize)]
#[serde(untagged)]
pub enum Resposta {
    Veio { status: u16, corpo: String },
    Falhou {
        #[serde(rename = "falhaDeRede")]
        falha_de_rede: &'static str,
    },
}

pub struct Api {
    base: Option<String>,
    /// O Tenancy web, para os botões que abrem o navegador. Nenhum pedido vai para ele.
    web: Option<String>,
    agente: ureq::Agent,
}

/// O endereço que vale: `https`, ou `http` só neste computador; sem senha, busca nem âncora.
pub fn base_valida(texto: &str) -> Option<String> {
    let u = Url::parse(texto.trim()).ok()?;
    let aqui = matches!(u.host_str()?, "localhost" | "127.0.0.1" | "[::1]");
    let segura = u.scheme() == "https" || (u.scheme() == "http" && aqui);
    let limpa = u.username().is_empty() && u.password().is_none() && u.query().is_none() && u.fragment().is_none();
    (segura && limpa).then(|| u.as_str().trim_end_matches('/').to_string())
}

/// O primeiro lugar que diz um endereço vale; se ele está errado, não se passa ao próximo calado.
pub fn achar_base(variavel: Option<String>, arquivo: Option<&str>, campo: &str, do_pacote: Option<&str>) -> Option<String> {
    let cheio = |s: &String| !s.trim().is_empty();
    if let Some(v) = variavel.filter(cheio) {
        return base_valida(&v);
    }
    if let Some(texto) = arquivo.filter(|s| !s.trim().is_empty()) {
        let json: serde_json::Value = serde_json::from_str(texto.trim_start_matches('\u{feff}')).ok()?;
        if let Some(v) = json.get(campo) {
            return base_valida(v.as_str()?);
        }
    }
    base_valida(do_pacote?)
}

/// `~/.config/novasce/tenancy.json`, também dentro do Flatpak (que mostra essa pasta só para ler); no Windows,
/// `%APPDATA%\Novasce\tenancy.json`.
fn arquivo_da_configuracao() -> Option<PathBuf> {
    if cfg!(windows) {
        Some(PathBuf::from(std::env::var_os("APPDATA")?).join("Novasce").join("tenancy.json"))
    } else {
        Some(PathBuf::from(std::env::var_os("HOME")?).join(".config/novasce/tenancy.json"))
    }
}

impl Api {
    pub fn do_app(versao: &str) -> Self {
        let arquivo = arquivo_da_configuracao().and_then(|p| std::fs::read_to_string(p).ok());
        let achar = |variavel: &str, campo: &str, do_pacote| achar_base(std::env::var(variavel).ok(), arquivo.as_deref(), campo, do_pacote);
        Self {
            web: achar("TENANCY_WEB", "web", option_env!("TENANCY_WEB")),
            ..Self::nova(achar("TENANCY_API", "api", option_env!("TENANCY_API")), versao, PRAZO)
        }
    }

    fn nova(base: Option<String>, versao: &str, prazo: Duration) -> Self {
        let config = ureq::Agent::config_builder()
            .http_status_as_error(false)
            // Um desvio levaria a chave de acesso para outro lugar: a resposta dele é que volta.
            .max_redirects(0)
            .max_redirects_will_error(false)
            .timeout_global(Some(prazo))
            .user_agent(apresentacao(versao))
            .build();
        Self { base, web: None, agente: config.into() }
    }

    /// Só sai o pedido para a base; o resto é erro de quem chamou.
    fn conferir(&self, p: &Pedido) -> Result<(), String> {
        let base = self.base.as_deref().ok_or("falta o endereço do Tenancy na configuração")?;
        if !p.url.strip_prefix(base).is_some_and(|r| r.starts_with('/')) {
            return Err("o pedido não é para o endereço do Tenancy".into());
        }
        if !METODOS.contains(&p.metodo.as_str()) {
            return Err("método que o app não usa".into());
        }
        if !p.cabecalhos.keys().all(|c| CABECALHOS.contains(&c.to_ascii_lowercase().as_str())) {
            return Err("cabeçalho que o app não usa".into());
        }
        if p.cabecalhos.keys().any(|c| c.eq_ignore_ascii_case(TOKEN_DA_MAQUINA)) && !p.url[base.len()..].starts_with(ROTAS_DA_MAQUINA) {
            return Err("o token deste computador não vai a esta rota".into());
        }
        if p.url[base.len()..].to_ascii_lowercase().contains(ROTAS_DO_SIM) {
            return Err("abrir uma sessão de longe só se aprova no navegador".into());
        }
        Ok(())
    }

    pub fn pedir(&self, p: Pedido) -> Result<Resposta, String> {
        self.conferir(&p)?;
        let mut r = http::Request::builder().method(p.metodo.as_str()).uri(&p.url).header("Accept", "application/json");
        for (nome, valor) in &p.cabecalhos {
            r = r.header(nome, valor);
        }
        // O erro daqui não repete o pedido: ele traz a senha ou a chave.
        let torto = |_| "o pedido ao Tenancy saiu torto".to_string();
        let resposta = match p.corpo {
            Some(corpo) => self.agente.run(r.body(corpo).map_err(torto)?),
            None => self.agente.run(r.body(()).map_err(torto)?),
        };
        let lida = resposta.and_then(|mut r| {
            let status = r.status().as_u16();
            r.body_mut().with_config().limit(MAIOR_CORPO).lossy_utf8(true).read_to_string().map(|corpo| Resposta::Veio { status, corpo })
        });
        Ok(lida.unwrap_or_else(|e| Resposta::Falhou { falha_de_rede: motivo(&e) }))
    }
}

/// O motivo em palavras fixas: o texto do erro pode levar o endereço.
fn motivo(e: &ureq::Error) -> &'static str {
    match e {
        ureq::Error::Timeout(_) => "o prazo passou",
        ureq::Error::HostNotFound => "o endereço não foi achado",
        ureq::Error::Io(_) | ureq::Error::ConnectionFailed => "a conexão falhou",
        ureq::Error::Tls(_) | ureq::Error::Rustls(_) => "a conexão segura foi recusada",
        _ => "a resposta não chegou inteira",
    }
}

/// O endereço da API, ou nada quando a configuração não traz um que valha.
#[tauri::command]
pub fn api_base(api: State<'_, Arc<Api>>) -> Option<String> {
    api.base.clone()
}

/// O endereço do Tenancy web, ou nada quando a configuração não traz um que valha.
#[tauri::command]
pub fn web_base(api: State<'_, Arc<Api>>) -> Option<String> {
    api.web.clone()
}

/// Um pedido à API, fora da linha da janela.
#[tauri::command]
pub async fn api_pedir(api: State<'_, Arc<Api>>, pedido: Pedido) -> Result<Resposta, String> {
    let api = api.inner().clone();
    tauri::async_runtime::spawn_blocking(move || api.pedir(pedido)).await.map_err(|_| "o pedido ao Tenancy parou".to_string())?
}

#[cfg(test)]
mod testes {
    use super::*;
    use std::io::{Read, Write};
    use std::net::TcpListener;
    use std::sync::mpsc::{channel, Receiver};

    /// Um servidor falso neste computador: guarda o pedido e responde sempre o mesmo.
    fn servidor(resposta: Option<&'static str>) -> (String, Receiver<String>) {
        let l = TcpListener::bind("127.0.0.1:0").unwrap();
        let base = format!("http://{}/api/v1", l.local_addr().unwrap());
        let (manda, recebe) = channel();
        std::thread::spawn(move || {
            for c in l.incoming() {
                let mut c = c.unwrap();
                let mut lido = Vec::new();
                let mut buf = [0u8; 4096];
                loop {
                    let n = c.read(&mut buf).unwrap_or(0);
                    lido.extend_from_slice(&buf[..n]);
                    let texto = String::from_utf8_lossy(&lido).into_owned();
                    let inteiro = texto.split_once("\r\n\r\n").is_some_and(|(cabeca, corpo)| {
                        let tamanho = cabeca.lines().find_map(|l| l.to_ascii_lowercase().strip_prefix("content-length:").and_then(|v| v.trim().parse::<usize>().ok()));
                        corpo.len() >= tamanho.unwrap_or(0)
                    });
                    if n == 0 || inteiro {
                        let _ = manda.send(texto);
                        break;
                    }
                }
                match resposta {
                    Some(r) => {
                        let _ = c.write_all(r.as_bytes());
                    }
                    None => std::thread::sleep(Duration::from_secs(5)),
                }
            }
        });
        (base, recebe)
    }

    fn api(base: &str) -> Api {
        Api::nova(base_valida(base), "0.0.0", Duration::from_millis(1500))
    }

    fn pedido(metodo: &str, url: String, cabecalhos: &[(&str, &str)], corpo: Option<&str>) -> Pedido {
        Pedido { metodo: metodo.into(), url, cabecalhos: cabecalhos.iter().map(|(a, b)| (a.to_string(), b.to_string())).collect(), corpo: corpo.map(String::from) }
    }

    #[test]
    fn a_base_vem_da_configuracao() {
        let boa = "https://tenancy.exemplo.invalid/api/v1";
        let arquivo = |v: &str| format!("{{\"api\":\"{v}\"}}");
        assert_eq!(achar_base(Some(format!(" {boa}/ ")), Some(&arquivo("https://outro.exemplo.invalid")), "api", None).as_deref(), Some(boa));
        assert_eq!(achar_base(None, Some(&arquivo(boa)), "api", Some("https://pacote.exemplo.invalid")).as_deref(), Some(boa));
        assert_eq!(achar_base(Some("".into()), Some("{}"), "api", Some(boa)).as_deref(), Some(boa));
        assert_eq!(achar_base(None, None, "api", None), None);
        // Errado num lugar não cai calado no seguinte.
        assert_eq!(achar_base(Some("tenancy".into()), Some(&arquivo(boa)), "api", Some(boa)), None);
        assert_eq!(achar_base(None, Some("não é json"), "api", Some(boa)), None);
    }

    #[test]
    fn o_endereco_do_web_e_outro_campo_do_mesmo_arquivo() {
        let os_dois = r#"{"api":"https://api.exemplo.invalid/api/v1","web":"https://web.exemplo.invalid/"}"#;
        assert_eq!(achar_base(None, Some(os_dois), "web", None).as_deref(), Some("https://web.exemplo.invalid"));
        assert_eq!(achar_base(None, Some(r#"{"api":"https://api.exemplo.invalid"}"#), "web", None), None);
        assert_eq!(achar_base(None, Some(r#"{"web":"http://web.exemplo.invalid"}"#), "web", Some("https://pacote.exemplo.invalid")), None);
    }

    #[test]
    fn so_https_ou_este_computador() {
        for ruim in ["http://tenancy.exemplo.invalid", "https://lia:senha@exemplo.invalid", "https://exemplo.invalid/?a=1", "https://exemplo.invalid/#a", "file:///etc/passwd", ""] {
            assert_eq!(base_valida(ruim), None, "{ruim}");
        }
        assert_eq!(base_valida("http://127.0.0.1:3000/api/v1/").as_deref(), Some("http://127.0.0.1:3000/api/v1"));
    }

    #[test]
    fn o_login_sai_inteiro_e_a_resposta_volta_com_o_status() {
        let (base, recebe) = servidor(Some("HTTP/1.1 401 Unauthorized\r\nContent-Length: 25\r\nConnection: close\r\n\r\n{\"message\":\"Unauthorized\"}"));
        let corpo = r#"{"email":"lia@exemplo.invalid","password":"senha-de-exemplo"}"#;
        let r = api(&base).pedir(pedido("POST", format!("{base}/auth/login"), &[("Content-Type", "application/json")], Some(corpo))).unwrap();
        assert!(matches!(&r, Resposta::Veio { status: 401, corpo } if corpo.starts_with("{\"message\"")), "{r:?}");
        let chegou = recebe.recv().unwrap();
        assert!(chegou.starts_with("POST /api/v1/auth/login HTTP/1.1\r\n"), "{chegou}");
        assert!(chegou.ends_with(corpo));
        let sistema = if cfg!(windows) { "windows" } else if cfg!(target_os = "macos") { "macos" } else { "linux" };
        assert!(chegou.to_ascii_lowercase().contains(&format!("user-agent: novasce-tenancy-{sistema}/0.0.0\r\n")), "{chegou}");
        assert!(!chegou.to_ascii_lowercase().contains("x-tenancy-client"), "{chegou}");
        assert_eq!(serde_json::to_value(&r).unwrap()["status"], 401);
    }

    #[test]
    fn a_chave_vai_no_cabecalho_e_o_desvio_nao_e_seguido() {
        let (outro, foi_para_outro) = servidor(Some("HTTP/1.1 200 OK\r\nContent-Length: 0\r\nConnection: close\r\n\r\n"));
        let desvio: &'static str = Box::leak(format!("HTTP/1.1 302 Found\r\nLocation: {outro}/x\r\nContent-Length: 0\r\nConnection: close\r\n\r\n").into_boxed_str());
        let (base, recebe) = servidor(Some(desvio));
        let r = api(&base).pedir(pedido("GET", format!("{base}/tasks?status=FAZENDO"), &[("Authorization", "Bearer chave-de-exemplo"), ("X-Linha", "LOJA")], None)).unwrap();
        assert!(matches!(r, Resposta::Veio { status: 302, .. }), "{r:?}");
        let chegou = recebe.recv().unwrap().to_ascii_lowercase();
        assert!(chegou.starts_with("get /api/v1/tasks?status=fazendo http/1.1\r\n"));
        assert!(chegou.contains("authorization: bearer chave-de-exemplo\r\n") && chegou.contains("x-linha: loja\r\n"));
        assert!(foi_para_outro.recv_timeout(Duration::from_millis(200)).is_err(), "a chave foi para outro lugar");
    }

    #[test]
    fn sem_resposta_e_falha_de_rede_sem_o_endereco() {
        let (base, _recebe) = servidor(None);
        let r = api(&base).pedir(pedido("GET", format!("{base}/auth/me"), &[], None)).unwrap();
        assert_eq!(r, Resposta::Falhou { falha_de_rede: "o prazo passou" });
        assert_eq!(serde_json::to_value(&r).unwrap(), serde_json::json!({ "falhaDeRede": "o prazo passou" }));
        // Ninguém ouve nesta porta: ela acabou de fechar.
        let porta = TcpListener::bind("127.0.0.1:0").unwrap().local_addr().unwrap().port();
        let base = format!("http://127.0.0.1:{porta}");
        // O Windows tenta a porta fechada por uns 2 s antes de desistir: o prazo aqui é maior que isso.
        let paciente = Api::nova(base_valida(&base), "0.0.0", Duration::from_secs(15));
        assert_eq!(paciente.pedir(pedido("GET", format!("{base}/auth/me"), &[], None)).unwrap(), Resposta::Falhou { falha_de_rede: "a conexão falhou" });
    }

    #[test]
    fn so_sai_o_que_e_para_o_tenancy() {
        let a = api("https://tenancy.exemplo.invalid/api/v1");
        let vai = |url: &str, metodo: &str, c: &[(&str, &str)]| a.conferir(&pedido(metodo, url.into(), c, None));
        assert!(vai("https://tenancy.exemplo.invalid/api/v1/auth/me", "GET", &[("Authorization", "x")]).is_ok());
        for url in ["https://outro.exemplo.invalid/api/v1/x", "https://tenancy.exemplo.invalid/api/v1.outro.invalid/x", "https://tenancy.exemplo.invalid/api/v1"] {
            assert!(vai(url, "GET", &[]).is_err(), "{url}");
        }
        assert!(vai("https://tenancy.exemplo.invalid/api/v1/x", "TRACE", &[]).is_err());
        assert!(vai("https://tenancy.exemplo.invalid/api/v1/x", "GET", &[("Host", "outro")]).is_err());
        // Estes dois dizem "vim do login do web": o app nunca os manda, nem se a tela pedir, nem troca o nome dele.
        for c in ["x-tenancy-client-ip", "X-Tenancy-Client-UA", "User-Agent"] {
            assert!(vai("https://tenancy.exemplo.invalid/api/v1/auth/login", "POST", &[(c, "Mozilla/5.0")]).is_err(), "{c}");
        }
        // Nem aprovar: o sim é do navegador.
        for rota in ["os/me/sessoes-pedidas/x/aprovar", "OS/me/Sessoes-Pedidas/x/aprovar", "os/me/sessoes-pedidas"] {
            assert!(vai(&format!("https://tenancy.exemplo.invalid/api/v1/{rota}"), "POST", &[("Authorization", "x")]).is_err(), "{rota}");
        }
        let token = [("X-Maquina-Token", "token-de-exemplo")];
        assert!(vai("https://tenancy.exemplo.invalid/api/v1/os/esta-maquina/sessoes", "GET", &token).is_ok());
        for url in ["https://tenancy.exemplo.invalid/api/v1/auth/me", "https://tenancy.exemplo.invalid/api/v1/os/me/maquinas"] {
            let e = vai(url, "GET", &token).unwrap_err();
            assert!(e.contains("token deste computador") && !e.contains("token-de-exemplo"), "{e}");
        }
        assert!(api("").conferir(&pedido("GET", "/x".into(), &[], None)).is_err());
        // O valor torto não aparece no erro.
        let e = a.pedir(pedido("GET", "https://tenancy.exemplo.invalid/api/v1/x".into(), &[("Authorization", "Bearer chave\nde-exemplo")], None)).unwrap_err();
        assert!(!e.contains("chave"));
    }
}
