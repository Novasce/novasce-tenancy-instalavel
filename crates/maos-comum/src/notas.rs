//! As notas de uma pasta, de uma vez: a lista, a busca pelo texto e a leitura em
//! lote. Pedir arquivo por arquivo pelo ajudante custaria um ir e voltar por nota.
//! Aqui só se lê; gravar e mover são os pedidos de `dentro`, um por arquivo.

use std::fs;
use std::io::{self, Read};
use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;

use serde::Serialize;

use crate::arquivos::{absoluto, dizer, do_sistema};
use crate::dentro::{abrir_para_ler, LIMITE_DE_LEITURA};

/// Mais que isto não é um brain: a lista para e diz que parou.
pub const LIMITE_DE_NOTAS: usize = 50_000;
/// Quanto texto volta num pedido de leitura em lote.
pub const LIMITE_DO_LOTE: usize = 8 * 1024 * 1024;
/// O que nunca é nota: código, dependências e o que os programas guardam.
const SEMPRE_PULAR: [&str; 1] = ["node_modules"];
const TAMANHO_DO_TRECHO: usize = 160;

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Nota {
    /// Relativo à raiz, com `/`, no nome exato do disco.
    pub caminho: String,
    /// Quando mudou, em milissegundos desde 1970.
    pub mexida: i64,
}

