//! O Linux: o Flatpak. Saber é perguntar ao remoto de onde o app veio (o portal só
//! avisa de meia em meia hora, sem dizer a versão nem que a rede caiu); instalar é
//! pelo portal, que pergunta à pessoa, confere a assinatura do remoto, recusa a
//! versão que pede permissão a mais e põe a nova ao lado, sem tocar na aberta.

use std::collections::HashMap;
use std::process::{Command, Stdio};

use zbus::blocking::{Connection, Proxy};
use zbus::zvariant::{OwnedObjectPath, OwnedValue, Value};

use super::Falha;

const APP: &str = "com.novasce.Tenancy";
const PORTAL: &str = "org.freedesktop.portal.Flatpak";
const MONITOR: &str = "org.freedesktop.portal.Flatpak.UpdateMonitor";

/// Onde o app aberto está, pelo `/.flatpak-info`.
#[derive(Clone, Debug, PartialEq)]
struct Instancia {
    id: String,
    ramo: String,
    commit: String,
    /// `--user` ou `--system`.
    lugar: &'static str,
}

fn instancia(info: &str) -> Option<Instancia> {
    let mut valores = HashMap::new();
    let mut na_instancia = false;
    for linha in info.lines().map(str::trim) {
        if linha.starts_with('[') {
            na_instancia = linha == "[Instance]";
        } else if let (true, Some((k, v))) = (na_instancia, linha.split_once('=')) {
            valores.insert(k, v);
        }
    }
    let caminho = valores.get("app-path")?;
    let lugar = match caminho.split_once(&format!("/app/{APP}/"))?.0 {
        "/var/lib/flatpak" => "--system",
        casa if casa.ends_with("/.local/share/flatpak") => "--user",
        _ => return None,
    };
    let de = |k: &str| valores.get(k).map(|v| v.to_string()).filter(|v| !v.is_empty());
    Some(Instancia { id: de("instance-id")?, ramo: de("branch")?, commit: de("app-commit")?, lugar })
}

fn aqui() -> Option<Instancia> {
    instancia(&std::fs::read_to_string("/.flatpak-info").ok()?)
}

/// Um `flatpak` no sistema, com prazo e em inglês, para a saída se ler igual em todo lugar.
fn no_sistema(args: &[&str]) -> Result<String, String> {
    let saida = Command::new("flatpak-spawn")
        .args(["--host", "--watch-bus", "--env=LC_ALL=C", "timeout", "60", "flatpak"])
        .args(args)
        .stdin(Stdio::null())
        .output()
        .map_err(|e| e.to_string())?;
    if saida.status.success() {
        Ok(String::from_utf8_lossy(&saida.stdout).into_owned())
    } else if saida.status.code() == Some(124) {
        Err("timed out".into())
    } else {
        Err(String::from_utf8_lossy(&saida.stderr).into_owned())
    }
}

/// O valor de `Rótulo: valor` na saída do `flatpak info` e do `remote-info`.
fn campo(texto: &str, nome: &str) -> Option<String> {
    texto.lines().find_map(|l| l.trim_start().strip_prefix(nome)?.strip_prefix(':').map(|v| v.trim().to_string())).filter(|v| !v.is_empty())
}

/// O remoto como canal: nome, endereço e se ele confere a assinatura.
#[derive(Debug, PartialEq)]
struct Remoto {
    nome: String,
    confere: bool,
}

/// O pacote instalado de um arquivo solto tem um remoto sem endereço: não é canal.
fn remoto(lista: &str, origem: &str) -> Option<Remoto> {
    lista.lines().find_map(|l| {
        let mut c = l.split('\t').map(str::trim);
        let (nome, url, opcoes) = (c.next()?, c.next()?, c.next().unwrap_or(""));
        (nome == origem && url.contains("://")).then(|| Remoto { nome: nome.into(), confere: !opcoes.split(',').any(|o| o == "no-gpg-verify") })
    })
}

fn canal(i: &Instancia) -> Option<Remoto> {
    let origem = no_sistema(&["info", i.lugar, "--show-origin", APP, &i.ramo]).ok()?;
    let lista = no_sistema(&["remotes", i.lugar, "--show-disabled", "--columns=name,url,options"]).ok()?;
    remoto(&lista, origem.trim())
}

