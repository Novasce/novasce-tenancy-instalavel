//! O que as CLIs já gravam, para o Relatório das sessões: quando houve trabalho, em
//! que pasta, quantos tokens de cada modelo e quanto do limite de cada conta já foi.
//!
//! Esses arquivos têm conversas, e nelas pode haver uma chave. Aqui cada linha só
//! entrega os campos das estruturas abaixo: o texto da conversa, o título e as
//! ferramentas são pulados sem virar valor, e nenhum erro leva pedaço da linha.
//! Nada é gravado, e nada fica guardado aqui: até onde cada arquivo foi lido volta
//! para quem pediu, que devolve no próximo pedido.

use std::borrow::Cow;
use std::collections::BTreeMap;
use std::fs::{self, File};
use std::io::{self, BufRead, BufReader, Read, Seek, SeekFrom};
use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;

use serde::de::{DeserializeOwned, IgnoredAny, MapAccess, SeqAccess, Visitor};
use serde::{Deserialize, Deserializer, Serialize};

use crate::arquivos::{absoluto, do_sistema, para_a_tela};
use crate::dentro;

/// Até 20 minutos entre dois registros, o mesmo trecho (a régua do Tenancy para Mac).
pub const PAUSA_MS: i64 = 20 * 60 * 1000;
/// Uma linha maior que isto é pulada: ninguém enche a memória com um arquivo sem quebra.
const LIMITE_DA_LINHA: u64 = 64 * 1024 * 1024;
const BLOCO: usize = 1024 * 1024;
/// Quantos bytes do começo dizem que o arquivo ainda é o mesmo.
const CABECA: u64 = 256;
/// O limite do Codex vem gravado em cada resposta: o mais novo está no fim do arquivo.
const FIM_DO_CODEX: u64 = 512 * 1024;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum Fonte {
    Claude,
    Codex,
    Agy,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Arquivo {
    pub fonte: Fonte,
    /// A pasta da CLI de onde ele veio: quem lê confere que continua dentro dela.
    pub raiz: String,
    pub caminho: String,
    pub tamanho: u64,
    pub mudou_em: i64,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Falha {
    pub caminho: String,
    pub motivo: String,
}

#[derive(Debug, Default, Serialize)]
pub struct Lista {
    pub arquivos: Vec<Arquivo>,
    pub falhas: Vec<Falha>,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Soma {
    pub respostas: u64,
    pub entrada: u64,
    pub saida: u64,
    pub cache_escrito: u64,
    pub cache_lido: u64,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Sessao {
    pub id: String,
    pub pasta: String,
    /// Início e fim de cada trecho, em milissegundos, em ordem.
    pub trechos: Vec<(i64, i64)>,
    pub modelos: BTreeMap<String, Soma>,
    /// O custo que o próprio Claude gravou, quando gravou.
    pub custo_gravado: Option<f64>,
    /// A última resposta somada: ela vem numa linha por bloco e conta uma vez.
    pub ultima: Option<String>,
}

/// O que se sabe de um arquivo, e até onde ele foi lido.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Leitura {
    #[serde(flatten)]
    pub arquivo: Arquivo,
    /// O byte depois da última linha inteira. A que ainda está sendo escrita fica para depois.
    pub lido: u64,
    /// A marca dos primeiros bytes: um resumo, nunca o texto.
    pub cabeca: String,
    pub sessoes: Vec<Sessao>,
}

#[derive(Debug, Clone, PartialEq, Deserialize)]
pub struct ParaLer {
    #[serde(flatten)]
    pub arquivo: Arquivo,
    pub antes: Option<Leitura>,
}

#[derive(Debug, Default, Serialize)]
pub struct Lidas {
    pub leituras: Vec<Leitura>,
    pub falhas: Vec<Falha>,
}

// MARK: os campos que se leem

/// Um texto, um número ou um objeto; outra forma no lugar vale como nada, e a linha segue valendo.
#[derive(Default)]
struct Texto<'a>(Option<Cow<'a, str>>);
#[derive(Default)]
struct Numero(Option<f64>);
struct Objeto<T>(Option<T>);

impl<T> Default for Objeto<T> {
    fn default() -> Self {
        Objeto(None)
    }
}

macro_rules! o_resto_e_nada {
    ($($metodo:ident: $tipo:ty),*) => {
        fn expecting(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result { f.write_str("um valor") }
        fn visit_unit<E>(self) -> Result<Self::Value, E> { Ok(Default::default()) }
        fn visit_seq<A: SeqAccess<'de>>(self, mut s: A) -> Result<Self::Value, A::Error> {
            while s.next_element::<IgnoredAny>()?.is_some() {}
            Ok(Default::default())
        }
        $(fn $metodo<E>(self, _: $tipo) -> Result<Self::Value, E> { Ok(Default::default()) })*
    };
}

macro_rules! objeto_e_nada {
    () => {
        fn visit_map<A: MapAccess<'de>>(self, mut m: A) -> Result<Self::Value, A::Error> {
            while m.next_entry::<IgnoredAny, IgnoredAny>()?.is_some() {}
            Ok(Default::default())
        }
    };
}

impl<'de: 'a, 'a> Deserialize<'de> for Texto<'a> {
    fn deserialize<D: Deserializer<'de>>(d: D) -> Result<Self, D::Error> {
        struct V;
        impl<'de> Visitor<'de> for V {
            type Value = Texto<'de>;
            o_resto_e_nada!(visit_bool: bool, visit_i64: i64, visit_u64: u64, visit_f64: f64);
            objeto_e_nada!();
            fn visit_borrowed_str<E>(self, v: &'de str) -> Result<Self::Value, E> {
                Ok(Texto(Some(Cow::Borrowed(v))))
            }
            fn visit_str<E>(self, v: &str) -> Result<Self::Value, E> {
                Ok(Texto(Some(Cow::Owned(v.to_string()))))
            }
        }
        d.deserialize_any(V)
    }
}