#[derive(Debug, Default, PartialEq, Eq, Serialize)]
pub struct Lista {
    /// A raiz existe.
    pub existe: bool,
    pub notas: Vec<Nota>,
    /// Todas as pastas, também as sem nota, relativas à raiz.
    pub pastas: Vec<String>,
    /// Pastas que o sistema não deixou abrir.
    pub fechadas: usize,
    /// Passou do limite: a lista não está inteira.
    pub cortou: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Achada {
    pub caminho: String,
    /// A primeira linha em que apareceu (1 é a primeira).
    pub linha: usize,
    pub trecho: String,
}

#[derive(Debug, Default, PartialEq, Eq, Serialize)]
pub struct Busca {
    pub achadas: Vec<Achada>,
    /// Há mais que o limite pedido.
    pub cortou: bool,
}

#[derive(Debug, Default, PartialEq, Eq, Serialize)]
pub struct Lote {
    /// Na ordem pedida, até onde coube. Nulo: saiu do lugar, ou não dá para ler.
    pub textos: Vec<Option<String>>,
}

fn pula(relativa: &str, pular: &[String]) -> bool {
    pular.iter().any(|p| relativa == p || relativa.strip_prefix(p.as_str()).is_some_and(|r| r.starts_with('/')))
}

/// Anda pela pasta sem seguir atalho de pasta (daria volta, ou sairia dela) e sem
/// entrar no que começa com ponto, em `node_modules` e em repositório de código.
pub fn listar(raiz: &str, pular: &[String]) -> Result<Lista, String> {
    let base = absoluto(raiz)?;
    let mut l = Lista::default();
    match fs::metadata(&base) {
        Ok(m) if m.is_dir() => l.existe = true,
        Ok(_) => return Err(format!("{raiz}: não é uma pasta")),
        Err(e) if e.kind() == io::ErrorKind::NotFound => return Ok(l),
        Err(e) => return Err(dizer(raiz)(e)),
    }
    let mut por_andar = vec![(base.clone(), String::new())];
    while let Some((pasta, rel)) = por_andar.pop() {
        let entradas = match fs::read_dir(&pasta) {
            Ok(e) => e,
            // A raiz que não abre é erro; uma pasta de dentro só fica de fora.
            Err(e) if rel.is_empty() => return Err(dizer(raiz)(e)),
            Err(_) => {
                l.fechadas += 1;
                continue;
            }
        };
        let entradas: Vec<_> = entradas.filter_map(Result::ok).collect();
        if !rel.is_empty() {
            // O `.git` pode ser pasta ou arquivo: as notas de um repositório são dele.
            if entradas.iter().any(|e| e.file_name() == ".git") {
                continue;
            }
            l.pastas.push(rel.clone());
        }
        for e in entradas {
            // Nome que não é texto não volta igual: não há como abrir depois.
            let Ok(nome) = e.file_name().into_string() else { continue };
            if nome.starts_with('.') {
                continue;
            }
            let Ok(tipo) = e.file_type() else { continue };
            let caminho = if rel.is_empty() { nome.clone() } else { format!("{rel}/{nome}") };
            if tipo.is_dir() {
                if !SEMPRE_PULAR.contains(&nome.as_str()) && !pula(&caminho, pular) {
                    por_andar.push((e.path(), caminho));
                }
            } else if nome.len() > 3 && nome.to_lowercase().ends_with(".md") {
                if tipo.is_symlink() && !e.path().is_file() {
                    continue;
                }
                if l.notas.len() == LIMITE_DE_NOTAS {
                    l.cortou = true;
                    break;
                }
                let mexida = e.metadata().and_then(|m| m.modified()).ok().and_then(|m| m.duration_since(UNIX_EPOCH).ok());
                l.notas.push(Nota { caminho, mexida: mexida.map_or(0, |d| d.as_millis() as i64) });
            }
        }
        if l.cortou {
            break;
        }
    }
    l.notas.sort_by(|a, b| a.caminho.cmp(&b.caminho));
    l.pastas.sort();
    Ok(l)
}

/// A letra sem acento e em minúscula; nada para o acento solto. Uma letra dá uma
/// letra: a posição no texto dobrado é a posição no texto.
fn dobrar(c: char) -> Option<char> {
    if c.is_ascii() {
        return Some(c.to_ascii_lowercase());
    }
    Some(match c {
        '\u{300}'..='\u{36f}' => return None,
        'À'..='Å' | 'à'..='å' | 'Ā'..='ą' => 'a',
        'Ç' | 'ç' | 'Ć'..='č' => 'c',
        'Ď' | 'ď' => 'd',
        'È'..='Ë' | 'è'..='ë' | 'Ē'..='ě' => 'e',
        'Ĝ'..='ģ' => 'g',
        'Ì'..='Ï' | 'ì'..='ï' | 'Ĩ'..='İ' => 'i',
        'Ñ' | 'ñ' | 'Ń'..='ň' => 'n',
        'Ò'..='Ö' | 'ò'..='ö' | 'Ō'..='ő' => 'o',
        'Ŕ'..='ř' => 'r',
        'Ś'..='š' => 's',
        'Ţ'..='ť' => 't',
        'Ù'..='Ü' | 'ù'..='ü' | 'Ũ'..='ų' => 'u',
        'Ý' | 'ý' | 'ÿ' | 'Ÿ' => 'y',
        'Ź'..='ž' => 'z',
        c => c.to_lowercase().next().unwrap_or(c),
    })
}

fn dobrado(s: &str) -> String {
    s.chars().filter_map(dobrar).collect()
}

/// O pedaço da linha em volta do que se achou, com reticências onde foi cortado.
fn trecho(linha: &str, letra: usize) -> String {
    // A letra do texto dobrado conta sem os acentos soltos.
    let mut faltam = letra;
    let onde = linha.chars().position(|c| dobrar(c).is_some() && { faltam = faltam.wrapping_sub(1); faltam == usize::MAX }).unwrap_or(0);
    let total = linha.chars().count();
    let de = if total <= TAMANHO_DO_TRECHO { 0 } else { onde.saturating_sub(TAMANHO_DO_TRECHO / 4) };
    let meio: String = linha.chars().skip(de).take(TAMANHO_DO_TRECHO).collect();
    format!("{}{}{}", if de > 0 { "…" } else { "" }, meio.trim(), if de + TAMANHO_DO_TRECHO < total { "…" } else { "" })
}

/// O texto de uma nota da raiz. Nulo quando sumiu, leva para fora, passa do limite ou o sistema não deixa.
fn texto_de(base: &Path, rel: &str) -> Option<String> {
    let caminho: PathBuf = base.join(do_sistema(rel));
    let f = abrir_para_ler(base, &caminho).ok()??;
    let meta = f.metadata().ok()?;
    if !meta.is_file() || meta.len() > LIMITE_DE_LEITURA {
        return None;
    }
    let mut bytes = Vec::with_capacity(meta.len() as usize);
    f.take(LIMITE_DE_LEITURA).read_to_end(&mut bytes).ok()?;
    Some(match String::from_utf8(bytes) {
        Ok(t) => t,
        Err(e) => String::from_utf8_lossy(e.as_bytes()).into_owned(),
    })
}

/// As notas com o termo no texto, sem diferença de acento nem de maiúscula, a mexida
/// por último primeiro. Uma linha por nota: a primeira em que apareceu.
pub fn buscar(raiz: &str, pular: &[String], termo: &str, limite: usize) -> Result<Busca, String> {
    let alvo = dobrado(termo.trim());
    let mut b = Busca::default();
    if alvo.is_empty() {
        return Ok(b);
    }
    let base = absoluto(raiz)?;
    let mut notas = listar(raiz, pular)?.notas;
    notas.sort_by(|x, y| y.mexida.cmp(&x.mexida).then_with(|| x.caminho.cmp(&y.caminho)));
    for n in notas {
        let Some(texto) = texto_de(&base, &n.caminho) else { continue };
        let achou = texto.lines().enumerate().find_map(|(i, l)| {
            let d = dobrado(l);
            d.find(&alvo).map(|em| (i + 1, trecho(l, d[..em].chars().count())))
        });
        let Some((linha, trecho)) = achou else { continue };
        if b.achadas.len() == limite {
            b.cortou = true;
            break;
        }
        b.achadas.push(Achada { caminho: n.caminho, linha, trecho });
    }
    Ok(b)
}

/// Os textos das notas pedidas, na ordem, até encher o lote: quem pede segue de onde parou.
pub fn ler(raiz: &str, caminhos: &[String]) -> Result<Lote, String> {
    let base = absoluto(raiz)?;
    let mut lote = Lote::default();
    let mut cheio = 0;
    for c in caminhos {
        if cheio >= LIMITE_DO_LOTE {
            break;
        }
        let t = texto_de(&base, c);
        cheio += t.as_ref().map_or(0, String::len);
        lote.textos.push(t);
    }
    Ok(lote)
}

#[cfg(test)]
mod testes {
    use super::*;
    use crate::arquivos::para_a_tela;

