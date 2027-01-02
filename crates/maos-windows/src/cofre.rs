//! O cofre no Windows: o Gerenciador de Credenciais, pelo `keyring` (o mesmo serviço e conta do Linux, `novasce` e
//! `tenancy-pessoa`). Daqui só sai presença para log e tela; o valor só serve a quem precisa dele.

use keyring::Entry;

pub const SERVICO: &str = "novasce";
pub const CONTA: &str = "tenancy-pessoa";
/// A chave de acesso da conta do app: nunca a mesma conta do login do OS.
pub const SESSAO: &str = "tenancy-sessao";
/// O token deste computador no Tenancy, para aprovar de longe.
pub const MAQUINA: &str = "tenancy-maquina";

/// O valor guardado. Não implementa Debug nem Display: não cai num log por engano.
pub struct Segredo(String);

impl Segredo {
    pub fn expor(&self) -> &str {
        &self.0
    }
}

fn entrada(servico: &str, conta: &str) -> Result<Entry, String> {
    Entry::new(servico, conta).map_err(|e| format!("cofre: {e}"))
}

pub fn gravar(servico: &str, conta: &str, valor: &str) -> Result<(), String> {
    entrada(servico, conta)?.set_password(valor).map_err(|e| format!("cofre: {e}"))
}

pub fn ler(servico: &str, conta: &str) -> Result<Option<Segredo>, String> {
    match entrada(servico, conta)?.get_password() {
        Ok(v) => Ok(Some(Segredo(v))),
        Err(keyring::Error::NoEntry) => Ok(None),
        Err(e) => Err(format!("cofre: {e}")),
    }
}

/// Apaga; devolve se havia algo.
pub fn apagar(servico: &str, conta: &str) -> Result<bool, String> {
    match entrada(servico, conta)?.delete_credential() {
        Ok(()) => Ok(true),
        Err(keyring::Error::NoEntry) => Ok(false),
        Err(e) => Err(format!("cofre: {e}")),
    }
}

/// O que pode ir para log: nunca o valor.
pub fn presenca(servico: &str, conta: &str) -> &'static str {
    match ler(servico, conta) {
        Ok(Some(_)) => "login no cofre",
        Ok(None) => "sem login",
        Err(_) => "cofre indisponível",
    }
}
