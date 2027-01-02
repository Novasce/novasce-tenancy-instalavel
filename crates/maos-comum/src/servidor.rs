//! O servidor das mãos: guarda os terminais abertos, responde os pedidos do
//! protocolo e manda os eventos. É o mesmo dentro do app e no ajudante.

use std::collections::HashMap;
use std::io::{Read, Write};
use std::path::Path;
use std::process::Command;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{mpsc, Arc, Mutex};
use std::thread;
use std::time::Duration;

use portable_pty::MasterPty;
use serde::Serialize;
use serde_json::{json, Value};

use crate::protocolo::{Aberto, Alvo, DoApp, Encerramento, Evento, Lugar, Pedido, PedidoDeTerminal, Processo, Recusa, Sinal};
use crate::dentro::Dentro;
use crate::terminal::{tamanho, Credito, Pseudoterminal};
use crate::texto::Decodificador;
use crate::{arquivos, comandos, conta, dentro, notas, registros};

/// Os dois valores que o app guarda no cofre, cada um na sua conta.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Guardado {
    /// A chave de acesso da pessoa.
    Sessao,
    /// O token deste computador no Tenancy.
    Maquina,
}

/// O que muda de um sistema para o outro.
pub trait Sistema: Send + Sync + 'static {
    /// O que segura a árvore da sessão: o Job Object no Windows, nada no Linux.
    type Arvore: Send + Sync + 'static;

    fn lugar(&self) -> Lugar;
    /// Ajusta o pedido ao sistema (achar o programa, pasta longa) ou diz por que não abre.
    fn preparar(&self, p: PedidoDeTerminal) -> Result<PedidoDeTerminal, String>;
    /// Logo depois de o processo nascer.
    fn adotar(&self, pid: i32) -> Result<Self::Arvore, String>;
    fn inicio_de(&self, pid: i32) -> Option<String>;
    fn tabela(&self) -> Vec<Processo>;
    fn sinal(&self, alvo: &Alvo, s: Sinal) -> Result<(), Recusa>;
    fn sinal_ao_grupo(&self, lider: &Alvo, s: Sinal) -> Result<(), Recusa>;
    fn do_app(&self) -> DoApp;
    /// Pede, espera e força a árvore inteira. Só onde a tela não manda sinais.
    fn encerrar(&self, arvore: &Self::Arvore, escrever: &dyn Fn(&[u8])) -> Result<(bool, u32), String>;
    /// A tela foi embora (recarregou): a sessão não pode seguir sem dona.
    fn soltar(&self, raiz: &Alvo, arvore: &Self::Arvore);
    /// `<cli> <args>` com o PATH da pessoa; None quando ela não existe.
    fn comando_da_cli(&self, cli: &str, args: &[String]) -> Option<Command>;
    /// O que o app guarda no cofre do sistema. O erro nunca leva o valor.
    fn cofre_ler(&self, qual: Guardado) -> Result<Option<String>, String>;
    fn cofre_gravar(&self, qual: Guardado, valor: &str) -> Result<(), String>;
    fn cofre_apagar(&self, qual: Guardado) -> Result<(), String>;
    /// O gerenciador de arquivos do sistema com esta pasta, já conferida.
    fn abrir_pasta(&self, pasta: &Path) -> Result<(), String>;
}

/// A árvore vem antes do mestre: no Windows, fechar o ConPTY espera quem ainda
/// escreve nele, e soltar a árvore encerra quem ficou.
struct Terminal<A> {
    arvore: A,
    mestre: Mutex<Box<dyn MasterPty + Send>>,
    escritor: mpsc::Sender<Vec<u8>>,
    credito: Arc<Credito>,
    raiz: Alvo,
}

/// O número dos terminais não recomeça quando a tela recarrega e o servidor é outro.
static PROXIMO: AtomicU64 = AtomicU64::new(1);

type Terminais<A> = Arc<Mutex<HashMap<String, Arc<Terminal<A>>>>>;
type Emitir = Arc<dyn Fn(Evento) + Send + Sync>;

pub struct Servidor<S: Sistema> {
    sistema: Arc<S>,
    terminais: Terminais<S::Arvore>,
    emitir: Emitir,
}

