// Os comandos do app só valem com permissão: a janela `principal` recebe as
// dela na capacidade; a janela `agentes` (página do web) não recebe nenhuma.
fn main() {
    manifesto_das_provas();
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(
        tauri_build::AppManifest::new().commands(&[
            "tipo_da_mao",
            "info",
            "imprimir_e_sair",
            "abrir_agentes",
            "mao_ligar",
            "mao_pedir",
            "api_base",
            "web_base",
            "api_pedir",
            "banco_ler",
            "banco_gravar",
            "longe_ler",
            "longe_gravar",
            "longe_gastar",
            "rascunhos_ler",
            "rascunho_comecar",
            "rascunho_somar",
            "rascunho_apagar",
            "rascunho_separar",
            "atualizar_montagem",
            "atualizar_conferir",
            "atualizar_baixar",
            "atualizar_instalar",
        ]),
    ))
    .expect("o build do Tenancy falhou");
}

/// No Windows, o tauri-build põe o manifesto só no programa. Sem ele, a prova e o
/// teste que abrem o Tauri inteiro morrem ao carregar (falta o `TaskDialogIndirect`).
fn manifesto_das_provas() {
    let de = |v: &str| std::env::var(v).unwrap_or_default();
    if de("CARGO_CFG_TARGET_OS") != "windows" || de("CARGO_CFG_TARGET_ENV") != "msvc" {
        return;
    }
    let manifesto = std::path::Path::new(&de("CARGO_MANIFEST_DIR")).join("provas.manifest");
    println!("cargo:rerun-if-changed={}", manifesto.display());
    for alvo in ["tests", "examples"] {
        println!("cargo:rustc-link-arg-{alvo}=/MANIFEST:EMBED");
        println!("cargo:rustc-link-arg-{alvo}=/MANIFESTINPUT:{}", manifesto.display());
    }
}
