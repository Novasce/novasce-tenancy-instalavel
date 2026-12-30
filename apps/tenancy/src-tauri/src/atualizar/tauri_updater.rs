//! O Windows: o atualizador do Tauri. O endereço do `latest.json` e a parte
//! pública da chave entram na montagem (`TENANCY_ATUALIZAR` e
//! `TENANCY_ATUALIZAR_CHAVE`), e só dali: quem mexe no ambiente da pessoa não troca
//! a chave que confere o pacote. Sem os dois, a montagem não tem canal.

use std::sync::Mutex;
use std::time::Duration;

use tauri::{AppHandle, Manager, Runtime, Url};
use tauri_plugin_updater::{Error, Update, UpdaterExt};

use super::Falha;

/// Um `latest.json` que não chega neste prazo conta como sem rede. O pacote não tem prazo.
const PRAZO: Duration = Duration::from_secs(30);

pub struct Canal {
    pub endereco: String,
    pub chave: String,
}

/// O que a última conferência achou e, depois de baixado, o pacote já conferido.
#[derive(Default)]
pub struct Achada(pub Mutex<Option<(Update, Option<Vec<u8>>)>>);

pub fn canal(endereco: Option<&str>, chave: Option<&str>) -> Option<Canal> {
    let endereco = crate::api::base_valida(endereco?)?;
    let chave = chave?.trim();
    (!chave.is_empty()).then(|| Canal { endereco, chave: chave.to_string() })
}

pub fn do_pacote() -> Option<Canal> {
    canal(option_env!("TENANCY_ATUALIZAR"), option_env!("TENANCY_ATUALIZAR_CHAVE"))
}

fn falha(e: &Error) -> Falha {
    match e {
        Error::Minisign(_) | Error::Base64(_) | Error::SignatureUtf8(_) | Error::SignedVersionMismatch { .. } | Error::MissingSignedVersion => Falha::Origem,
        // O corpo que não se lê também vem como erro da rede: só a conexão conta como sem rede.
        Error::Reqwest(e) if e.is_decode() => Falha::Resposta,
        Error::Reqwest(_) => Falha::SemRede,
        _ => Falha::Resposta,
    }
}

pub async fn conferir_do_pacote<R: Runtime>(app: &AppHandle<R>) -> Result<Option<(String, bool)>, Falha> {
    conferir(app, &do_pacote().ok_or(Falha::Resposta)?).await
}

pub async fn conferir<R: Runtime>(app: &AppHandle<R>, canal: &Canal) -> Result<Option<(String, bool)>, Falha> {
    let endereco = Url::parse(&canal.endereco).map_err(|_| Falha::Resposta)?;
    let procurar = || -> tauri_plugin_updater::Result<_> { app.updater_builder().pubkey(&canal.chave).endpoints(vec![endereco])?.timeout(PRAZO).build() };
    let mut nova = procurar().map_err(|e| falha(&e))?.check().await.map_err(|e| falha(&e))?;
    if let Some(u) = &mut nova {
        // O prazo era do `latest.json`: o pacote numa rede lenta leva o tempo dele.
        u.timeout = None;
    }
    let versao = nova.as_ref().map(|u| (u.version.clone(), false));
    *app.state::<Achada>().0.lock().unwrap() = nova.map(|u| (u, None));
    Ok(versao)
}

/// Baixa e confere a assinatura e a versão assinada. O pacote recusado não fica.
pub async fn baixar<R: Runtime>(app: &AppHandle<R>, mut andou: impl FnMut(Option<f64>)) -> Result<(), Falha> {
    let achada = app.state::<Achada>();
    let u = achada.0.lock().unwrap().as_ref().map(|(u, _)| u.clone()).ok_or(Falha::Resposta)?;
    let mut chegou = 0;
    let mut dito = 0;
    let pacote = u
        .download(
            |n, total| {
                chegou += n;
                let parte = total.filter(|t| *t > 0).map(|t| chegou as f64 / t as f64);
                // A tela só mostra a porcentagem inteira.
                let cem = parte.map_or(0, |p| (p * 100.0) as u32);
                if cem > dito {
                    dito = cem;
                    andou(parte);
                }
            },
            || {},
        )
        .await
        .map_err(|e| falha(&e))?;
    *achada.0.lock().unwrap() = Some((u, Some(pacote)));
    Ok(())
}

/// Confere de novo, abre o instalador e fecha o app: o plugin sai com `exit(0)`. Só volta se falhar.
pub fn instalar<R: Runtime>(app: &AppHandle<R>) -> Result<(), String> {
    let achada = app.state::<Achada>();
    let guardada = achada.0.lock().unwrap();
    let Some((u, Some(pacote))) = guardada.as_ref() else {
        return Err("a versão nova ainda não baixou".into());
    };
    u.install(pacote).map_err(|e| format!("a versão nova não entrou ({:?})", falha(&e)))
}
