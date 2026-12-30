//! O que as mãos do Linux e do Windows têm em comum. O app fala um protocolo só
//! (`protocolo`); quem responde é o `servidor`, dentro do próprio app ou no
//! ajudante do host (`maos-host servir`), que o app em Flatpak chama pelo
//! `flatpak-spawn --host`. O que muda por sistema entra pelo trait `Sistema`.

pub mod ajudante;
pub mod arquivos;
pub mod comandos;
pub mod conta;
pub mod dentro;
pub mod notas;
pub mod protocolo;
pub mod registros;
pub mod servidor;
pub mod terminal;
pub mod texto;
