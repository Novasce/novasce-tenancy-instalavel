//! O Windows do servidor das mãos. A sessão nasce no ConPTY e entra num Job Object; encerrar pede com o Ctrl+C escrito
//! no terminal dela (o app não tem console, então o Ctrl+Break não chega), espera 3 s e encerra o job. O job cai com o
//! app (`KILL_ON_JOB_CLOSE`): aqui não sobra órfão de uma abertura anterior.

use std::env;
use std::ffi::OsStr;
use std::os::windows::ffi::{OsStrExt, OsStringExt};
use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::Command;

use maos_comum::comandos;
use maos_comum::arquivos::{self, do_sistema, para_a_tela};
use maos_comum::protocolo::{Alvo, DoApp, Lugar, PedidoDeTerminal, Processo, Recusa, Sinal, PROTOCOLO};
use maos_comum::servidor::{Guardado, Sistema};
use windows_sys::Win32::Storage::FileSystem::GetShortPathNameW;

use crate::cofre;
use crate::processos::{nasceu, Arvore, PRAZO_PADRAO};

/// O Windows não abre programa com a pasta de trabalho acima disto (o `MAX_PATH` menos a barra e o fim do texto).
pub const LIMITE_DA_PASTA: usize = 258;

/// A maior linha de comando do Windows, em caracteres.
const LIMITE_DA_LINHA: usize = 32_767;

pub struct Windows {
    home: PathBuf,
}