fn ok<T: Serialize>(v: T) -> Result<Value, String> {
    serde_json::to_value(v).map_err(|e| e.to_string())
}

impl<S: Sistema> Servidor<S> {
    pub fn novo(sistema: S, emitir: impl Fn(Evento) + Send + Sync + 'static) -> Self {
        Self { sistema: Arc::new(sistema), terminais: Terminais::default(), emitir: Arc::new(emitir) }
    }

    pub fn abertos(&self) -> usize {
        self.terminais.lock().unwrap().len()
    }

    fn terminal(&self, id: &str) -> Result<Arc<Terminal<S::Arvore>>, String> {
        self.terminais.lock().unwrap().get(id).cloned().ok_or_else(|| "o terminal já fechou".to_string())
    }

    /// Um pedido em JSON (sem o `n`), como chega da tela.
    pub fn pedir(&self, pedido: Value) -> Result<Value, String> {
        self.tratar(serde_json::from_value(pedido).map_err(|e| format!("pedido desconhecido: {e}"))?)
    }

    pub fn tratar(&self, pedido: Pedido) -> Result<Value, String> {
        match pedido {
            Pedido::Lugar => ok(self.sistema.lugar()),
            Pedido::Abrir(p) => {
                self.nascer_o_brain(&p.pasta)?;
                ok(self.abrir(p)?)
            }
            Pedido::Escrever { id, dados } => {
                self.terminal(&id)?.escritor.send(dados.into_bytes()).map_err(|_| "o terminal já fechou".to_string())?;
                ok(())
            }
            Pedido::Redimensionar { id, colunas, linhas } => {
                let t = self.terminal(&id)?;
                let r = t.mestre.lock().unwrap().resize(tamanho(colunas, linhas)).map_err(|e| e.to_string());
                r.and_then(ok)
            }
            Pedido::Recebi { id, bytes } => {
                if let Ok(t) = self.terminal(&id) {
                    t.credito.devolver(bytes);
                }
                ok(())
            }
            Pedido::Tabela => ok(self.sistema.tabela()),
            Pedido::Sinal { alvos, sinal } => ok(alvos.iter().map(|a| self.sinal(a, sinal).err()).collect::<Vec<_>>()),
            Pedido::SinalAoGrupo { lider, sinal } => ok(self.sinal_ao_grupo(&lider, sinal).err()),
            Pedido::DoApp => ok(self.sistema.do_app()),
            Pedido::Encerrar { ids } => ok(self.encerrar(ids)?),
            Pedido::Git { pasta, args } => ok(comandos::git(&arquivos::do_sistema(&pasta), &args)),
            Pedido::Cli { cli, args } => {
                if !comandos::nome_de_cli(&cli) {
                    return Err(format!("nome de CLI que não vale: {cli}"));
                }
                match self.sistema.comando_da_cli(&cli, &args) {
                    None => ok(json!({ "codigo": 127, "saida": "" })),
                    Some(mut c) => ok(comandos::cli(&mut c, comandos::PRAZO_DA_CLI)),
                }
            }
            Pedido::Repos { pasta } => ok(arquivos::repos(&pasta)?),
            Pedido::Listar { caminho } => ok(arquivos::listar(&caminho)?),
            Pedido::Existe { caminho } => ok(arquivos::existe(&caminho)?),
            Pedido::CaminhoReal { caminho } => ok(arquivos::caminho_real(&caminho)?),
            Pedido::LerDentro { raiz, caminho } => ok(dentro::ler(&raiz, &caminho)?),
            Pedido::TrocarDentro { raiz, caminho, antes, depois } => {
                if antes.is_none() {
                    self.nascer_o_brain(&raiz)?;
                }
                ok(dentro::trocar(&raiz, &caminho, antes.as_deref(), &depois)?)
            }
            Pedido::ApagarDentro { raiz, caminho } => ok(dentro::apagar(&raiz, &caminho)?),
            Pedido::MoverDentro { raiz, origem, destino } => ok(dentro::mover(&raiz, &origem, &destino)?),
            Pedido::NotasListar { raiz, pular } => ok(notas::listar(&raiz, &pular)?),
            Pedido::NotasBuscar { raiz, pular, termo, limite } => ok(notas::buscar(&raiz, &pular, &termo, limite)?),
            Pedido::NotasLer { raiz, caminhos } => ok(notas::ler(&raiz, &caminhos)?),
            Pedido::AbrirPasta { raiz, caminho } => ok(match dentro::pasta(&raiz, &caminho)? {
                Dentro::Ok(p) => Dentro::Ok(self.sistema.abrir_pasta(&p)?),
                Dentro::Fora => Dentro::Fora,
            }),
            Pedido::PrepararConta { pasta } => ok(conta::preparar(&arquivos::do_sistema(&self.sistema.lugar().home), &pasta)?),
            Pedido::RegistrosListar { contas, desde } => ok(registros::listar(&self.sistema.lugar().home, &contas, desde)),
            Pedido::RegistrosLer { contas, arquivos } => ok(registros::ler(&self.sistema.lugar().home, &contas, arquivos)?),
            Pedido::UsoDasContas { contas } => ok(registros::uso(&self.sistema.lugar().home, &contas)),
            Pedido::CofreLer => ok(self.sistema.cofre_ler(Guardado::Sessao)?),
            Pedido::CofreGravar { valor } => ok(self.sistema.cofre_gravar(Guardado::Sessao, &valor.0)?),
            Pedido::CofreApagar => ok(self.sistema.cofre_apagar(Guardado::Sessao)?),
            Pedido::CofreDaMaquinaLer => ok(self.sistema.cofre_ler(Guardado::Maquina)?),
            Pedido::CofreDaMaquinaGravar { valor } => ok(self.sistema.cofre_gravar(Guardado::Maquina, &valor.0)?),
            Pedido::CofreDaMaquinaApagar => ok(self.sistema.cofre_apagar(Guardado::Maquina)?),
        }
    }

