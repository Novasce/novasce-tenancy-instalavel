//! O terminal da sessão pelo ConPTY (o `portable-pty` usa o pseudoconsole do Windows 10 1809 em diante): modo cru,
//! tamanho que acompanha a tela e as cores em sequências VT. A saída é lida o tempo todo numa thread: o ConPTY para de
//! aceitar entrada quando ninguém lê o que ele escreve.

use std::io::{Read, Write};
use std::path::Path;
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, Instant};

use portable_pty::{native_pty_system, Child, CommandBuilder, MasterPty, PtySize};

pub struct Terminal {
    mestre: Box<dyn MasterPty + Send>,
    escritor: Arc<Mutex<Box<dyn Write + Send>>>,
    filho: Box<dyn Child + Send + Sync>,
    saida: Arc<Mutex<Vec<u8>>>,
}

fn tamanho(colunas: u16, linhas: u16) -> PtySize {
    PtySize { rows: linhas, cols: colunas, pixel_width: 0, pixel_height: 0 }
}

impl Terminal {
    /// Abre `programa` num pseudoconsole de `colunas` × `linhas`, com a marca da sessão no ambiente.
    pub fn abrir(programa: &str, args: &[&str], pasta: Option<&Path>, marca: &str, colunas: u16, linhas: u16) -> Result<Self, String> {
        let par = native_pty_system().openpty(tamanho(colunas, linhas)).map_err(|e| format!("openpty: {e}"))?;
        let mut cmd = CommandBuilder::new(programa);
        cmd.args(args);
        if let Some(p) = pasta {
            cmd.cwd(p);
        }
        cmd.env(crate::processos::MARCA, marca);
        let filho = par.slave.spawn_command(cmd).map_err(|e| format!("spawn: {e}"))?;
        drop(par.slave);
        let mut leitor = par.master.try_clone_reader().map_err(|e| format!("leitor: {e}"))?;
        let escritor = Arc::new(Mutex::new(par.master.take_writer().map_err(|e| format!("escritor: {e}"))?));
        let saida = Arc::new(Mutex::new(Vec::new()));
        let destino = Arc::clone(&saida);
        let resposta = Arc::clone(&escritor);
        thread::spawn(move || {
            let mut buf = [0u8; 8192];
            while let Ok(n) = leitor.read(&mut buf) {
                if n == 0 {
                    break;
                }
                // O ConPTY pergunta onde está o cursor (ESC [ 6 n) ao abrir e espera a resposta antes de seguir: quem
                // faz o papel de terminal responde, como o terminal de verdade faria.
                if buf[..n].windows(4).any(|w| w == b"\x1b[6n") {
                    if let Ok(mut e) = resposta.lock() {
                        let _ = e.write_all(b"\x1b[1;1R");
                        let _ = e.flush();
                    }
                }
                destino.lock().unwrap().extend_from_slice(&buf[..n]);
            }
        });
        Ok(Terminal { mestre: par.master, escritor, filho, saida })
    }

    pub fn escrever(&mut self, dados: &[u8]) -> std::io::Result<()> {
        let mut e = self.escritor.lock().unwrap();
        e.write_all(dados)?;
        e.flush()
    }

    /// O começo da saída crua, com os bytes de controle à vista: para a mensagem de falha.
    pub fn amostra(&self, quantos: usize) -> String {
        self.saida().chars().take(quantos).flat_map(|c| c.escape_debug()).collect()
    }

    pub fn redimensionar(&self, colunas: u16, linhas: u16) -> Result<(), String> {
        self.mestre.resize(tamanho(colunas, linhas)).map_err(|e| format!("resize: {e}"))
    }

    /// Tudo o que o programa escreveu até agora, como texto.
    pub fn saida(&self) -> String {
        String::from_utf8_lossy(&self.saida.lock().unwrap()).into_owned()
    }

    pub fn bytes(&self) -> usize {
        self.saida.lock().unwrap().len()
    }

    /// Espera o texto aparecer na saída (o ConPTY pode quebrar a linha: compara sem as sequências VT e sem quebras).
    pub fn esperar(&self, texto: &str, prazo: Duration) -> bool {
        let ate = Instant::now() + prazo;
        while Instant::now() < ate {
            if limpo(&self.saida()).contains(texto) {
                return true;
            }
            thread::sleep(Duration::from_millis(100));
        }
        false
    }

    pub fn pid(&self) -> Option<u32> {
        self.filho.process_id()
    }

    /// O programa já saiu? Devolve o código, se saiu.
    pub fn saiu(&mut self) -> Option<u32> {
        self.filho.try_wait().ok().flatten().map(|s| s.exit_code())
    }

    pub fn encerrar(&mut self) {
        let _ = self.filho.kill();
        let _ = self.filho.wait();
    }
}

/// O texto sem as sequências VT (`ESC [ ... letra`, `ESC ] ... BEL`) e sem `\r` e `\n`.
pub fn limpo(s: &str) -> String {
    let mut saida = String::with_capacity(s.len());
    let mut it = s.chars().peekable();
    while let Some(c) = it.next() {
        match c {
            '\u{1b}' => match it.peek() {
                Some('[') => {
                    it.next();
                    while let Some(d) = it.next() {
                        if ('@'..='~').contains(&d) {
                            break;
                        }
                    }
                }
                Some(']') => {
                    it.next();
                    while let Some(d) = it.next() {
                        if d == '\u{7}' {
                            break;
                        }
                        if d == '\u{1b}' {
                            it.next();
                            break;
                        }
                    }
                }
                _ => {
                    it.next();
                }
            },
            '\r' | '\n' => {}
            _ => saida.push(c),
        }
    }
    saida
}

#[cfg(test)]
mod testes {
    #[test]
    fn limpo_tira_as_sequencias_e_as_quebras() {
        assert_eq!(super::limpo("\u{1b}[31mver\r\nmelho\u{1b}[0m\u{1b}]0;titulo\u{7}!"), "vermelho!");
    }
}
