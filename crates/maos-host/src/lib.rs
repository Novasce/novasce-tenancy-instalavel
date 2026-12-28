//! As mãos do Tenancy no host Linux. No app fora do Flatpak rodam dentro dele; no
//! Flatpak, dentro do ajudante (`maos-host servir`), que o app chama pelo
//! `flatpak-spawn --host` (caminho B da spec 8.2: só um processo do próprio
//! sistema abre terminal de controle nele).

pub mod cofre;
pub mod processos;
pub mod sistema;

pub use maos_comum::{ajudante, arquivos, comandos, dentro, protocolo, servidor, terminal};