impl<'de> Deserialize<'de> for Numero {
    fn deserialize<D: Deserializer<'de>>(d: D) -> Result<Self, D::Error> {
        struct V;
        impl<'de> Visitor<'de> for V {
            type Value = Numero;
            o_resto_e_nada!(visit_bool: bool);
            objeto_e_nada!();
            fn visit_i64<E>(self, v: i64) -> Result<Numero, E> {
                Ok(Numero(Some(v as f64)))
            }
            fn visit_u64<E>(self, v: u64) -> Result<Numero, E> {
                Ok(Numero(Some(v as f64)))
            }
            fn visit_f64<E>(self, v: f64) -> Result<Numero, E> {
                Ok(Numero(Some(v)))
            }
            /// O agy grava a hora às vezes como texto.
            fn visit_str<E>(self, v: &str) -> Result<Numero, E> {
                Ok(Numero(v.parse().ok().filter(|n: &f64| n.is_finite())))
            }
        }
        d.deserialize_any(V)
    }
}

impl<'de, T: Deserialize<'de>> Deserialize<'de> for Objeto<T> {
    fn deserialize<D: Deserializer<'de>>(d: D) -> Result<Self, D::Error> {
        struct V<T>(std::marker::PhantomData<T>);
        impl<'de, T: Deserialize<'de>> Visitor<'de> for V<T> {
            type Value = Objeto<T>;
            o_resto_e_nada!(visit_bool: bool, visit_i64: i64, visit_u64: u64, visit_f64: f64, visit_str: &str);
            fn visit_map<A: MapAccess<'de>>(self, m: A) -> Result<Self::Value, A::Error> {
                T::deserialize(serde::de::value::MapAccessDeserializer::new(m)).map(|v| Objeto(Some(v)))
            }
        }
        d.deserialize_any(V(std::marker::PhantomData))
    }
}

/// Uma linha de `projects/<pasta>/<sessão>.jsonl`.
#[derive(Deserialize)]
struct DoClaude<'a> {
    #[serde(borrow, default, rename = "type")]
    tipo: Texto<'a>,
    #[serde(borrow, default)]
    timestamp: Texto<'a>,
    #[serde(borrow, default)]
    cwd: Texto<'a>,
    #[serde(borrow, default, rename = "requestId")]
    pedido: Texto<'a>,
    #[serde(default, rename = "totalCostUSD")]
    custo: Numero,
    #[serde(borrow, default)]
    message: Objeto<Mensagem<'a>>,
}