pub fn com_canal() -> bool {
    aqui().is_some_and(|i| canal(&i).is_some())
}

/// O que o `flatpak` disse quando não deu certo.
fn falha_de(erro: &str) -> Falha {
    let e = erro.to_lowercase();
    let tem = |partes: &[&str]| partes.iter().any(|p| e.contains(p));
    if tem(&["gpg", "signature", "checksum", "corrupt"]) {
        Falha::Origem
    } else if tem(&["resolve", "connect", "timed out", "timeout", "network", "unreachable"]) {
        Falha::SemRede
    } else {
        Falha::Resposta
    }
}

/// A versão que o remoto oferece. O `remote-info` não a diz (viria de um catálogo baixado à
/// parte, que pode estar velho): a publicação a escreve no assunto do commit, que é assinado.
fn versao_do_remoto(texto: &str) -> Option<String> {
    campo(texto, "Subject")?.strip_prefix("Tenancy ").map(|v| v.trim().to_string()).filter(|v| !v.is_empty())
}

/// O que há de novo, dos três commits: o que está aberto, o instalado e o do remoto.
fn novidade(aberto: &str, local: &str, remoto: &str) -> Result<Option<(String, bool)>, Falha> {
    let commit = |t: &str| campo(t, "Commit").ok_or(Falha::Resposta);
    let instalado = commit(local)?;
    if instalado != aberto {
        return Ok(Some((campo(local, "Version").ok_or(Falha::Resposta)?, true)));
    }
    if commit(remoto)? == instalado {
        return Ok(None);
    }
    Ok(Some((versao_do_remoto(remoto).ok_or(Falha::Resposta)?, false)))
}

pub fn conferir() -> Result<Option<(String, bool)>, Falha> {
    let i = aqui().ok_or(Falha::Resposta)?;
    let r = canal(&i).ok_or(Falha::Resposta)?;
    if !r.confere {
        return Err(Falha::Origem);
    }
    let local = no_sistema(&["info", i.lugar, APP, &i.ramo]).map_err(|_| Falha::Resposta)?;
    // A loja já trocou: a rede não precisa dizer mais nada.
    if let Ok(Some(ja)) = novidade(&i.commit, &local, &local) {
        return Ok(Some(ja));
    }
    let remoto = no_sistema(&["remote-info", i.lugar, &r.nome, APP, &i.ramo]).map_err(|e| falha_de(&e))?;
    novidade(&i.commit, &local, &remoto)
}

/// Uma notícia do portal, do `a{sv}` do sinal `Progress`.
#[derive(Debug, PartialEq)]
enum Passo {
    Andou(Option<f64>),
    Acabou,
    Falhou(Falha),
}

fn passo(info: &HashMap<String, OwnedValue>) -> Passo {
    let n = |k: &str| info.get(k).and_then(|v| u32::try_from(v).ok()).unwrap_or(0);
    let t = |k: &str| info.get(k).and_then(|v| <&str>::try_from(v).ok()).unwrap_or("");
    match n("status") {
        0 => {
            let total = n("n_ops");
            Passo::Andou((total > 0).then(|| (f64::from(n("op")) + f64::from(n("progress").min(100)) / 100.0).min(f64::from(total)) / f64::from(total)))
        }
        // Nada a instalar também acaba: quem decide é o commit instalado, lido depois.
        1 | 2 => Passo::Acabou,
        _ => Passo::Falhou(match t("error") {
            // Antes de haver operação, é o portal que não tem como perguntar; depois, é a permissão a mais.
            "org.freedesktop.DBus.Error.NotSupported" if n("n_ops") > 0 => Falha::Permissao,
            "org.freedesktop.DBus.Error.NotSupported" | "org.freedesktop.DBus.Error.AccessDenied" => Falha::Negada,
            _ => falha_de(t("error_message")),
        }),
    }
}

/// O portal ausente ou que recusa a conversa: só a loja atualiza.
fn sem_portal(_: zbus::Error) -> Falha {
    Falha::Negada
}

