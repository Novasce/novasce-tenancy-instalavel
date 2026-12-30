//! A atualização deste sistema: saber, baixar, conferir a origem e instalar. A
//! regra de quando (nunca sozinho, nunca para trás) está em `pacotes/atualizar`;
//! aqui ficam as mãos. No Windows, o atualizador do Tauri, com o `latest.json` das
//! versões públicas do repositório; no Flatpak, o remoto de onde o app veio e o
//! portal do Flatpak. Noutra montagem não há canal, e a tela diz isso.

#[cfg(target_os = "linux")]
mod flatpak;
/// Os testes dele rodam em qualquer sistema, com servidor falso (`tests/atualizar.rs`).
#[cfg(windows)]
pub mod tauri_updater;

use serde::Serialize;
use tauri::ipc::Channel;
use tauri::AppHandle;

/// Por que um passo não deu certo. A frase é da tela.
#[derive(Clone, Copy, Debug, PartialEq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum Falha {
    SemRede,
    /// A assinatura não confere, ou não há como conferir: nada é instalado.
    Origem,
    /// A versão nova pede mais permissões que a de agora.
    Permissao,
    Negada,
    Resposta,
}

#[derive(Debug, PartialEq, Serialize)]
#[serde(untagged)]
pub enum Conferida {
    /// `pronta`: já está instalada ao lado da aberta.
    Achou { versao: String, pronta: bool },
    Nada { nada: bool },
    Falhou { falha: Falha },
}

#[derive(Debug, PartialEq, Serialize)]
#[serde(untagged)]
pub enum Baixada {
    Veio { ok: bool },
    Falhou { falha: Falha },
}

#[derive(Serialize)]
pub struct Montagem {
    modo: Option<&'static str>,
    instalada: String,
}

impl From<Result<Option<(String, bool)>, Falha>> for Conferida {
    fn from(r: Result<Option<(String, bool)>, Falha>) -> Self {
        match r {
            Ok(Some((versao, pronta))) => Self::Achou { versao, pronta },
            Ok(None) => Self::Nada { nada: true },
            Err(falha) => Self::Falhou { falha },
        }
    }
}

impl From<Result<(), Falha>> for Baixada {
    fn from(r: Result<(), Falha>) -> Self {
        match r {
            Ok(()) => Self::Veio { ok: true },
            Err(falha) => Self::Falhou { falha },
        }
    }
}

#[cfg(target_os = "linux")]
async fn fora_da_janela<T: Send + 'static>(f: impl FnOnce() -> T + Send + 'static) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(f).await.map_err(|_| "a atualização parou".to_string())
}

#[tauri::command]
pub async fn atualizar_montagem(app: AppHandle) -> Result<Montagem, String> {
    #[cfg(target_os = "linux")]
    let modo = fora_da_janela(|| flatpak::com_canal().then_some("ao-lado")).await?;
    #[cfg(windows)]
    let modo = tauri_updater::do_pacote().map(|_| "ao-fechar");
    #[cfg(not(any(target_os = "linux", windows)))]
    let modo = None;
    Ok(Montagem { modo, instalada: app.package_info().version.to_string() })
}

#[tauri::command]
pub async fn atualizar_conferir(app: AppHandle) -> Result<Conferida, String> {
    #[cfg(target_os = "linux")]
    return fora_da_janela(|| flatpak::conferir().into()).await.inspect(|_| drop(app));
    #[cfg(windows)]
    return Ok(tauri_updater::conferir_do_pacote(&app).await.into());
    #[cfg(not(any(target_os = "linux", windows)))]
    sem_canal(app)
}

/// Traz a versão nova e confere a origem. Não fecha nada: no Linux ela fica ao lado, no Windows espera na memória.
#[tauri::command]
pub async fn atualizar_baixar(app: AppHandle, canal: Channel<Option<f64>>) -> Result<Baixada, String> {
    #[cfg(any(target_os = "linux", windows))]
    let andou = move |parte| {
        let _ = canal.send(parte);
    };
    #[cfg(target_os = "linux")]
    return fora_da_janela(move || flatpak::baixar(andou).into()).await.inspect(|_| drop(app));
    #[cfg(windows)]
    return Ok(tauri_updater::baixar(&app, andou).await.into());
    #[cfg(not(any(target_os = "linux", windows)))]
    {
        drop(canal);
        sem_canal(app)
    }
}

/// Só depois do clique e com as sessões encerradas. Dando certo, o app fecha aqui.
#[tauri::command]
pub async fn atualizar_instalar(app: AppHandle) -> Result<(), String> {
    #[cfg(target_os = "linux")]
    {
        fora_da_janela(flatpak::reabrir).await??;
        app.exit(0);
        Ok(())
    }
    #[cfg(windows)]
    return tauri_updater::instalar(&app);
    #[cfg(not(any(target_os = "linux", windows)))]
    sem_canal(app)
}

#[cfg(not(any(target_os = "linux", windows)))]
fn sem_canal<T>(_: AppHandle) -> Result<T, String> {
    Err("esta montagem não recebe versões novas".into())
}

#[cfg(test)]
mod testes {
    use super::*;

    /// A forma que `pacotes/atualizar` espera.
    #[test]
    fn a_forma_que_a_tela_le() {
        let json = |v: serde_json::Value| v.to_string();
        assert_eq!(json(serde_json::to_value(Conferida::from(Ok(Some(("0.3.0".into(), false))))).unwrap()), r#"{"pronta":false,"versao":"0.3.0"}"#);
        assert_eq!(json(serde_json::to_value(Conferida::from(Ok(None))).unwrap()), r#"{"nada":true}"#);
        assert_eq!(json(serde_json::to_value(Conferida::from(Err(Falha::SemRede))).unwrap()), r#"{"falha":"sem-rede"}"#);
        assert_eq!(json(serde_json::to_value(Baixada::from(Ok(()))).unwrap()), r#"{"ok":true}"#);
        assert_eq!(json(serde_json::to_value(Baixada::from(Err(Falha::Origem))).unwrap()), r#"{"falha":"origem"}"#);
    }

    /// A versão mora em dois arquivos: diferentes, o Linux ofereceria a própria versão ou calaria a nova.
    #[test]
    fn a_versao_do_app_e_a_do_flatpak_sao_a_mesma() {
        let conf: serde_json::Value = serde_json::from_str(include_str!("../../tauri.conf.json")).unwrap();
        let versao = conf["version"].as_str().unwrap();
        let info = include_str!("../../../../../flatpak/com.novasce.Tenancy.metainfo.xml");
        let primeira = info.split("<release version=\"").nth(1).and_then(|r| r.split('"').next()).unwrap();
        assert_eq!(primeira, versao);
    }

    /// No Windows a assinatura tem de trazer a versão: sem isso, um `latest.json` torto poria uma antiga no lugar.
    #[test]
    fn o_windows_exige_a_versao_na_assinatura() {
        let conf: serde_json::Value = serde_json::from_str(include_str!("../../tauri.windows.conf.json")).unwrap();
        let u = &conf["plugins"]["updater"];
        assert_eq!(u["requireSignedVersion"], true);
        assert!(u.get("allowDowngrades").is_none() && u.get("dangerousInsecureTransportProtocol").is_none());
        assert_eq!(u["pubkey"], "", "a chave pública entra na montagem, pela configuração");
        assert!(conf["bundle"].get("createUpdaterArtifacts").is_none(), "só a publicação assina");
    }
}