#[derive(Deserialize)]
struct Mensagem<'a> {
    #[serde(borrow, default)]
    id: Texto<'a>,
    #[serde(borrow, default)]
    model: Texto<'a>,
    #[serde(default)]
    usage: Objeto<Tokens>,
}

#[derive(Deserialize)]
struct Tokens {
    #[serde(default)]
    input_tokens: Numero,
    #[serde(default)]
    output_tokens: Numero,
    #[serde(default)]
    cache_creation_input_tokens: Numero,
    #[serde(default)]
    cache_read_input_tokens: Numero,
}

/// Uma linha de `sessions/AAAA/MM/DD/rollout-*.jsonl`.
#[derive(Deserialize)]
struct DoCodex<'a> {
    #[serde(borrow, default, rename = "type")]
    tipo: Texto<'a>,
    #[serde(borrow, default)]
    timestamp: Texto<'a>,
    #[serde(borrow, default)]
    payload: Objeto<Carga<'a>>,
}

#[derive(Deserialize)]
struct Carga<'a> {
    #[serde(borrow, default, rename = "type")]
    tipo: Texto<'a>,
    #[serde(borrow, default)]
    cwd: Texto<'a>,
    #[serde(default)]
    rate_limits: Objeto<LimitesDoCodex>,
}

#[derive(Deserialize)]
struct LimitesDoCodex {
    #[serde(default)]
    primary: Objeto<JanelaDoCodex>,
    #[serde(default)]
    secondary: Objeto<JanelaDoCodex>,
}

#[derive(Deserialize)]
struct JanelaDoCodex {
    #[serde(default)]
    used_percent: Numero,
    #[serde(default)]
    window_minutes: Numero,
    #[serde(default)]
    resets_at: Numero,
}

/// Uma linha do `history.jsonl` do agy, um arquivo para todas as conversas.
#[derive(Deserialize)]
struct DoAgy<'a> {
    #[serde(borrow, default, rename = "type")]
    tipo: Texto<'a>,
    #[serde(default)]
    timestamp: Numero,
    #[serde(borrow, default, rename = "conversationId")]
    conversa: Texto<'a>,
    #[serde(borrow, default)]
    workspace: Texto<'a>,
}

// MARK: a conta de cada linha

/// `2026-10-28T00:49:05.650Z`, com fração e fuso opcionais, em milissegundos desde 1970.
fn hora(s: &str) -> Option<i64> {
    let u = s.as_bytes();
    let n = |a: usize, b: usize| u.get(a..b)?.iter().try_fold(0i64, |v, c| c.is_ascii_digit().then(|| v * 10 + i64::from(c - b'0')));
    if u.len() < 19 || u[4] != b'-' || u[7] != b'-' || !matches!(u[10], b'T' | b' ') || u[13] != b':' || u[16] != b':' {
        return None;
    }
    let (ano, mes, dia) = (n(0, 4)?, n(5, 7)?, n(8, 10)?);
    let (h, m, seg) = (n(11, 13)?, n(14, 16)?, n(17, 19)?);
    if !(1..=12).contains(&mes) || !(1..=31).contains(&dia) || h > 23 || m > 59 || seg > 60 {
        return None;
    }
    let mut i = 19;
    let mut ms = 0;
    if u.get(i) == Some(&b'.') {
        i += 1;
        let mut casa = 100;
        while let Some(c) = u.get(i).filter(|c| c.is_ascii_digit()) {
            ms += i64::from(c - b'0') * casa;
            casa /= 10;
            i += 1;
        }
    }
    let mut fuso = 0;
    if let Some(sinal @ (b'+' | b'-')) = u.get(i) {
        let fh = n(i + 1, i + 3)?;
        let j = if u.get(i + 3) == Some(&b':') { i + 4 } else { i + 3 };
        fuso = (fh * 60 + n(j, j + 2).unwrap_or(0)) * if *sinal == b'-' { -60 } else { 60 };
    }
    // Dias desde 1970 pelo calendário gregoriano, com o ano começando em março.
    let (a, mm) = if mes > 2 { (ano, mes - 3) } else { (ano - 1, mes + 9) };
    let dias = 365 * a + a.div_euclid(4) - a.div_euclid(100) + a.div_euclid(400) + (153 * mm + 2) / 5 + dia - 1 - 719_468;
    Some((dias * 86_400 + h * 3600 + m * 60 + seg - fuso) * 1000 + ms)
}