    /// Conta nova: a pasta das notas nasce com a primeira nota ou a primeira sessão nela.
    /// Só ela: a de um espaço que não está lá pode ser um disco fora do ar.
    fn nascer_o_brain(&self, pasta: &str) -> Result<(), String> {
        if pasta == self.sistema.lugar().brain { dentro::nascer(pasta) } else { Ok(()) }
    }

    // A tela já tira o app dos alvos (CP-PRC-04); aqui é a segunda tranca.
    fn sinal(&self, alvo: &Alvo, s: Sinal) -> Result<(), Recusa> {
        if alvo.pid == self.sistema.do_app().pid { Err(Recusa::Proibido) } else { self.sistema.sinal(alvo, s) }
    }

    fn sinal_ao_grupo(&self, lider: &Alvo, s: Sinal) -> Result<(), Recusa> {
        let app = self.sistema.do_app();
        if lider.pid == app.pgid || lider.pid == app.pid { Err(Recusa::Proibido) } else { self.sistema.sinal_ao_grupo(lider, s) }
    }

    fn abrir(&self, p: PedidoDeTerminal) -> Result<Aberto, String> {
        let p = self.sistema.preparar(p)?;
        let mut pty = Pseudoterminal::abrir(&p)?;
        let pid = pty.pid().ok_or("o programa saiu ao abrir")? as i32;
        let inicio = self.sistema.inicio_de(pid).unwrap_or_default();
        let arvore = match self.sistema.adotar(pid) {
            Ok(a) => a,
            Err(e) => {
                let (_, _, mut filho) = pty.partes();
                let _ = filho.kill();
                let _ = filho.wait();
                return Err(e);
            }
        };
        let leitor = pty.leitor();
        let codigo_se_saiu = pty.ja_saiu();
        let (mestre, mut escritor, mut filho) = pty.partes();
        let mut leitor = match leitor {
            Ok(l) => l,
            Err(e) => {
                let _ = filho.kill();
                return Err(e);
            }
        };

        let id = format!("t{}", PROXIMO.fetch_add(1, Ordering::Relaxed));
        let credito = Arc::new(Credito::default());
        let (escrever, para_escrever) = mpsc::channel::<Vec<u8>>();
        let raiz = Alvo { pid, inicio: inicio.clone() };
        let t = Arc::new(Terminal { mestre: Mutex::new(mestre), escritor: escrever, credito: credito.clone(), raiz, arvore });
        self.terminais.lock().unwrap().insert(id.clone(), t);

        // Escrita numa thread própria: um programa que não lê não prende quem pediu.
        thread::spawn(move || {
            while let Ok(dados) = para_escrever.recv() {
                if escritor.write_all(&dados).and_then(|_| escritor.flush()).is_err() {
                    break;
                }
            }
        });

        let (acabou, leitura_acabou) = mpsc::channel::<()>();
        {
            let (id, emitir, credito) = (id.clone(), self.emitir.clone(), credito.clone());
            thread::spawn(move || {
                let mut decodificador = Decodificador::default();
                let mut buf = vec![0u8; 32 * 1024];
                let mandar = |texto: String| {
                    if !texto.is_empty() {
                        let bytes = texto.len();
                        credito.gastar(bytes);
                        emitir(Evento::Dados { id: id.clone(), texto, bytes });
                    }
                };
                while credito.esperar() {
                    match leitor.read(&mut buf) {
                        Ok(0) => break,
                        Ok(n) if credito.esperar() => mandar(decodificador.ler(&buf[..n])),
                        Ok(_) => break,
                        Err(e) if e.kind() == std::io::ErrorKind::Interrupted => {}
                        Err(_) => break,
                    }
                }
                if credito.esperar() {
                    mandar(decodificador.terminar());
                }
                let _ = acabou.send(());
                // Fechado, o resto é lido e jogado fora: ninguém fica preso escrevendo.
                while matches!(leitor.read(&mut buf), Ok(n) if n > 0) {}
            });
        }

        {
            let (id, emitir, terminais) = (id.clone(), self.emitir.clone(), self.terminais.clone());
            thread::spawn(move || {
                let codigo = codigo_se_saiu.or_else(|| filho.wait().ok().map(|s| s.exit_code())).unwrap_or(1);
                // O fim da saída sai antes do aviso. Quem ficou ao fundo com o terminal aberto (e o
                // ConPTY, que só acaba quando se fecha) não segura o aviso.
                // Leitura parada só porque a tela ainda não desenhou não é fim: essa se espera.
                while let Err(mpsc::RecvTimeoutError::Timeout) = leitura_acabou.recv_timeout(Duration::from_millis(500)) {
                    if !credito.cheio() {
                        break;
                    }
                }
                credito.fechar();
                // Fechar o terminal pode demorar: nunca com a lista de todos presa.
                let fechado = terminais.lock().unwrap().remove(&id);
                drop(fechado);
                emitir(Evento::Saiu { id, codigo });
            });
        }
        Ok(Aberto { id, pid, inicio })
    }

