//! O Linux do servidor das mãos: `/proc`, sinais e o shell da pessoa.

use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;

use maos_comum::{arquivos, comandos};
use maos_comum::protocolo::{Alvo, DoApp, Lugar, PedidoDeTerminal, Processo, Recusa, Sinal, PROTOCOLO};
use maos_comum::servidor::{Guardado, Sistema};

use crate::cofre::CofreDaSessao;
use crate::processos;

/// O maior texto que o Linux aceita num argumento (`MAX_ARG_STRLEN`).
const LIMITE_DO_ARGUMENTO: usize = 128 * 1024;

pub struct Linux {
    home: PathBuf,
    shell: String,
}

/// Casa e shell da linha do `/etc/passwd` de um uid.
pub fn da_conta(passwd: &str, uid: u32) -> Option<(String, String)> {
    passwd.lines().find_map(|l| {
        let c: Vec<&str> = l.split(':').collect();
        (c.len() >= 7 && c[2].parse() == Ok(uid)).then(|| (c[5].to_string(), c[6].to_string()))
    })
}

fn em_utf8(lingua: &str) -> bool {
    let l = lingua.to_ascii_lowercase();
    l.ends_with("utf-8") || l.ends_with("utf8")
}

fn serve_de_shell(s: &str) -> bool {
    let nome = s.rsplit('/').next().unwrap_or_default();
    s.starts_with('/') && !matches!(nome, "nologin" | "false" | "") && Path::new(s).is_file()
}

impl Default for Linux {
    fn default() -> Self {
        // SAFETY: getuid(2) não falha nem toca memória.
        let conta = da_conta(&fs::read_to_string("/etc/passwd").unwrap_or_default(), unsafe { libc::getuid() });
        let (casa_da_conta, shell_da_conta) = conta.unwrap_or_default();
        let home = std::env::var_os("HOME").map(PathBuf::from).filter(|h| h.is_absolute()).unwrap_or_else(|| PathBuf::from(casa_da_conta));
        let shell = [std::env::var("SHELL").unwrap_or_default(), shell_da_conta, "/bin/bash".into()].into_iter().find(|s| serve_de_shell(s));
        Self { home, shell: shell.unwrap_or_else(|| "/bin/sh".into()) }
    }
}

impl Linux {
    fn cofre(&self, qual: Guardado) -> CofreDaSessao {
        match qual {
            Guardado::Sessao => CofreDaSessao::novo(&self.home),
            Guardado::Maquina => CofreDaSessao::da_maquina(&self.home),
        }
    }
}

impl Sistema for Linux {
    type Arvore = ();

    fn lugar(&self) -> Lugar {
        let home = arquivos::para_a_tela(&self.home);
        Lugar {
            protocolo: PROTOCOLO,
            sistema: "linux",
            shell: self.shell.clone(),
            // Onde o Começar do sistema põe as notas e os espaços (spec, seção 5 do histórico).
            brain: format!("{home}/Brain"),
            espacos: arquivos::subpastas(&format!("{home}/Espaços")).unwrap_or_default(),
            home,
        }
    }

    /// Sem uma língua em UTF-8 no ambiente (serviço, SSH), a CLI escreveria os
    /// acentos e as bordas errados. A `C.UTF-8` vem em todo sistema.
    ///
    /// O tamanho se confere aqui porque a recusa do sistema chega calada: a sessão
    /// abriria e fecharia na hora.
    fn preparar(&self, mut p: PedidoDeTerminal) -> Result<PedidoDeTerminal, String> {
        if p.args.iter().any(|a| a.len() >= LIMITE_DO_ARGUMENTO) {
            return Err("o pedido passa de 128 KB, o máximo que o sistema entrega a um programa ao abrir. Abra a sessão e cole o pedido".into());
        }
        let vale = ["LC_ALL", "LC_CTYPE", "LANG"].iter().find_map(|n| std::env::var(n).ok().filter(|v| !v.is_empty()));
        if !vale.is_some_and(|v| em_utf8(&v)) {
            p.ambiente.entry("LANG".into()).or_insert_with(|| "C.UTF-8".into());
        }
        Ok(p)
    }

    fn adotar(&self, _pid: i32) -> Result<(), String> {
        Ok(())
    }

    fn inicio_de(&self, pid: i32) -> Option<String> {
        processos::inicio_de(pid)
    }

    fn tabela(&self) -> Vec<Processo> {
        processos::tabela()
    }

    fn sinal(&self, alvo: &Alvo, s: Sinal) -> Result<(), Recusa> {
        processos::sinal(alvo.pid, &alvo.inicio, s)
    }

    fn sinal_ao_grupo(&self, lider: &Alvo, s: Sinal) -> Result<(), Recusa> {
        processos::sinal_ao_grupo(lider.pid, &lider.inicio, s)
    }

    /// Quem segura as sessões: o app, ou o ajudante no lugar dele.
    fn do_app(&self) -> DoApp {
        // SAFETY: getpgrp(2) não falha nem toca memória.
        DoApp { pid: std::process::id() as i32, pgid: unsafe { libc::getpgrp() } }
    }

    fn encerrar(&self, _: &(), _: &dyn Fn(&[u8])) -> Result<(bool, u32), String> {
        Err("no Linux a tela encerra pelos sinais".into())
    }

    fn soltar(&self, raiz: &Alvo, _: &()) {
        let _ = processos::sinal_ao_grupo(raiz.pid, &raiz.inicio, Sinal::Hup);
    }

    /// Pelo shell de login, para valer o PATH da pessoa (`~/.local/bin`, o do npm).
    fn comando_da_cli(&self, cli: &str, args: &[String]) -> Option<Command> {
        let mut c = Command::new(&self.shell);
        // O shell troca de lugar com a CLI; os argumentos entram por fora do texto do comando.
        if self.shell.ends_with("/fish") {
            c.args(["-l", "-c", &format!("exec {cli} $argv")]);
        } else {
            c.args(["-l", "-c", &format!("exec {cli} \"$@\""), cli]);
        }
        c.args(args).current_dir(&self.home);
        Some(c)
    }

    fn cofre_ler(&self, qual: Guardado) -> Result<Option<String>, String> {
        self.cofre(qual).ler()
    }

    fn cofre_gravar(&self, qual: Guardado, valor: &str) -> Result<(), String> {
        self.cofre(qual).gravar(valor)
    }

    fn cofre_apagar(&self, qual: Guardado) -> Result<(), String> {
        self.cofre(qual).apagar()
    }

    fn abrir_pasta(&self, pasta: &Path) -> Result<(), String> {
        comandos::lancar(Command::new("xdg-open").arg(pasta), true)
    }
}

#[cfg(test)]
mod testes {
    use super::*;

    #[test]
    fn conta_pelo_uid() {
        let p = "root:x:0:0:root:/root:/bin/bash\nlia:x:1000:1000:Lia:/home/lia:/usr/bin/fish\n";
        assert_eq!(da_conta(p, 1000), Some(("/home/lia".into(), "/usr/bin/fish".into())));
        assert_eq!(da_conta(p, 7), None);
        assert!(!serve_de_shell("/usr/sbin/nologin"));
        assert!(!serve_de_shell("bash"));
        assert!(em_utf8("pt_BR.UTF-8") && em_utf8("C.utf8") && !em_utf8("C") && !em_utf8("pt_BR.ISO-8859-1"));
    }
}