/// Uma hora a mais. A ordem de chegada não muda o resultado: o Claude grava fora de ordem.
fn inserir(trechos: &mut Vec<(i64, i64)>, t: i64) {
    let i = trechos.partition_point(|x| x.0 <= t);
    if i > 0 && t <= trechos[i - 1].1 {
        return;
    }
    let antes = i > 0 && t - trechos[i - 1].1 <= PAUSA_MS;
    let depois = i < trechos.len() && trechos[i].0 - t <= PAUSA_MS;
    match (antes, depois) {
        (true, true) => trechos[i - 1].1 = trechos.remove(i).1,
        (true, false) => trechos[i - 1].1 = t,
        (false, true) => trechos[i].0 = t,
        (false, false) => trechos.insert(i, (t, t)),
    }
}

fn texto(t: &Texto) -> String {
    t.0.as_deref().unwrap_or_default().to_string()
}

fn inteiro(n: &Numero) -> u64 {
    n.0.unwrap_or(0.0).max(0.0) as u64
}

/// A sessão desta linha: uma por arquivo, menos no agy.
fn sessao<'v>(sessoes: &'v mut Vec<Sessao>, id: &str) -> &'v mut Sessao {
    let i = sessoes.iter().rposition(|s| s.id == id).unwrap_or_else(|| {
        sessoes.push(Sessao { id: id.to_string(), ..Default::default() });
        sessoes.len() - 1
    });
    &mut sessoes[i]
}

fn linha_do_claude(l: &DoClaude, s: &mut Sessao) {
    if let Some(t) = l.timestamp.0.as_deref().and_then(hora) {
        inserir(&mut s.trechos, t);
    }
    if s.pasta.is_empty() {
        s.pasta = texto(&l.cwd);
    }
    match l.tipo.0.as_deref() {
        Some("cost-state") => s.custo_gravado = l.custo.0.or(s.custo_gravado),
        Some("assistant") => {
            let Some(m) = &l.message.0 else { return };
            let (Some(u), Some(modelo)) = (&m.usage.0, m.model.0.as_deref()) else { return };
            let chave = format!("{}|{}", texto(&m.id), texto(&l.pedido));
            // `<synthetic>` é aviso da própria CLI, sem gasto; sem id não dá para saber se repete.
            if modelo == "<synthetic>" || chave == "|" || s.ultima.as_ref() == Some(&chave) {
                return;
            }
            s.ultima = Some(chave);
            let soma = s.modelos.entry(modelo.to_string()).or_default();
            soma.respostas += 1;
            soma.entrada += inteiro(&u.input_tokens);
            soma.saida += inteiro(&u.output_tokens);
            soma.cache_escrito += inteiro(&u.cache_creation_input_tokens);
            soma.cache_lido += inteiro(&u.cache_read_input_tokens);
        }
        _ => {}
    }
}