    struct Casa(tempfile::TempDir, String);

    fn casa(arquivos: &[(&str, &str)]) -> Casa {
        let d = tempfile::tempdir().unwrap();
        let r = format!("{}/Cérebro de exemplo", para_a_tela(&fs::canonicalize(d.path()).unwrap()));
        fs::create_dir_all(&r).unwrap();
        for (c, t) in arquivos {
            por(&r, c, t.as_bytes());
        }
        Casa(d, r)
    }

    fn por(raiz: &str, c: &str, t: &[u8]) {
        let p = do_sistema(&format!("{raiz}/{c}"));
        fs::create_dir_all(p.parent().unwrap()).unwrap();
        fs::write(p, t).unwrap();
    }

    fn nomes(l: &Lista) -> Vec<&str> {
        l.notas.iter().map(|n| n.caminho.as_str()).collect()
    }

    #[test]
    fn lista_as_notas_e_as_pastas_sem_codigo_nem_ocultas() {
        let Casa(_d, r) = casa(&[
            ("Início.md", "a"),
            ("Diário/2026-10-28.md", "a"),
            ("Ideias/Balcão/Fila.MD", "a"),
            ("Ideias/planta.png", "a"),
            (".obsidian/plugins/LEIA.md", "a"),
            (".trash/velha.md", "a"),
            ("Ideias/.oculta.md", "a"),
            ("repos/atelie-site/.git/HEAD", "a"),
            ("repos/atelie-site/README.md", "a"),
            ("repos/arvore/.git", "gitdir: x"),
            ("repos/arvore/docs/x.md", "a"),
            ("Provas/node_modules/x/README.md", "a"),
            ("Fora do índice/a.md", "a"),
            ("Fora do índice 2/a.md", "a"),
        ]);
        fs::create_dir_all(do_sistema(&format!("{r}/Vazia"))).unwrap();
        let l = listar(&r, &["Fora do índice".into()]).unwrap();
        assert_eq!(nomes(&l), ["Diário/2026-10-28.md", "Fora do índice 2/a.md", "Ideias/Balcão/Fila.MD", "Início.md"]);
        assert_eq!(l.pastas, ["Diário", "Fora do índice 2", "Ideias", "Ideias/Balcão", "Provas", "Vazia", "repos"]);
        assert!(l.existe && !l.cortou && l.fechadas == 0);
        assert!(l.notas.iter().all(|n| n.mexida > 0));
        assert_eq!(listar(&format!("{r}/nada"), &[]).unwrap(), Lista::default());
        assert!(listar(&format!("{r}/Início.md"), &[]).is_err());
        assert!(listar("notas", &[]).is_err(), "caminho relativo não vale");
    }

    #[test]
    fn busca_sem_acento_em_nfc_e_nfd_e_diz_a_linha() {
        let Casa(_d, r) = casa(&[
            ("a.md", "# Título\r\nA REUNIÃO é às 14h\r\n"),
            ("b.md", "nada\n\numa reunia\u{303}o decomposta"),
            ("c.md", "reuniões"),
        ]);
        let b = buscar(&r, &[], "  reunião ", 10).unwrap();
        let mut a: Vec<_> = b.achadas.iter().map(|x| (x.caminho.as_str(), x.linha, x.trecho.as_str())).collect();
        a.sort();
        assert_eq!(a, [("a.md", 2, "A REUNIÃO é às 14h"), ("b.md", 3, "uma reunia\u{303}o decomposta")]);
        assert_eq!(buscar(&r, &[], "reuni", 2).unwrap().achadas.len(), 2);
        assert!(buscar(&r, &[], "reuni", 2).unwrap().cortou);
        assert!(!buscar(&r, &[], "reuni", 3).unwrap().cortou);
        assert_eq!(buscar(&r, &[], " ", 3).unwrap(), Busca::default());
        // O que parece expressão é texto.
        assert_eq!(buscar(&r, &[], ".*", 3).unwrap().achadas, []);
    }