impl Default for Windows {
    fn default() -> Self {
        Self { home: env::var_os("USERPROFILE").map(PathBuf::from).unwrap_or_else(|| PathBuf::from(r"C:\")) }
    }
}

fn conta_de(qual: Guardado) -> &'static str {
    match qual {
        Guardado::Sessao => cofre::SESSAO,
        Guardado::Maquina => cofre::MAQUINA,
    }
}

/// O nome curto (8.3) da pasta, quando o disco tem.
fn nome_curto(p: &Path) -> Option<PathBuf> {
    let longo: Vec<u16> = OsStr::new(&format!(r"\\?\{}", p.display())).encode_wide().chain([0]).collect();
    let precisa = unsafe { GetShortPathNameW(longo.as_ptr(), std::ptr::null_mut(), 0) };
    if precisa == 0 {
        return None;
    }
    let mut buf = vec![0u16; precisa as usize];
    let n = unsafe { GetShortPathNameW(longo.as_ptr(), buf.as_mut_ptr(), precisa) } as usize;
    if n == 0 || n >= buf.len() {
        return None;
    }
    let texto = std::ffi::OsString::from_wide(&buf[..n]).to_string_lossy().into_owned();
    Some(PathBuf::from(texto.strip_prefix(r"\\?\").unwrap_or(&texto)))
}

fn largura(p: &Path) -> usize {
    p.as_os_str().encode_wide().count()
}

/// A pasta de trabalho que um programa aceita: acima do limite, o nome curto; sem ele, diz por que não abre.
pub fn pasta_que_abre(pasta: &str) -> Result<String, String> {
    let p = do_sistema(pasta);
    if largura(&p) <= LIMITE_DA_PASTA {
        return Ok(pasta.to_string());
    }
    match nome_curto(&p).filter(|c| largura(c) <= LIMITE_DA_PASTA) {
        Some(c) => Ok(para_a_tela(&c)),
        None => Err(format!("o caminho da pasta tem {} caracteres e o Windows só abre programa até {LIMITE_DA_PASTA}. Mude a pasta para um caminho mais curto", largura(&p))),
    }
}

/// O programa no PATH, com as extensões do Windows. O `.exe` ganha do `.cmd`.
pub fn achar(programa: &str, caminhos: &OsStr) -> Option<PathBuf> {
    let direto = do_sistema(programa);
    if direto.is_absolute() {
        return direto.is_file().then_some(direto);
    }
    let nomes: Vec<String> = if direto.extension().is_some() {
        vec![programa.to_string()]
    } else {
        ["exe", "cmd", "bat"].iter().map(|e| format!("{programa}.{e}")).collect()
    };
    env::split_paths(caminhos).filter(|d| d.is_absolute()).flat_map(|d| nomes.iter().map(move |n| d.join(n)).collect::<Vec<_>>()).find(|p| p.is_file())
}

fn e_lote(p: &Path) -> bool {
    p.extension().is_some_and(|e| e.eq_ignore_ascii_case("cmd") || e.eq_ignore_ascii_case("bat"))
}

/// O `cmd` lê a linha de um `.cmd` de novo: aspas, `%`, `&` e quebra de linha mudariam o comando.
pub fn passa_pelo_cmd(arg: &str) -> bool {
    !arg.chars().any(|c| "\"%&|<>^!\r\n".contains(c))
}

/// `chave="valor"` simples vira `chave=valor`: o Codex lê os dois igual, e as aspas não passam pelo `cmd`.
pub fn sem_aspas_na_opcao(arg: &str) -> String {
    let simples = |s: &str| !s.is_empty() && s.chars().all(|c| c.is_ascii_alphanumeric() || "._-".contains(c));
    match arg.split_once('=') {
        Some((chave, valor)) if simples(chave) => match valor.strip_prefix('"').and_then(|v| v.strip_suffix('"')) {
            Some(v) if simples(v) => format!("{chave}={v}"),
            _ => arg.to_string(),
        },
        _ => arg.to_string(),
    }
}

impl Windows {
    /// O PATH da pessoa, com a pasta onde o instalador da IA põe a CLI: ela só entra no PATH de quem abre a sessão do
    /// Windows de novo. Devolve o nome da variável como ela está (`Path`), para não criar uma segunda.
    fn path(&self) -> (String, String) {
        let (nome, valor) = env::vars_os()
            .find(|(k, _)| k.eq_ignore_ascii_case("path"))
            .map(|(k, v)| (k.to_string_lossy().into_owned(), v))
            .unwrap_or_else(|| ("Path".into(), Default::default()));
        let mut pastas: Vec<PathBuf> = env::split_paths(&valor).collect();
        let da_ia = self.home.join(".local").join("bin");
        if !pastas.contains(&da_ia) {
            pastas.push(da_ia);
        }
        let junto = env::join_paths(pastas).map(|p| p.to_string_lossy().into_owned()).unwrap_or_else(|_| valor.to_string_lossy().into_owned());
        (nome, junto)
    }
}

impl Sistema for Windows {
    type Arvore = Arvore;

    fn lugar(&self) -> Lugar {
        let home = para_a_tela(&self.home);
        Lugar {
            protocolo: PROTOCOLO,
            sistema: "windows",
            shell: "powershell.exe".into(),
            brain: format!("{home}/Brain"),
            espacos: arquivos::subpastas(&format!("{home}/Espaços")).unwrap_or_default(),
            home,
        }
    }

    fn preparar(&self, mut p: PedidoDeTerminal) -> Result<PedidoDeTerminal, String> {
        if !do_sistema(&p.pasta).is_dir() {
            return Err(format!("a pasta não existe: {}", p.pasta));
        }
        p.pasta = pasta_que_abre(&p.pasta)?;
        let (nome, caminhos) = self.path();
        let programa = achar(&p.programa, OsStr::new(&caminhos)).ok_or_else(|| format!("o programa não está no computador: {}", p.programa))?;
        if e_lote(&programa) {
            p.args = p.args.iter().map(|a| sem_aspas_na_opcao(a)).collect();
        }
        if e_lote(&programa) && !p.args.iter().all(|a| passa_pelo_cmd(a)) {
            return Err(format!("o {} deste computador abre por um arquivo .cmd, que não recebe um pedido com aspas ou mais de uma linha. Abra a sessão e cole o pedido", p.programa));
        }
        // Cada aspa ou barra pode dobrar ao ir para a linha de comando: conta o pior caso.
        let linha: usize = p.args.iter().map(|a| a.encode_utf16().count() + a.matches(['"', '\\']).count() + 3).sum::<usize>() + largura(&programa) + 3;
        if linha >= LIMITE_DA_LINHA {
            return Err("o pedido passa de 32 mil caracteres, o máximo que o Windows entrega a um programa ao abrir. Abra a sessão e cole o pedido".into());
        }
        p.programa = programa.to_string_lossy().into_owned();
        p.ambiente.insert(nome, caminhos);
        Ok(p)
    }

    fn adotar(&self, pid: i32) -> Result<Arvore, String> {
        Arvore::adotar(pid as u32).map_err(|e| format!("a sessão não entrou no grupo de processos dela: {e}"))
    }

    fn inicio_de(&self, pid: i32) -> Option<String> {
        nasceu(pid as u32).map(|n| n.to_string())
    }

    /// O Windows não mostra a marca de outro processo nem tem sessão de terminal: a tabela só serve para achar órfão, e
    /// aqui o job não deixa nenhum. Vai vazia.
    fn tabela(&self) -> Vec<Processo> {
        Vec::new()
    }

    fn sinal(&self, _: &Alvo, _: Sinal) -> Result<(), Recusa> {
        Err(Recusa::Proibido)
    }

    fn sinal_ao_grupo(&self, _: &Alvo, _: Sinal) -> Result<(), Recusa> {
        Err(Recusa::Proibido)
    }

    fn do_app(&self) -> DoApp {
        let pid = std::process::id() as i32;
        DoApp { pid, pgid: pid }
    }

    fn encerrar(&self, arvore: &Arvore, escrever: &dyn Fn(&[u8])) -> Result<(bool, u32), String> {
        arvore.encerrar(PRAZO_PADRAO, &|| escrever(b"\x03")).map_err(|e| e.to_string())
    }

    fn soltar(&self, _: &Alvo, arvore: &Arvore) {
        arvore.forcar();
    }

    fn comando_da_cli(&self, cli: &str, args: &[String]) -> Option<Command> {
        let (nome, caminhos) = self.path();
        let mut c = Command::new(achar(cli, OsStr::new(&caminhos))?);
        c.args(args).env(nome, caminhos).current_dir(&self.home);
        Some(c)
    }

    fn cofre_ler(&self, qual: Guardado) -> Result<Option<String>, String> {
        Ok(cofre::ler(cofre::SERVICO, conta_de(qual))?.map(|s| s.expor().to_string()))
    }

    fn cofre_gravar(&self, qual: Guardado, valor: &str) -> Result<(), String> {
        cofre::gravar(cofre::SERVICO, conta_de(qual), valor)
    }

    fn cofre_apagar(&self, qual: Guardado) -> Result<(), String> {
        cofre::apagar(cofre::SERVICO, conta_de(qual)).map(|_| ())
    }

    fn abrir_pasta(&self, pasta: &Path) -> Result<(), String> {
        // Entre aspas sempre: sem elas, o Explorer lê a vírgula do nome como o fim do caminho. Ele também não
        // aceita o prefixo `\\?\` e sai com 1 mesmo quando abre.
        let limpa = do_sistema(&para_a_tela(pasta));
        comandos::lancar(Command::new("explorer.exe").raw_arg(format!("\"{}\"", limpa.display())), false)
    }
}