/// Uma linha inteira. Falso quando não é um objeto JSON.
fn linha(fonte: Fonte, id: &str, bytes: &[u8], sessoes: &mut Vec<Sessao>) -> bool {
    match fonte {
        Fonte::Claude => {
            let Ok(l) = serde_json::from_slice::<DoClaude>(bytes) else { return false };
            linha_do_claude(&l, sessao(sessoes, id));
        }
        Fonte::Codex => {
            let Ok(l) = serde_json::from_slice::<DoCodex>(bytes) else { return false };
            let s = sessao(sessoes, id);
            if let Some(t) = l.timestamp.0.as_deref().and_then(hora) {
                inserir(&mut s.trechos, t);
            }
            if l.tipo.0.as_deref() == Some("session_meta") {
                if let Some(c) = &l.payload.0 {
                    s.pasta = texto(&c.cwd);
                }
            }
        }
        Fonte::Agy => {
            let Ok(l) = serde_json::from_slice::<DoAgy>(bytes) else { return false };
            let (Some(conversa), Some(t)) = (l.conversa.0.as_deref().filter(|c| !c.is_empty()), l.timestamp.0) else { return true };
            if l.tipo.0.as_deref() == Some("slash_command") {
                return true;
            }
            let s = sessao(sessoes, conversa);
            inserir(&mut s.trechos, t as i64);
            if s.pasta.is_empty() {
                s.pasta = texto(&l.workspace);
            }
        }
    }
    true
}

// MARK: os arquivos

fn motivo(e: &io::Error) -> String {
    match e.kind() {
        io::ErrorKind::PermissionDenied => "sem permissão para ler".into(),
        _ => e.to_string(),
    }
}

fn sumiu(e: &io::Error) -> bool {
    matches!(e.kind(), io::ErrorKind::NotFound | io::ErrorKind::NotADirectory)
}

/// As pastas que as CLIs usam. As contas do Claude costumam dividir as conversas por
/// atalho: a mesma pasta por dois caminhos entra uma vez, e nada conta em dobro.
fn raizes(home: &Path, contas: &[String]) -> Vec<(Fonte, PathBuf)> {
    let mut lista = vec![(Fonte::Claude, home.join(".claude").join("projects"))];
    lista.extend(contas.iter().filter_map(|c| absoluto(c).ok()).map(|c| (Fonte::Claude, c.join("projects"))));
    lista.push((Fonte::Codex, home.join(".codex").join("sessions")));
    lista.push((Fonte::Agy, home.join(".gemini").join("antigravity-cli")));
    let mut unicas: Vec<(Fonte, PathBuf)> = Vec::new();
    for (f, p) in lista {
        let Ok(real) = fs::canonicalize(&p) else { continue };
        if !unicas.iter().any(|(_, r)| *r == real) {
            unicas.push((f, real));
        }
    }
    unicas
}

struct Varredura<'a> {
    fonte: Fonte,
    raiz: &'a Path,
    desde: i64,
    lista: &'a mut Lista,
}

impl Varredura<'_> {
    /// Os `.jsonl` a `fundo` pastas da raiz (`None`: em qualquer uma). Não entra em pasta por atalho.
    fn pasta(&mut self, p: &Path, fundo: Option<u8>, nivel: u8) {
        let entradas = match fs::read_dir(p) {
            Ok(e) => e,
            Err(e) => {
                if !sumiu(&e) {
                    self.lista.falhas.push(Falha { caminho: para_a_tela(p), motivo: motivo(&e) });
                }
                return;
            }
        };
        for e in entradas.flatten() {
            let (Ok(tipo), caminho) = (e.file_type(), e.path()) else { continue };
            if tipo.is_dir() {
                if nivel < fundo.unwrap_or(6) {
                    self.pasta(&caminho, fundo, nivel + 1);
                }
            } else if tipo.is_file() && fundo.is_none_or(|f| f == nivel) && caminho.extension().is_some_and(|x| x == "jsonl") {
                self.arquivo(&caminho);
            }
        }
    }

    fn arquivo(&mut self, p: &Path) {
        match fs::metadata(p) {
            Ok(m) if m.is_file() && m.len() > 0 && mudou_em(&m) >= self.desde => self.lista.arquivos.push(Arquivo {
                fonte: self.fonte,
                raiz: para_a_tela(self.raiz),
                caminho: para_a_tela(p),
                tamanho: m.len(),
                mudou_em: mudou_em(&m),
            }),
            Err(e) if !sumiu(&e) => self.lista.falhas.push(Falha { caminho: para_a_tela(p), motivo: motivo(&e) }),
            _ => {}
        }
    }
}

fn mudou_em(m: &fs::Metadata) -> i64 {
    m.modified().ok().and_then(|t| t.duration_since(UNIX_EPOCH).ok()).map(|d| d.as_millis() as i64).unwrap_or(0)
}

