//! O ajudante do host para o app em Flatpak. Primeiro o da imagem do sistema; se
//! ele não existe ou fala outro protocolo, o que vem dentro do pacote, chamado
//! pelo caminho em que o sistema instalou o app.

use std::path::Path;
use std::process::{Command, Stdio};

use maos_host::ajudante::Cliente;
use maos_host::protocolo::{Evento, PROTOCOLO};

/// Onde a imagem do sistema põe o ajudante.
pub const NA_IMAGEM: &str = "/usr/libexec/novasce/maos-host";
/// Onde ele fica dentro do pacote (`/app/libexec/maos-host`).
const NO_PACOTE: &str = "libexec/maos-host";

pub fn dentro() -> bool {
    Path::new("/.flatpak-info").exists()
}

/// O `app-path` do `/.flatpak-info`: a pasta `files` do app, vista do sistema.
pub fn pasta_do_app(info: &str) -> Option<String> {
    let mut na_instancia = false;
    for linha in info.lines().map(str::trim) {
        if linha.starts_with('[') {
            na_instancia = linha == "[Instance]";
        } else if na_instancia {
            if let Some(v) = linha.strip_prefix("app-path=") {
                return Some(v.trim_end_matches('/').to_string());
            }
        }
    }
    None
}

/// Os lugares do ajudante, na ordem em que o app tenta.
pub fn candidatos(info: &str) -> Vec<String> {
    let mut lista = vec![NA_IMAGEM.to_string()];
    lista.extend(pasta_do_app(info).map(|p| format!("{p}/{NO_PACOTE}")));
    lista
}

/// O comando no sistema. `--watch-bus` encerra o ajudante se o app cair.
pub fn no_sistema(ajudante: &str, args: &[&str]) -> Command {
    let mut c = Command::new("flatpak-spawn");
    c.args(["--host", "--watch-bus", ajudante]).args(args);
    c
}

fn fala_o_mesmo(ajudante: &str) -> bool {
    let saida = no_sistema(ajudante, &["versao"]).stdin(Stdio::null()).stderr(Stdio::null()).output();
    saida
        .ok()
        .filter(|o| o.status.success())
        .and_then(|o| serde_json::from_slice::<serde_json::Value>(&o.stdout).ok())
        .is_some_and(|v| v["protocolo"] == PROTOCOLO)
}

pub fn abrir(emitir: impl Fn(Evento) + Send + 'static) -> Result<Cliente, String> {
    let info = std::fs::read_to_string("/.flatpak-info").unwrap_or_default();
    let ajudante = candidatos(&info)
        .into_iter()
        .find(|c| fala_o_mesmo(c))
        .ok_or("as sessões precisam do ajudante do Tenancy no sistema, e ele não respondeu. Reinstale o Tenancy")?;
    Cliente::abrir(&mut no_sistema(&ajudante, &["servir"]), emitir)
}

#[cfg(test)]
mod testes {
    use super::*;

    const INFO: &str = "[Application]\nname=com.novasce.Tenancy\napp-path=/errado\n\n[Instance]\ninstance-id=1\napp-path=/var/lib/flatpak/app/com.novasce.Tenancy/x86_64/teste/abc/files\nruntime-path=/x\n";

    #[test]
    fn imagem_primeiro_e_depois_o_pacote() {
        assert_eq!(
            candidatos(INFO),
            vec![NA_IMAGEM.to_string(), "/var/lib/flatpak/app/com.novasce.Tenancy/x86_64/teste/abc/files/libexec/maos-host".to_string()]
        );
        assert_eq!(candidatos(""), vec![NA_IMAGEM.to_string()]);
    }

    #[test]
    fn comando_pelo_flatpak_spawn() {
        let c = no_sistema(NA_IMAGEM, &["servir"]);
        let args: Vec<_> = c.get_args().map(|a| a.to_string_lossy().into_owned()).collect();
        assert_eq!(args, ["--host", "--watch-bus", NA_IMAGEM, "servir"]);
    }

    /// O manifesto do Flatpak põe o ajudante onde o app procura.
    #[test]
    fn o_manifesto_leva_o_ajudante() {
        let m = include_str!("../../../../../flatpak/com.novasce.Tenancy.yml");
        assert!(m.contains(&format!("/app/{NO_PACOTE}")));
        assert!(m.contains("--talk-name=org.freedesktop.Flatpak"));
    }
}
