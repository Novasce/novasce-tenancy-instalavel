//! O ajudante do host e quem fala com ele. O app em Flatpak não abre terminal de
//! controle no sistema (portão G2): ele chama o ajudante pelo `flatpak-spawn
//! --host` e os dois conversam pela entrada e pela saída, um JSON por linha.
//! Quando a entrada acaba (o app fechou ou caiu), o ajudante sai e os terminais
//! dele fecham junto.

use std::collections::HashMap;
use std::io::{self, BufRead, BufReader, BufWriter, Write};
use std::process::{Child, Command, Stdio};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{mpsc, Arc, Mutex};
use std::thread;
use std::time::Duration;

use serde_json::{json, Value};

use crate::protocolo::{Evento, PROTOCOLO};
use crate::servidor::{Servidor, Sistema};

type Saida = Arc<Mutex<BufWriter<Box<dyn Write + Send>>>>;

fn mandar(saida: &Saida, v: &Value) -> io::Result<()> {
    let mut s = saida.lock().unwrap();
    serde_json::to_writer(&mut *s, v)?;
    s.write_all(b"\n")?;
    s.flush()
}

/// O laço do ajudante. Devolve quando a entrada acaba.
pub fn servir<S: Sistema>(sistema: S, entrada: impl BufRead, saida: impl Write + Send + 'static) {
    let saida: Saida = Arc::new(Mutex::new(BufWriter::new(Box::new(saida))));
    let eventos = saida.clone();
    let servidor = Arc::new(Servidor::novo(sistema, move |e| {
        if let Ok(v) = serde_json::to_value(&e) {
            let _ = mandar(&eventos, &v);
        }
    }));
    for linha in entrada.lines() {
        let Ok(linha) = linha else { break };
        let Ok(mut pedido) = serde_json::from_str::<Value>(&linha) else { continue };
        let n = pedido.as_object_mut().and_then(|o| o.remove("n")).unwrap_or(Value::Null);
        let (servidor, saida) = (servidor.clone(), saida.clone());
        let responder = move || {
            let r = match servidor.pedir(pedido) {
                Ok(v) => json!({ "n": n, "ok": v }),
                Err(e) => json!({ "n": n, "erro": e }),
            };
            let _ = mandar(&saida, &r);
        };
        // Cada pedido numa thread: um push demorado não segura a tecla. A ordem das
        // teclas é de quem pede, que só manda a próxima depois da resposta.
        thread::spawn(responder);
    }
    servidor.soltar_tudo();
}

type Esperando = Arc<Mutex<Option<HashMap<u64, mpsc::Sender<Result<Value, String>>>>>>;

/// O lado do app: sobe o ajudante e fala com ele.
pub struct Cliente {
    entrada: Mutex<Option<Box<dyn Write + Send>>>,
    esperando: Esperando,
    proximo: AtomicU64,
    filho: Mutex<Child>,
}

const CAIU: &str = "o ajudante do sistema parou";