/// Os arquivos em que alguém mexeu de `desde` em diante. Quem parou antes não tem nada do período.
pub fn listar(home: &str, contas: &[String], desde: i64) -> Lista {
    let mut lista = Lista::default();
    for (fonte, raiz) in raizes(&do_sistema(home), contas) {
        let mut v = Varredura { fonte, raiz: &raiz, desde, lista: &mut lista };
        match fonte {
            Fonte::Claude => v.pasta(&raiz, Some(1), 0),
            Fonte::Codex => v.pasta(&raiz, None, 0),
            Fonte::Agy => v.arquivo(&raiz.join("history.jsonl")),
        }
    }
    lista.arquivos.sort_by(|a, b| b.mudou_em.cmp(&a.mudou_em).then_with(|| a.caminho.cmp(&b.caminho)));
    lista
}

/// FNV-1a de 64 bits: só para comparar, sem guardar o que foi lido.
fn marca(bytes: &[u8]) -> String {
    format!("{:016x}", bytes.iter().fold(0xcbf2_9ce4_8422_2325_u64, |h, b| (h ^ u64::from(*b)).wrapping_mul(0x0100_0000_01b3)))
}

fn cabeca(f: &mut File, lido: u64) -> io::Result<String> {
    let mut b = Vec::new();
    f.seek(SeekFrom::Start(0))?;
    f.take(lido.min(CABECA)).read_to_end(&mut b)?;
    Ok(marca(&b))
}

/// Uma linha com a quebra, no `Vec` reaproveitado. Zero no fim do arquivo ou na linha que
/// ainda não acabou; a que passa do limite volta vazia, com os bytes que ocupou.
fn proxima(r: &mut impl BufRead, linha: &mut Vec<u8>) -> io::Result<u64> {
    let mut andou = 0;
    loop {
        linha.clear();
        let n = r.by_ref().take(LIMITE_DA_LINHA).read_until(b'\n', linha)? as u64;
        if n == 0 {
            return Ok(0);
        }
        andou += n;
        if linha.last() == Some(&b'\n') {
            if andou > n {
                linha.clear();
            }
            return Ok(andou);
        }
        if n < LIMITE_DA_LINHA {
            return Ok(0);
        }
    }
}

fn ler_aberto(mut f: File, arquivo: &Arquivo, antes: Option<Leitura>) -> io::Result<Option<Leitura>> {
    let meta = f.metadata()?;
    if !meta.is_file() {
        return Err(io::Error::other("não é um arquivo comum"));
    }
    // Menor do que já foi lido, ou com outro começo: é outro arquivo, e se lê do zero.
    let antes = match antes {
        Some(a) if a.lido <= meta.len() && cabeca(&mut f, a.lido)? == a.cabeca => Some(a),
        _ => None,
    };
    let (mut lido, mut sessoes) = antes.map(|a| (a.lido, a.sessoes)).unwrap_or_default();
    let nova = lido == 0;
    f.seek(SeekFrom::Start(lido))?;
    let id = Path::new(&arquivo.caminho).file_stem().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
    let (mut leitor, mut bytes) = (BufReader::with_capacity(BLOCO, &mut f), Vec::new());
    let (mut valeu, mut linhas) = (false, 0u64);
    loop {
        let n = proxima(&mut leitor, &mut bytes)?;
        if n == 0 {
            break;
        }
        lido += n;
        if bytes.iter().all(u8::is_ascii_whitespace) {
            continue;
        }
        linhas += 1;
        valeu |= linha(arquivo.fonte, &id, &bytes, &mut sessoes);
        // Depois de uma linha enorme, a memória volta ao tamanho de sempre.
        if bytes.capacity() > 4 * BLOCO {
            bytes = Vec::new();
        }
    }
    drop(leitor);
    if nova && linhas > 0 && !valeu {
        return Err(io::Error::other("não está no formato que o app conhece"));
    }
    let cabeca = cabeca(&mut f, lido)?;
    Ok(Some(Leitura { arquivo: Arquivo { tamanho: meta.len(), mudou_em: mudou_em(&meta), ..arquivo.clone() }, lido, cabeca, sessoes }))
}

