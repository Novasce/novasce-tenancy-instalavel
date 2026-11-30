//! As mãos do Tenancy no Windows, ao lado das do Linux (`crates/maos-host`): o que troca a peça de cada sistema na
//! tabela 3.1 da spec. Só existe no Windows; nos outros sistemas o crate é vazio.
//!
//! - `processos`: a sessão inteira num Job Object; encerrar pede com Ctrl+Break e, passado o prazo, encerra o job
//!   (sem sinais no Windows). O app nunca entra no job.
//! - `terminal`: o pseudoterminal pelo ConPTY, com o `portable-pty`.
//! - `cofre`: o token e as senhas no Gerenciador de Credenciais, pelo `keyring`. O valor nunca vai para log.
#![cfg(windows)]

pub mod cofre;
pub mod processos;
pub mod terminal;