impl Cliente {
    /// Sobe o comando e confere o protocolo antes de aceitar.
    pub fn abrir(cmd: &mut Command, emitir: impl Fn(Evento) + Send + 'static) -> Result<Self, String> {
        let mut filho = cmd.stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::inherit()).spawn().map_err(|e| format!("o ajudante não subiu: {e}"))?;
        let entrada = filho.stdin.take().ok_or("o ajudante subiu sem entrada")?;
        let saida = filho.stdout.take().ok_or("o ajudante subiu sem saída")?;
        let esperando: Esperando = Arc::new(Mutex::new(Some(HashMap::new())));
        let dos_outros = esperando.clone();
        thread::spawn(move || {
            for linha in BufReader::new(saida).lines() {
                let Ok(linha) = linha else { break };
                let Ok(mut v) = serde_json::from_str::<Value>(&linha) else { continue };
                if v.get("evento").is_some() {
                    if let Some(e) = evento_de(&mut v) {
                        emitir(e);
                    }
                    continue;
                }
                let Some(n) = v.get("n").and_then(Value::as_u64) else { continue };
                let quem = dos_outros.lock().unwrap().as_mut().and_then(|m| m.remove(&n));
                if let Some(q) = quem {
                    let r = match v.get("erro").and_then(Value::as_str) {
                        Some(e) => Err(e.to_string()),
                        None => Ok(v.get_mut("ok").map(Value::take).unwrap_or(Value::Null)),
                    };
                    let _ = q.send(r);
                }
            }
            // Quem esperava resposta recebe o erro; quem pedir depois também.
            dos_outros.lock().unwrap().take();
            emitir(Evento::MaoCaiu { motivo: CAIU.into() });
        });
        let c = Self { entrada: Mutex::new(Some(Box::new(entrada))), esperando, proximo: AtomicU64::new(1), filho: Mutex::new(filho) };
        let lugar = c.pedir_ate(json!({ "op": "lugar" }), Some(Duration::from_secs(10)))?;
        match lugar.get("protocolo").and_then(Value::as_u64) {
            Some(p) if p == u64::from(PROTOCOLO) => Ok(c),
            outro => Err(format!("o ajudante fala outro protocolo: {outro:?}, e o app fala {PROTOCOLO}")),
        }
    }

    pub fn pedir(&self, pedido: Value) -> Result<Value, String> {
        self.pedir_ate(pedido, None)
    }

    fn pedir_ate(&self, mut pedido: Value, prazo: Option<Duration>) -> Result<Value, String> {
        let n = self.proximo.fetch_add(1, Ordering::Relaxed);
        pedido.as_object_mut().ok_or("pedido sem forma")?.insert("n".into(), json!(n));
        let (manda, recebe) = mpsc::channel();
        self.esperando.lock().unwrap().as_mut().ok_or(CAIU)?.insert(n, manda);
        let mut linha = serde_json::to_vec(&pedido).map_err(|e| e.to_string())?;
        linha.push(b'\n');
        {
            let mut e = self.entrada.lock().unwrap();
            let e = e.as_mut().ok_or(CAIU)?;
            e.write_all(&linha).and_then(|_| e.flush()).map_err(|_| CAIU.to_string())?;
        }
        match prazo {
            None => recebe.recv().map_err(|_| CAIU.to_string())?,
            Some(p) => recebe.recv_timeout(p).map_err(|e| match e {
                mpsc::RecvTimeoutError::Timeout => "o ajudante não respondeu".to_string(),
                mpsc::RecvTimeoutError::Disconnected => CAIU.to_string(),
            })?,
        }
    }

    pub fn pid(&self) -> u32 {
        self.filho.lock().unwrap().id()
    }
}

impl Drop for Cliente {
    fn drop(&mut self) {
        // Sem entrada, o ajudante fecha os terminais e sai sozinho.
        self.entrada.lock().unwrap().take();
        let mut filho = self.filho.lock().unwrap();
        for _ in 0..50 {
            if matches!(filho.try_wait(), Ok(Some(_))) {
                return;
            }
            thread::sleep(Duration::from_millis(20));
        }
        let _ = filho.kill();
        let _ = filho.wait();
    }
}

fn evento_de(v: &mut Value) -> Option<Evento> {
    let texto = |v: &Value, c: &str| v.get(c).and_then(Value::as_str).map(str::to_string);
    match v.get("evento")?.as_str()? {
        "dados" => Some(Evento::Dados { id: texto(v, "id")?, bytes: v.get("bytes")?.as_u64()? as usize, texto: texto(v, "texto")? }),
        "saiu" => Some(Evento::Saiu { id: texto(v, "id")?, codigo: v.get("codigo")?.as_u64()? as u32 }),
        "mao-caiu" => Some(Evento::MaoCaiu { motivo: texto(v, "motivo")? }),
        _ => None,
    }
}