/// Lê cada arquivo de onde parou. O que não abre vai em `falhas` e não segura os outros;
/// o que sumiu no meio não é falha.
pub fn ler(home: &str, contas: &[String], pedidos: Vec<ParaLer>) -> Result<Lidas, String> {
    let raizes = raizes(&do_sistema(home), contas);
    let mut saida = Lidas::default();
    for ParaLer { arquivo, antes } in pedidos {
        let (raiz, caminho) = (do_sistema(&arquivo.raiz), do_sistema(&arquivo.caminho));
        // Só as pastas das CLIs, e só o tipo de arquivo de cada uma.
        let conhecida = raizes.iter().any(|(f, r)| *f == arquivo.fonte && para_a_tela(r) == arquivo.raiz);
        if !conhecida || caminho.extension().is_none_or(|x| x != "jsonl") {
            return Err("esse arquivo não é registro de uma ferramenta de IA".into());
        }
        match dentro::abrir_para_ler(&raiz, &caminho).and_then(|f| f.map(|f| ler_aberto(f, &arquivo, antes)).unwrap_or(Ok(None))) {
            Ok(Some(l)) => saida.leituras.push(l),
            Ok(None) => {}
            Err(e) => saida.falhas.push(Falha { caminho: arquivo.caminho, motivo: motivo(&e) }),
        }
    }
    Ok(saida)
}