    fn encerrar(&self, ids: Vec<String>) -> Result<Vec<Encerramento>, String> {
        let espera: Vec<_> = ids
            .into_iter()
            .filter_map(|id| self.terminal(&id).ok().map(|t| (id, t)))
            .map(|(id, t)| {
                let sistema = self.sistema.clone();
                thread::spawn(move || {
                    let escrever = |d: &[u8]| {
                        let _ = t.escritor.send(d.to_vec());
                    };
                    sistema.encerrar(&t.arvore, &escrever).map(|(forcou, sobraram)| Encerramento { id, forcou, sobraram })
                })
            })
            .collect();
        espera.into_iter().map(|h| h.join().unwrap_or_else(|_| Err("o encerrar falhou".into()))).collect()
    }

    /// A tela recarregou ou foi embora: as sessões dela não seguem sem dona.
    pub fn soltar_tudo(&self) {
        let todos: Vec<_> = self.terminais.lock().unwrap().values().cloned().collect();
        for t in todos {
            t.credito.fechar();
            self.sistema.soltar(&t.raiz, &t.arvore);
        }
    }
}

/// Para as mãos: o caminho de uma pasta como a tela o usa.
pub fn texto_do_caminho(p: &Path) -> String {
    arquivos::para_a_tela(p)
}
