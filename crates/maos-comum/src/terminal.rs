//! Pseudoterminal com `portable-pty` (pty no Linux, ConPTY no Windows): a sessão
//! nasce com terminal de controle, o que dá controle de tarefas (Ctrl+Z, `fg`) e
//! o tamanho que acompanha a tela.

use std::collections::BTreeMap;
use std::io::{Read, Write};
use std::sync::{Condvar, Mutex};

use portable_pty::{native_pty_system, Child, CommandBuilder, MasterPty, PtySize};

use crate::arquivos::do_sistema;
pub use crate::protocolo::PedidoDeTerminal as Pedido;

pub struct Pseudoterminal {
    mestre: Box<dyn MasterPty + Send>,
    escritor: Box<dyn Write + Send>,
    filho: Box<dyn Child + Send + Sync>,
}

/// O ambiente do host menos o que o pedido tira, mais o que ele põe.
pub fn ambiente_final(
    host: impl IntoIterator<Item = (String, String)>,
    tirar: &[String],
    por: &BTreeMap<String, String>,
) -> BTreeMap<String, String> {
    let sai = |nome: &str| {
        tirar.iter().any(|t| match t.strip_suffix('*') {
            Some(prefixo) => nome.starts_with(prefixo),
            None => nome == t,
        })
    };
    let mut fim: BTreeMap<String, String> = host.into_iter().filter(|(k, _)| !sai(k)).collect();
    for (k, v) in por {
        fim.insert(k.clone(), v.clone());
    }
    fim
}

/// O ambiente deste processo; variável que não é texto fica de fora.
fn ambiente_do_host() -> impl Iterator<Item = (String, String)> {
    std::env::vars_os().filter_map(|(k, v)| Some((k.into_string().ok()?, v.into_string().ok()?)))
}

pub fn tamanho(colunas: u16, linhas: u16) -> PtySize {
    // Zero linha ou coluna deixa a CLI sem tela: a janela escondida mede zero.
    PtySize { rows: linhas.max(2), cols: colunas.max(2), pixel_width: 0, pixel_height: 0 }
}

impl Pseudoterminal {
    pub fn abrir(p: &Pedido) -> Result<Self, String> {
        let pasta = do_sistema(&p.pasta);
        if !pasta.is_dir() {
            // Sem isto, a sessão abriria calada na pasta da pessoa.
            return Err(format!("a pasta não existe: {}", p.pasta));
        }
        let par = native_pty_system().openpty(tamanho(p.colunas, p.linhas)).map_err(|e| format!("o pseudoterminal não abriu: {e}"))?;
        let mut cmd = CommandBuilder::new(&p.programa);
        cmd.args(&p.args);
        cmd.cwd(&pasta);
        cmd.env_clear();
        for (k, v) in ambiente_final(ambiente_do_host(), &p.tirar, &p.ambiente) {
            cmd.env(k, v);
        }
        let filho = par.slave.spawn_command(cmd).map_err(|e| format!("o programa não subiu: {e}"))?;
        drop(par.slave);
        let escritor = par.master.take_writer().map_err(|e| format!("sem escrita no terminal: {e}"))?;
        Ok(Self { mestre: par.master, escritor, filho })
    }

    pub fn pid(&self) -> Option<u32> {
        self.filho.process_id()
    }

    pub fn escrever(&mut self, dados: &[u8]) -> Result<(), String> {
        self.escritor.write_all(dados).and_then(|_| self.escritor.flush()).map_err(|e| e.to_string())
    }

    pub fn redimensionar(&self, colunas: u16, linhas: u16) -> Result<(), String> {
        self.mestre.resize(tamanho(colunas, linhas)).map_err(|e| e.to_string())
    }

    /// O fluxo de saída. Cada chamada dá um leitor novo sobre o mesmo terminal.
    pub fn leitor(&self) -> Result<Box<dyn Read + Send>, String> {
        self.mestre.try_clone_reader().map_err(|e| e.to_string())
    }

    /// Espera a saída e devolve o código.
    pub fn esperar(&mut self) -> Result<u32, String> {
        self.filho.wait().map(|s| s.exit_code()).map_err(|e| e.to_string())
    }

    pub fn ja_saiu(&mut self) -> Option<u32> {
        self.filho.try_wait().ok().flatten().map(|s| s.exit_code())
    }

    /// As três peças, para o servidor pôr cada uma na sua thread.
    pub fn partes(self) -> (Box<dyn MasterPty + Send>, Box<dyn Write + Send>, Box<dyn Child + Send + Sync>) {
        (self.mestre, self.escritor, self.filho)
    }
}

/// Quanto pode sair do terminal sem a tela ter desenhado. Um programa que
/// despeja texto espera a tela, em vez de encher a memória.
pub const LIMITE_SEM_DESENHAR: usize = 1024 * 1024;

#[derive(Default)]
struct Conta {
    pendente: usize,
    fechada: bool,
}

/// A conta do que saiu e a tela ainda não desenhou.
#[derive(Default)]
pub struct Credito {
    conta: Mutex<Conta>,
    mudou: Condvar,
}

impl Credito {
    /// Espera caber. Devolve false quando o terminal fechou.
    pub fn esperar(&self) -> bool {
        let mut c = self.conta.lock().unwrap();
        while c.pendente >= LIMITE_SEM_DESENHAR && !c.fechada {
            c = self.mudou.wait(c).unwrap();
        }
        !c.fechada
    }

    /// A leitura está parada esperando a tela.
    pub fn cheio(&self) -> bool {
        let c = self.conta.lock().unwrap();
        c.pendente >= LIMITE_SEM_DESENHAR && !c.fechada
    }

    pub fn gastar(&self, bytes: usize) {
        self.conta.lock().unwrap().pendente += bytes;
    }

    pub fn devolver(&self, bytes: usize) {
        let mut c = self.conta.lock().unwrap();
        c.pendente = c.pendente.saturating_sub(bytes);
        self.mudou.notify_all();
    }

    pub fn fechar(&self) {
        self.conta.lock().unwrap().fechada = true;
        self.mudou.notify_all();
    }
}
