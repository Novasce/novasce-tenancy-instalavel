//! A prova da atualização no Windows, sem a tela: procura no `latest.json` dado,
//! baixa, confere e, com `--instalar`, troca. Usa as mãos do app, com o endereço e
//! a chave da linha de comando. Quem a chama é `scripts/windows/atualizar.ps1`.

#[cfg(windows)]
fn main() {
    use tauri_plugin_updater::Builder;
    use tenancy_app::atualizar::tauri_updater::{baixar, canal, conferir, instalar, Achada};

    let args: Vec<String> = std::env::args().skip(1).collect();
    let canal = canal(args.first().map(String::as_str), args.get(1).map(String::as_str)).expect("uso: atualizar <latest.json> <chave pública> [--instalar]");
    let mut contexto = tauri::generate_context!();
    contexto.config_mut().app.windows.clear();
    let app = tauri::Builder::default().plugin(Builder::new().build()).manage(Achada::default()).build(contexto).expect("a prova não abriu");
    let achou = tauri::async_runtime::block_on(conferir(app.handle(), &canal));
    println!("conferir: {achou:?}");
    if !matches!(achou, Ok(Some(_))) {
        std::process::exit(if achou.is_ok() { 0 } else { 2 });
    }
    let veio = tauri::async_runtime::block_on(baixar(app.handle(), |_| {}));
    println!("baixar: {veio:?}");
    if veio.is_err() {
        std::process::exit(3);
    }
    if args.iter().any(|a| a == "--instalar") {
        // Dando certo, o plugin abre o instalador e sai com 0.
        println!("instalar: {:?}", instalar(app.handle()));
        std::process::exit(4);
    }
}

#[cfg(not(windows))]
fn main() {
    println!("esta prova é do Windows");
}