pub fn baixar(mut andou: impl FnMut(Option<f64>)) -> Result<(), Falha> {
    let i = aqui().ok_or(Falha::Resposta)?;
    // O portal instala o que o remoto tiver, assinado ou não: quem recusa o remoto sem assinatura somos nós.
    if !canal(&i).ok_or(Falha::Resposta)?.confere {
        return Err(Falha::Origem);
    }
    let bus = Connection::session().map_err(sem_portal)?;
    let portal = Proxy::new(&bus, PORTAL, "/org/freedesktop/portal/Flatpak", PORTAL).map_err(sem_portal)?;
    let vazio = HashMap::<&str, Value>::new();
    let caminho: OwnedObjectPath = portal.call("CreateUpdateMonitor", &(&vazio,)).map_err(sem_portal)?;
    let monitor = Proxy::new(&bus, PORTAL, caminho, MONITOR).map_err(sem_portal)?;
    // Ouvir antes de pedir: a primeira notícia pode ser a recusa.
    let sinais = monitor.receive_signal("Progress").map_err(sem_portal)?;
    monitor.call::<_, _, ()>("Update", &("", &vazio)).map_err(sem_portal)?;
    let mut fim = Err(Falha::Resposta);
    for sinal in sinais {
        let Ok((info,)) = sinal.body().deserialize::<(HashMap<String, OwnedValue>,)>() else { continue };
        match passo(&info) {
            Passo::Andou(parte) => andou(parte),
            Passo::Acabou => {
                fim = Ok(());
                break;
            }
            Passo::Falhou(f) => {
                fim = Err(f);
                break;
            }
        }
    }
    let _ = monitor.call::<_, _, ()>("Close", &());
    fim?;
    let local = no_sistema(&["info", i.lugar, APP, &i.ramo]).map_err(|_| Falha::Resposta)?;
    match novidade(&i.commit, &local, &local)? {
        Some((_, true)) => Ok(()),
        _ => Err(Falha::Resposta),
    }
}

/// Espera a instância aberta sumir (até 30 s) e abre a versão nova, como a pessoa abriria pelo menu.
/// Vai solto (`setsid` e `&`): o `flatpak-spawn` mora dentro da instância, e um que ficasse à espera
/// deste comando a manteria aberta.
const REABRIR: &str = r#"setsid sh -c '
i=0
while [ $i -lt 150 ] && flatpak ps --columns=instance | grep -qx "$1"; do sleep 0.2; i=$((i+1)); done
exec flatpak run "$2" --branch="$3" "$4"' sh "$@" >/dev/null 2>&1 </dev/null &
echo pronto"#;

/// Deixa no sistema quem abre a versão nova. Só volta depois que ele começou; o app fecha em seguida.
pub fn reabrir() -> Result<(), String> {
    let i = aqui().ok_or("o app não sabe onde está instalado")?;
    // Sem `--watch-bus`: ele precisa seguir depois que este app fechar.
    let saida = Command::new("flatpak-spawn")
        .args(["--host", "sh", "-c", REABRIR, "sh", &i.id, i.lugar, &i.ramo, APP])
        .stdin(Stdio::null())
        .output()
        .map_err(|e| e.to_string())?;
    if saida.status.success() && saida.stdout.starts_with(b"pronto") {
        Ok(())
    } else {
        Err("o sistema não abriu a versão nova".into())
    }
}

#[cfg(test)]
mod testes {
    use super::*;

    const DO_USUARIO: &str = "[Application]\nname=com.novasce.Tenancy\n\n[Instance]\ninstance-id=123\napp-path=/home/lia/.local/share/flatpak/app/com.novasce.Tenancy/x86_64/teste/aaa/files\napp-commit=aaa\nbranch=teste\narch=x86_64\n";

    #[test]
    fn de_onde_o_app_abriu() {
        let i = instancia(DO_USUARIO).unwrap();
        assert_eq!(i, Instancia { id: "123".into(), ramo: "teste".into(), commit: "aaa".into(), lugar: "--user" });
        let raiz = "/home/lia/.local/share/flatpak";
        assert_eq!(instancia(&DO_USUARIO.replace(raiz, "/var/lib/flatpak")).unwrap().lugar, "--system");
        assert_eq!(instancia(&DO_USUARIO.replace(raiz, "/mnt/outra")), None);
        assert_eq!(instancia(&DO_USUARIO.replace("app-commit=aaa\n", "")), None);
        assert_eq!(instancia(""), None);
    }

