//! O app Tenancy. A janela `principal` é a casca local; as sessões, os processos,
//! o git e os arquivos são da mão do host, em `mao`. Com `--ensaio` a tela usa a
//! mão de ensaio, com dados fictícios; com `--autoteste` o app roda o roteiro de
//! geometria, imprime o JSON e fecha.

pub mod api;
pub mod atualizar;
pub mod banco;
pub mod janela_web;
pub mod mao;
pub mod rascunhos;

use serde::Serialize;
use tauri::Manager;

#[derive(Serialize)]
struct Info {
    versao: String,
    flatpak: bool,
    autoteste: bool,
    tema: Option<String>,
}

/// O valor de `--nome valor` nos argumentos.
pub fn argumento<I: IntoIterator<Item = String>>(args: I, nome: &str) -> Option<String> {
    let mut it = args.into_iter();
    while let Some(a) = it.next() {
        if a == nome {
            return it.next();
        }
    }
    None
}

pub fn tem_argumento<I: IntoIterator<Item = String>>(args: I, nome: &str) -> bool {
    args.into_iter().any(|a| a == nome)
}

/// `1024x728` em largura e altura.
pub fn tamanho(texto: &str) -> Option<(f64, f64)> {
    let (l, a) = texto.split_once('x')?;
    Some((l.parse().ok()?, a.parse().ok()?))
}

#[tauri::command]
fn info(app: tauri::AppHandle) -> Info {
    Info {
        versao: app.package_info().version.to_string(),
        flatpak: std::env::var_os("FLATPAK_ID").is_some(),
        autoteste: tem_argumento(std::env::args(), "--autoteste"),
        tema: argumento(std::env::args(), "--tema"),
    }
}

/// Só o autoteste usa: a saída do roteiro vai para a saída padrão e o app fecha.
#[tauri::command]
fn imprimir_e_sair(app: tauri::AppHandle, json: String) {
    if tem_argumento(std::env::args(), "--autoteste") {
        println!("{json}");
        app.exit(0);
    }
}

pub fn run() {
    let mut construtor = tauri::Builder::default();
    // Um app por pessoa: duas janelas gravariam a lista de sessões uma por cima da outra. Abrir de novo traz a que já
    // está aberta. O ensaio não mexe em nada da pessoa e pode abrir ao lado.
    if mao::tipo_da_mao() != "ensaio" {
        construtor = construtor.plugin(tauri_plugin_single_instance::init(|app, _, _| {
            if let Some(j) = app.get_webview_window("principal") {
                let _ = j.unminimize();
                let _ = j.show();
                let _ = j.set_focus();
            }
        }));
    }
    #[cfg(windows)]
    {
        construtor = construtor.plugin(tauri_plugin_updater::Builder::new().build()).manage(atualizar::tauri_updater::Achada::default());
    }
    construtor
        .plugin(tauri_plugin_opener::init())
        .manage(std::sync::Arc::new(mao::Estado::default()))
        .setup(|app| {
            app.manage(banco::do_app(app));
            app.manage(std::sync::Arc::new(rascunhos::do_app(app)));
            app.manage(std::sync::Arc::new(api::Api::do_app(&app.package_info().version.to_string())));
            if let Some(janela) = app.get_webview_window("principal") {
                // A escala da tela no X sem tela é emulada como no monitor de verdade:
                // a janela cresce na mesma proporção e o zoom devolve a área em CSS ao
                // tamanho pedido, com devicePixelRatio igual à escala.
                let escala = argumento(std::env::args(), "--escala").and_then(|e| e.parse::<f64>().ok()).unwrap_or(1.0);
                if let Some((l, a)) = argumento(std::env::args(), "--janela").as_deref().and_then(tamanho) {
                    let _ = janela.set_min_size(Some(tauri::LogicalSize::new(l * escala, a * escala)));
                    let _ = janela.set_size(tauri::LogicalSize::new(l * escala, a * escala));
                }
                if escala != 1.0 {
                    let _ = janela.set_zoom(escala);
                }
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            mao::tipo_da_mao,
            mao::mao_ligar,
            mao::mao_pedir,
            api::api_base,
            api::web_base,
            api::api_pedir,
            atualizar::atualizar_montagem,
            atualizar::atualizar_conferir,
            atualizar::atualizar_baixar,
            atualizar::atualizar_instalar,
            banco::banco_ler,
            banco::banco_gravar,
            banco::longe_ler,
            banco::longe_gravar,
            banco::longe_gastar,
            rascunhos::rascunhos_ler,
            rascunhos::rascunho_comecar,
            rascunhos::rascunho_somar,
            rascunhos::rascunho_apagar,
            rascunhos::rascunho_separar,
            info,
            imprimir_e_sair,
            janela_web::abrir_agentes
        ])
        .run(tauri::generate_context!())
        .expect("o Tenancy não abriu");
}

#[cfg(test)]
mod testes {
    use super::*;

    fn args(v: &[&str]) -> Vec<String> {
        v.iter().map(|s| s.to_string()).collect()
    }

    #[test]
    fn argumentos_do_autoteste() {
        let a = args(&["novasce-tenancy", "--autoteste", "--janela", "1024x728", "--tema", "escuro"]);
        assert!(tem_argumento(a.clone(), "--autoteste"));
        assert_eq!(argumento(a.clone(), "--janela").as_deref().and_then(tamanho), Some((1024.0, 728.0)));
        assert_eq!(argumento(a.clone(), "--tema").as_deref(), Some("escuro"));
        assert_eq!(argumento(a, "--escala"), None);
        assert!(!tem_argumento(args(&["novasce-tenancy", "--autoteste-x"]), "--autoteste"));
        assert_eq!(tamanho("1024"), None);
    }
}