    #[test]
    fn o_trecho_mostra_o_que_se_achou_numa_linha_comprida() {
        let l = format!("{} balcão {}", "ação ".repeat(400), "z".repeat(400));
        let Casa(_d, r) = casa(&[("a.md", &l)]);
        let t = &buscar(&r, &[], "BALCAO", 1).unwrap().achadas[0].trecho;
        assert!(t.contains("balcão") && t.starts_with('…') && t.ends_with('…'), "{t}");
        assert!(t.chars().count() <= TAMANHO_DO_TRECHO + 2);
    }

    #[test]
    fn le_em_lote_na_ordem_e_para_quando_enche() {
        let grande = "x".repeat(LIMITE_DO_LOTE / 2 + 1);
        let Casa(_d, r) = casa(&[("a.md", "um\r\n"), ("g1.md", &grande), ("g2.md", &grande), ("z.md", "fim")]);
        por(&r, "torta.md", b"caf\xe9");
        let pedir = |c: &[&str]| ler(&r, &c.iter().map(|s| s.to_string()).collect::<Vec<_>>()).unwrap().textos;
        assert_eq!(pedir(&["z.md", "sumiu.md", "a.md", "torta.md"]), [Some("fim".into()), None, Some("um\r\n".into()), Some("caf\u{fffd}".into())]);
        assert_eq!(pedir(&["g1.md", "g2.md", "z.md"]).len(), 2);
        assert_eq!(pedir(&["../fora.md", "/etc/hosts"]), [None, None]);
    }

    #[cfg(unix)]
    #[test]
    fn atalho_nao_leva_a_lista_a_busca_nem_a_leitura_para_fora() {
        use std::os::unix::fs::symlink;
        let Casa(d, r) = casa(&[("a.md", "dentro"), ("sub/b.md", "dentro")]);
        let fora = d.path().join("fora");
        fs::create_dir_all(&fora).unwrap();
        fs::write(fora.join("segredo.md"), "reservado dentro").unwrap();
        symlink(&fora, format!("{r}/pasta de fora")).unwrap();
        symlink(&r, format!("{r}/volta")).unwrap();
        symlink(fora.join("segredo.md"), format!("{r}/atalho.md")).unwrap();
        symlink(format!("{r}/sub/b.md"), format!("{r}/de dentro.md")).unwrap();
        symlink(format!("{r}/nada.md"), format!("{r}/quebrado.md")).unwrap();
        // O atalho de arquivo aparece na lista: ao abrir, a tela diz por que não abre.
        assert_eq!(nomes(&listar(&r, &[]).unwrap()), ["a.md", "atalho.md", "de dentro.md", "sub/b.md"]);
        let mut achou: Vec<_> = buscar(&r, &[], "dentro", 9).unwrap().achadas.into_iter().map(|a| a.caminho).collect();
        achou.sort();
        assert_eq!(achou, ["a.md", "de dentro.md", "sub/b.md"]);
        let t = ler(&r, &["atalho.md".into(), "pasta de fora/segredo.md".into(), "de dentro.md".into()]).unwrap().textos;
        assert_eq!(t, [None, None, Some("dentro".into())]);
    }

    #[cfg(unix)]
    #[test]
    fn um_cano_e_uma_pasta_fechada_nao_prendem_nem_derrubam() {
        use std::os::unix::fs::PermissionsExt;
        let Casa(_d, r) = casa(&[("a.md", "oi"), ("fechada/b.md", "oi")]);
        let cano = std::ffi::CString::new(format!("{r}/cano.md")).unwrap();
        // SAFETY: mkfifo(3) com um caminho terminado em zero.
        assert_eq!(unsafe { libc::mkfifo(cano.as_ptr(), 0o600) }, 0);
        assert_eq!(buscar(&r, &[], "oi", 9).unwrap().achadas.len(), 2);
        assert_eq!(ler(&r, &["cano.md".into()]).unwrap().textos, [None]);
        // SAFETY: só pergunta quem é o usuário. O root abre qualquer pasta.
        if unsafe { libc::geteuid() } != 0 {
            fs::set_permissions(format!("{r}/fechada"), fs::Permissions::from_mode(0)).unwrap();
            let l = listar(&r, &[]).unwrap();
            fs::set_permissions(format!("{r}/fechada"), fs::Permissions::from_mode(0o755)).unwrap();
            assert_eq!((l.fechadas, l.notas.len()), (1, 2));
        }
    }
}