    #[test]
    fn so_o_remoto_com_endereco_e_canal() {
        let lista = "flathub\thttps://remoto.exemplo.invalid/repo/\tsystem\ncasa\thttps://casa.exemplo.invalid/repo/\tuser\nsolto\t-\tuser,no-enumerate\naberto\tfile:///srv/repo\tuser,no-gpg-verify\n";
        assert_eq!(remoto(lista, "casa"), Some(Remoto { nome: "casa".into(), confere: true }));
        assert_eq!(remoto(lista, "aberto"), Some(Remoto { nome: "aberto".into(), confere: false }));
        assert_eq!(remoto(lista, "solto"), None);
        assert_eq!(remoto(lista, "outro"), None);
    }

    /// Como o `flatpak info` escreve (medido no 1.18.6).
    fn info(versao: &str, commit: &str) -> String {
        format!("\nTenancy - As sessões\n\n            ID: com.novasce.Tenancy\n       Version: {versao}\n\n        Commit: {commit}\n       Subject: Tenancy {versao}\n          Date: 2026-12-30 12:00:00 +0000\n")
    }

    /// Como o `flatpak remote-info` escreve: sem a versão.
    fn do_remoto(assunto: &str, commit: &str) -> String {
        format!("            ID: com.novasce.Tenancy\n    Collection: \n Download Size: 9.0 MB\n\n        Commit: {commit}\n       Subject: {assunto}\n          Date: 2026-12-30 12:00:00 +0000\n")
    }

    #[test]
    fn os_tres_commits() {
        assert_eq!(novidade("a", &info("0.1.0", "a"), &do_remoto("Tenancy 0.1.0", "a")), Ok(None));
        assert_eq!(novidade("a", &info("0.1.0", "a"), &do_remoto("Tenancy 0.2.0", "b")), Ok(Some(("0.2.0".into(), false))));
        assert_eq!(novidade("a", &info("0.2.0", "b"), &info("0.2.0", "b")), Ok(Some(("0.2.0".into(), true))));
        assert_eq!(novidade("a", &info("0.1.0", "a"), &do_remoto("Export com.novasce.Tenancy", "b")), Err(Falha::Resposta));
        assert_eq!(novidade("a", "", ""), Err(Falha::Resposta));
    }

    #[test]
    fn o_que_o_flatpak_disse() {
        assert_eq!(falha_de("error: GPG verification enabled, but no signatures found"), Falha::Origem);
        assert_eq!(falha_de("While fetching https://x: [6] Could not resolve hostname"), Falha::SemRede);
        assert_eq!(falha_de("Could not connect to server"), Falha::SemRede);
        assert_eq!(falha_de("Server returned status 404"), Falha::Resposta);
    }

    fn sinal(status: u32, op: u32, n_ops: u32, progress: u32, erro: &str, texto: &str) -> HashMap<String, OwnedValue> {
        let n = |v: u32| OwnedValue::from(v);
        let t = |v: &str| OwnedValue::try_from(Value::from(v)).unwrap();
        [("status", n(status)), ("op", n(op)), ("n_ops", n(n_ops)), ("progress", n(progress)), ("error", t(erro)), ("error_message", t(texto))].into_iter().map(|(k, v)| (k.to_string(), v)).collect()
    }

    #[test]
    fn as_noticias_do_portal() {
        let nao = "org.freedesktop.DBus.Error.NotSupported";
        assert_eq!(passo(&sinal(0, 1, 2, 50, "", "")), Passo::Andou(Some(0.75)));
        assert_eq!(passo(&sinal(0, 0, 0, 0, "", "")), Passo::Andou(None));
        assert_eq!(passo(&sinal(1, 0, 0, 0, "", "")), Passo::Acabou);
        assert_eq!(passo(&sinal(2, 0, 1, 100, "", "")), Passo::Acabou);
        assert_eq!(passo(&sinal(3, 0, 1, 0, nao, "")), Passo::Falhou(Falha::Permissao));
        assert_eq!(passo(&sinal(3, 0, 0, 0, nao, "")), Passo::Falhou(Falha::Negada));
        assert_eq!(passo(&sinal(3, 0, 0, 0, "org.freedesktop.DBus.Error.AccessDenied", "")), Passo::Falhou(Falha::Negada));
        assert_eq!(passo(&sinal(3, 0, 1, 0, "org.freedesktop.DBus.Error.Failed", "GPG signatures found, but none are in trusted keyring")), Passo::Falhou(Falha::Origem));
    }
}