// MARK: quanto do limite de cada conta já foi

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Janela {
    pub usado: f64,
    pub renova_em: Option<i64>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Limites {
    pub lido_em: i64,
    /// De qual login é a leitura, na mesma marca do `login`.
    pub login: Option<String>,
    pub cinco_horas: Option<Janela>,
    pub semana: Option<Janela>,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UsoDaConta {
    /// A pasta da conta, como veio no pedido; vazia é a de sempre.
    pub pasta: String,
    /// Uma marca do login, só para saber se duas pastas são a mesma conta. O id nunca sai daqui.
    pub login: Option<String>,
    pub limites: Option<Limites>,
    /// Não deu para ler agora (a CLI pode estar gravando).
    pub ilegivel: bool,
}

#[derive(Debug, Default, Serialize)]
pub struct Uso {
    pub claude: Vec<UsoDaConta>,
    pub codex: Option<Limites>,
}

/// Do arquivo de estado do Claude, que também tem o e-mail e o histórico, só isto.
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct EstadoDoClaude {
    #[serde(default)]
    oauth_account: Objeto<Login>,
    #[serde(default)]
    cached_usage_utilization: Objeto<Guardado>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Login {
    account_uuid: Option<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Guardado {
    #[serde(default)]
    fetched_at_ms: Numero,
    account_uuid: Option<String>,
    #[serde(default)]
    utilization: Objeto<Utilizacao>,
}

#[derive(Deserialize)]
struct Utilizacao {
    #[serde(default)]
    five_hour: Objeto<JanelaDoClaude>,
    #[serde(default)]
    seven_day: Objeto<JanelaDoClaude>,
    #[serde(default)]
    limits: Option<Vec<JanelaDoClaude>>,
}

#[derive(Deserialize)]
struct JanelaDoClaude {
    kind: Option<String>,
    #[serde(default, alias = "percent")]
    utilization: Numero,
    resets_at: Option<String>,
}

impl JanelaDoClaude {
    fn janela(&self) -> Option<Janela> {
        Some(Janela { usado: self.utilization.0?, renova_em: self.resets_at.as_deref().and_then(hora) })
    }
}

fn json_de<T: DeserializeOwned>(raiz: &Path, caminho: &Path) -> Option<Option<T>> {
    let f = match dentro::abrir_para_ler(raiz, caminho) {
        Ok(Some(f)) => f,
        Ok(None) => return Some(None),
        Err(_) => return None,
    };
    let mut b = Vec::new();
    f.take(dentro::LIMITE_DE_LEITURA).read_to_end(&mut b).ok()?;
    serde_json::from_slice(&b).ok().map(Some)
}

fn uso_do_claude(home: &Path, pasta: &str) -> UsoDaConta {
    let mut uso = UsoDaConta { pasta: pasta.to_string(), ..Default::default() };
    // O da conta de sempre fica ao lado da pasta dela; o das outras, dentro.
    let raiz = if pasta.is_empty() { Ok(home.to_path_buf()) } else { absoluto(pasta) };
    let Ok(raiz) = raiz else { return UsoDaConta { ilegivel: true, ..uso } };
    match json_de::<EstadoDoClaude>(&raiz, &raiz.join(".claude.json")) {
        None => uso.ilegivel = true,
        Some(None) => {}
        Some(Some(e)) => {
            let marcar = |id: Option<String>| id.map(|i| marca(i.as_bytes()));
            uso.login = e.oauth_account.0.and_then(|l| marcar(l.account_uuid));
            uso.limites = e.cached_usage_utilization.0.and_then(|g| {
                let u = g.utilization.0?;
                let da_lista = || u.limits.iter().flatten().find(|j| j.kind.as_deref() == Some("weekly_all")).and_then(JanelaDoClaude::janela);
                Some(Limites {
                    lido_em: g.fetched_at_ms.0? as i64,
                    login: marcar(g.account_uuid),
                    cinco_horas: u.five_hour.0.as_ref().and_then(JanelaDoClaude::janela),
                    semana: u.seven_day.0.as_ref().and_then(JanelaDoClaude::janela).or_else(da_lista),
                })
            });
        }
    }
    uso
}

/// O limite que veio na resposta mais nova do Codex, do fim dos três arquivos mais novos.
fn uso_do_codex(home: &Path) -> Option<Limites> {
    let raiz = fs::canonicalize(home.join(".codex").join("sessions")).ok()?;
    let mut lista = Lista::default();
    Varredura { fonte: Fonte::Codex, raiz: &raiz, desde: 0, lista: &mut lista }.pasta(&raiz, None, 0);
    lista.arquivos.sort_by_key(|a| std::cmp::Reverse(a.mudou_em));
    lista.arquivos.iter().take(3).find_map(|a| {
        let mut f = dentro::abrir_para_ler(&raiz, &do_sistema(&a.caminho)).ok()??;
        f.seek(SeekFrom::Start(a.tamanho.saturating_sub(FIM_DO_CODEX))).ok()?;
        let mut b = Vec::new();
        f.take(2 * FIM_DO_CODEX).read_to_end(&mut b).ok()?;
        b.rsplit(|c| *c == b'\n').find_map(limite_do_codex)
    })
}

fn limite_do_codex(bytes: &[u8]) -> Option<Limites> {
    let l: DoCodex = serde_json::from_slice(bytes).ok()?;
    let carga = l.payload.0?;
    if carga.tipo.0.as_deref() != Some("token_count") {
        return None;
    }
    let r = carga.rate_limits.0?;
    let mut saida = Limites { lido_em: l.timestamp.0.as_deref().and_then(hora)?, login: None, cinco_horas: None, semana: None };
    for j in [r.primary.0, r.secondary.0].into_iter().flatten() {
        let (Some(usado), Some(minutos)) = (j.used_percent.0, j.window_minutes.0) else { continue };
        let janela = Some(Janela { usado, renova_em: j.resets_at.0.map(|s| (s * 1000.0) as i64) });
        if minutos <= 300.0 {
            saida.cinco_horas = janela;
        } else if minutos >= 7.0 * 24.0 * 60.0 {
            saida.semana = janela;
        }
    }
    (saida.cinco_horas.is_some() || saida.semana.is_some()).then_some(saida)
}

/// O uso de cada conta: a de sempre primeiro, depois as da lista, e o do Codex.
pub fn uso(home: &str, contas: &[String]) -> Uso {
    let home = do_sistema(home);
    let claude = std::iter::once("").chain(contas.iter().map(String::as_str)).map(|c| uso_do_claude(&home, c)).collect();
    Uso { claude, codex: uso_do_codex(&home) }
}

#[cfg(test)]
#[path = "registros_testes.rs"]
mod testes;
