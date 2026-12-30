//! Os casos do Tenancy para Mac (RegistroDosAgentesTests, UsoDasContasTests e
//! UsoPorContaTests), com arquivos inventados numa casa temporária.

use super::*;
use std::io::Write;

const T0: i64 = 1_792_501_200_000; // 2026-10-20T13:00:00Z

struct Casa {
    _pasta: tempfile::TempDir,
    home: String,
}

impl Casa {
    fn nova() -> Self {
        let pasta = tempfile::tempdir().unwrap();
        let home = para_a_tela(&fs::canonicalize(pasta.path()).unwrap());
        Casa { _pasta: pasta, home }
    }
    fn em(&self, p: &str) -> String {
        format!("{}/{p}", self.home)
    }
    fn gravar(&self, p: &str, linhas: &[String]) -> String {
        let caminho = self.em(p);
        fs::create_dir_all(do_sistema(&caminho).parent().unwrap()).unwrap();
        fs::write(do_sistema(&caminho), linhas.iter().map(|l| format!("{l}\n")).collect::<String>()).unwrap();
        caminho
    }
    fn somar(&self, p: &str, texto: &str) {
        fs::OpenOptions::new().append(true).open(do_sistema(&self.em(p))).unwrap().write_all(texto.as_bytes()).unwrap();
    }
    /// Lista e lê, levando o que já se sabia de cada arquivo.
    fn ler(&self, contas: &[String], antes: &[Leitura]) -> Lidas {
        let pedidos = listar(&self.home, contas, 0).arquivos.into_iter().map(|a| ParaLer { antes: antes.iter().find(|l| l.arquivo.caminho == a.caminho).cloned(), arquivo: a }).collect();
        ler(&self.home, contas, pedidos).unwrap()
    }
}

fn iso(seg: i64) -> String {
    let s = seg + 13 * 3600;
    format!("2026-10-20T{:02}:{:02}:{:02}.000Z", s / 3600, s / 60 % 60, s % 60)
}

fn resposta(seg: i64, id: &str, modelo: &str, saida: u64) -> String {
    format!(
        r#"{{"type":"assistant","timestamp":"{}","requestId":"r-{id}","message":{{"id":"{id}","model":"{modelo}","content":[{{"type":"text","text":"resposta secreta"}}],"usage":{{"input_tokens":10,"output_tokens":{saida},"cache_creation_input_tokens":3,"cache_read_input_tokens":7}}}}}}"#,
        iso(seg)
    )
}

fn do_claude() -> Vec<String> {
    vec![
        format!(r#"{{"type":"user","timestamp":"{}","cwd":"/b","sessionId":"s1","message":{{"role":"user","content":"a chave é segredo-de-exemplo"}}}}"#, iso(0)),
        resposta(60, "m1", "claude-opus-5-5", 100),
        resposta(60, "m1", "claude-opus-5-5", 100),
        format!(r#"{{"type":"user","timestamp":"{}","message":{{"role":"user","content":[{{"type":"tool_result","content":"\"type\":\"assistant\" citado"}}]}}}}"#, iso(61)),
        resposta(120, "m2", "modelo-novo", 5),
        r#"{"type":"ai-title","aiTitle":"Título que resume a conversa"}"#.into(),
        r#"{"type":"cost-state","totalCostUSD":12.5}"#.into(),
        "isto não é json".into(),
        format!(r#"{{"type":"attachment","timestamp":"{}","cwd":"/outra","message":"solta"}}"#, iso(480)),
    ]
}

#[test]
fn a_hora_do_registro() {
    assert_eq!(hora("1970-01-01T00:00:10.500Z"), Some(10_500));
    assert_eq!(hora("1970-01-01T01:00:00-03:00"), Some(4 * 3_600_000));
    assert_eq!(hora("1970-01-01T00:00:00+0100"), Some(-3_600_000));
    assert_eq!(hora("2026-10-20T13:00:00.000Z"), Some(T0));
    assert_eq!(hora("2024-02-29T00:00:00Z"), Some(1_709_164_800_000));
    assert_eq!(hora("2026-11-26T05:00:00.091120+00:00"), hora("2026-11-26T05:00:00.091Z"), "seis casas de fração");
    for torta in ["ontem", "2026-13-01T00:00:00Z", "", "2026-10-20T13:00:0", "ação-10-20T13:00:00"] {
        assert_eq!(hora(torta), None, "{torta}");
    }
}

#[test]
fn os_trechos_nao_dependem_da_ordem_de_chegada() {
    let horas = [0, 600, 1200, 5000, 5100, 1100, 300, 2399, 9000];
    let conta = |hs: Vec<i64>| {
        let mut t = Vec::new();
        hs.into_iter().for_each(|h| inserir(&mut t, h * 1000));
        t
    };
    let certo = vec![(0, 2_399_000), (5_000_000, 5_100_000), (9_000_000, 9_000_000)];
    assert_eq!(conta(horas.to_vec()), certo);
    assert_eq!(conta(horas.iter().rev().copied().collect()), certo);
    assert_eq!(conta(vec![0, 2400]).len(), 2);
    assert_eq!(conta(vec![0, 2400, 1200]), vec![(0, 2_400_000)], "uma hora no meio junta os dois vizinhos");
}

#[test]
fn do_claude_so_saem_as_horas_a_pasta_os_tokens_e_o_custo() {
    let c = Casa::nova();
    c.gravar(".claude/projects/-b/s1.jsonl", &do_claude());
    let lidas = c.ler(&[], &[]);
    assert!(lidas.falhas.is_empty());
    let s = &lidas.leituras[0].sessoes[0];
    assert_eq!((s.id.as_str(), s.pasta.as_str()), ("s1", "/b"));
    assert_eq!(s.trechos, vec![(T0, T0 + 480_000)]);
    assert_eq!(s.custo_gravado, Some(12.5));
    assert_eq!(s.modelos["claude-opus-5-5"], Soma { respostas: 1, entrada: 10, saida: 100, cache_escrito: 3, cache_lido: 7 }, "a mesma resposta em duas linhas conta uma vez");
    assert_eq!(s.modelos["modelo-novo"].respostas, 1);
    let tudo = serde_json::to_string(&lidas).unwrap();
    for texto in ["segredo-de-exemplo", "resposta secreta", "Título que resume", "citado", "isto não"] {
        assert!(!tudo.contains(texto), "saiu texto da conversa: {texto}");
    }
}

#[test]
fn campo_com_outra_forma_vale_como_nada() {
    let c = Casa::nova();
    c.gravar(
        ".claude/projects/-b/s1.jsonl",
        &[
            r#"{"type":"user","timestamp":1793143814655,"cwd":["x"],"requestId":{"a":1},"message":[1,{"b":2}],"totalCostUSD":"nada"}"#.into(),
            r#"{"type":"assistant","timestamp":"2026-10-20T13:00:00Z","requestId":null,"message":{"id":7,"model":"claude-opus-5","usage":{"input_tokens":5}}}"#.into(),
            r#"{"type":"assistant","timestamp":"2026-10-20T13:00:00Z","requestId":"r","message":{"model":"<synthetic>","usage":{"input_tokens":5}}}"#.into(),
            r#"{"type":"assistant","timestamp":"2026-10-20T13:01:00Z","requestId":"r","message":{"id":"m\u0031","model":"claude-opus-5","usage":{"input_tokens":5,"output_tokens":null}}}"#.into(),
        ],
    );
    let l = c.ler(&[], &[]);
    let s = &l.leituras[0].sessoes[0];
    assert_eq!(s.trechos, vec![(T0, T0 + 60_000)], "hora em número fica de fora");
    assert_eq!((s.pasta.as_str(), s.custo_gravado), ("", None));
    assert_eq!(s.modelos.len(), 1);
    assert_eq!(s.modelos["claude-opus-5"], Soma { respostas: 1, entrada: 5, ..Default::default() }, "sem id e sem pedido não entra");
}

#[test]
fn a_leitura_aos_pedacos_bate_com_a_inteira() {
    let c = Casa::nova();
    let linhas = do_claude();
    let p = ".claude/projects/-b/s1.jsonl";
    c.gravar(p, &linhas[..2]);
    let primeira = c.ler(&[], &[]).leituras;
    let resto: String = linhas[2..].iter().map(|l| format!("{l}\n")).collect();
    c.somar(p, &resto[..30]);
    let meio = c.ler(&[], &primeira).leituras;
    assert_eq!((meio[0].lido, &meio[0].sessoes), (primeira[0].lido, &primeira[0].sessoes), "a linha pela metade fica para depois");
    c.somar(p, &resto[30..]);
    let fim = c.ler(&[], &meio).leituras;
    assert_eq!(fim, c.ler(&[], &[]).leituras);
    assert_eq!(fim[0].lido, fim[0].arquivo.tamanho);
}

#[test]
fn o_arquivo_trocado_volta_do_zero() {
    let c = Casa::nova();
    let p = ".claude/projects/-b/s1.jsonl";
    c.gravar(p, &do_claude());
    let antes = c.ler(&[], &[]).leituras;
    c.gravar(p, &[resposta(0, "outra", "claude-opus-5", 1)]);
    let menor = c.ler(&[], &antes).leituras;
    assert_eq!(menor[0].sessoes[0].custo_gravado, None, "ficou menor");
    let mut maior = vec![resposta(9, "x", "claude-opus-5", 1)];
    maior.extend(do_claude());
    maior.extend(do_claude());
    c.gravar(p, &maior);
    let outro = c.ler(&[], &antes).leituras;
    assert_eq!(outro, c.ler(&[], &[]).leituras, "maior, mas com outro começo");
}

#[test]
fn do_codex_vem_a_pasta_e_as_horas() {
    let c = Casa::nova();
    c.gravar(
        ".codex/sessions/2026/10/20/rollout-a.jsonl",
        &[
            format!(r#"{{"timestamp":"{}","type":"session_meta","payload":{{"cwd":"/b","instructions":"texto longo"}}}}"#, iso(0)),
            format!(r#"{{"timestamp":"{}","type":"response_item","payload":{{"type":"message","role":"user","cwd":"/nao","content":[{{"text":"confere o pedido"}}]}}}}"#, iso(600)),
        ],
    );
    let l = c.ler(&[], &[]);
    let s = &l.leituras[0].sessoes[0];
    assert_eq!((s.id.as_str(), s.pasta.as_str()), ("rollout-a", "/b"));
    assert_eq!(s.trechos, vec![(T0, T0 + 600_000)]);
    assert!(s.modelos.is_empty() && !serde_json::to_string(&l).unwrap().contains("confere"));
}

#[test]
fn do_agy_um_arquivo_com_varias_conversas() {
    let c = Casa::nova();
    let ms = |s: i64| T0 + s * 1000;
    c.gravar(
        ".gemini/antigravity-cli/history.jsonl",
        &[
            format!(r#"{{"display":"mexe na vitrine","timestamp":{},"workspace":"/b","conversationId":"c1"}}"#, ms(0)),
            format!(r#"{{"display":"e no caderno","timestamp":"{}","workspace":"/b","conversationId":"c1"}}"#, ms(600)),
            format!(r#"{{"display":"/clear","timestamp":{},"type":"slash_command","conversationId":"c1"}}"#, ms(700)),
            format!(r#"{{"display":"outra","timestamp":{},"conversationId":"c2"}}"#, ms(5000)),
        ],
    );
    let l = c.ler(&[], &[]);
    let s = &l.leituras[0].sessoes;
    assert_eq!(s.iter().map(|s| (s.id.as_str(), s.trechos.clone())).collect::<Vec<_>>(), vec![("c1", vec![(ms(0), ms(600))]), ("c2", vec![(ms(5000), ms(5000))])]);
    assert!(!serde_json::to_string(&l).unwrap().contains("vitrine"));
}

#[test]
fn as_conversas_divididas_entre_contas_contam_uma_vez() {
    let c = Casa::nova();
    c.gravar(".claude/projects/-b/s1.jsonl", &do_claude());
    c.gravar(".claude-contas/propria/projects/-b/s2.jsonl", &do_claude());
    fs::create_dir_all(do_sistema(&c.em(".claude-contas/atelie"))).unwrap();
    #[cfg(unix)]
    std::os::unix::fs::symlink(c.em(".claude/projects"), c.em(".claude-contas/atelie/projects")).unwrap();
    let contas = [c.em(".claude-contas/atelie"), c.em(".claude-contas/propria"), c.em(".claude-contas/nao-existe"), "torta".to_string()];
    let mut nomes: Vec<_> = c.ler(&contas, &[]).leituras.iter().map(|l| l.sessoes[0].id.clone()).collect();
    nomes.sort();
    assert_eq!(nomes, ["s1", "s2"]);
}

#[test]
fn so_o_periodo_e_so_os_registros() {
    let c = Casa::nova();
    let p = c.gravar(".claude/projects/-b/s1.jsonl", &do_claude());
    c.gravar(".claude/projects/-b/s1/subagents/x.jsonl", &do_claude());
    c.gravar(".claude/projects/-b/nota.txt", &do_claude());
    c.gravar(".claude/projects/solto.jsonl", &do_claude());
    fs::write(do_sistema(&c.em(".claude/projects/-b/vazio.jsonl")), "").unwrap();
    let lista = listar(&c.home, &[], 0);
    assert_eq!(lista.arquivos.iter().map(|a| a.caminho.as_str()).collect::<Vec<_>>(), [p.as_str()]);
    assert!(listar(&c.home, &[], lista.arquivos[0].mudou_em + 1).arquivos.is_empty());
    assert_eq!(listar(&c.home, &[], lista.arquivos[0].mudou_em).arquivos.len(), 1);
}

#[test]
fn o_que_nao_abre_e_dito_e_nao_segura_os_outros() {
    let c = Casa::nova();
    c.gravar(".claude/projects/-b/bom.jsonl", &do_claude());
    let ruim = c.gravar(".claude/projects/-b/ruim.jsonl", &["segredo solto que não é json".into(), "outra linha".into()]);
    let l = c.ler(&[], &[]);
    assert_eq!(l.leituras.len(), 1);
    assert_eq!(l.falhas, vec![Falha { caminho: ruim, motivo: "não está no formato que o app conhece".into() }]);
    // Sumiu entre listar e ler: não é falha.
    let lista = listar(&c.home, &[], 0).arquivos;
    fs::remove_dir_all(do_sistema(&c.em(".claude/projects/-b"))).unwrap();
    let nada = ler(&c.home, &[], lista.into_iter().map(|arquivo| ParaLer { arquivo, antes: None }).collect()).unwrap();
    assert!(nada.leituras.is_empty() && nada.falhas.is_empty());
}

#[cfg(unix)]
#[test]
fn sem_permissao_e_atalho_para_fora() {
    use std::os::unix::fs::{symlink, PermissionsExt};
    let c = Casa::nova();
    let fechado = c.gravar(".claude/projects/-b/fechado.jsonl", &do_claude());
    fs::set_permissions(&fechado, fs::Permissions::from_mode(0o000)).unwrap();
    // O root lê tudo: a prova só vale para quem não é.
    if File::open(&fechado).is_err() {
        assert_eq!(c.ler(&[], &[]).falhas, vec![Falha { caminho: fechado.clone(), motivo: "sem permissão para ler".into() }]);
    }
    fs::remove_file(&fechado).unwrap();
    // Um atalho no lugar do registro nem entra na lista; trocado depois dela, a leitura recusa.
    let certo = c.gravar(".claude/projects/-b/s1.jsonl", &do_claude());
    let lista = listar(&c.home, &[], 0).arquivos;
    let fora = c.gravar("outra/pasta.jsonl", &do_claude());
    fs::remove_file(&certo).unwrap();
    symlink(&fora, &certo).unwrap();
    assert!(listar(&c.home, &[], 0).arquivos.is_empty());
    let r = ler(&c.home, &[], lista.into_iter().map(|arquivo| ParaLer { arquivo, antes: None }).collect()).unwrap();
    assert_eq!((r.leituras.len(), r.falhas[0].motivo.as_str()), (0, "leva para fora da pasta"));
}

#[test]
fn nao_le_o_que_nao_e_registro() {
    let c = Casa::nova();
    c.gravar(".claude/projects/-b/s1.jsonl", &do_claude());
    let bom = listar(&c.home, &[], 0).arquivos.remove(0);
    let tentar = |raiz: String, caminho: String| ler(&c.home, &[], vec![ParaLer { arquivo: Arquivo { raiz, caminho, ..bom.clone() }, antes: None }]);
    c.gravar("notas/a.jsonl", &do_claude());
    assert!(tentar(c.em("notas"), c.em("notas/a.jsonl")).is_err());
    assert!(tentar(bom.raiz.clone(), c.em(".claude/projects/-b/.credentials.json")).is_err());
    let r = tentar(bom.raiz.clone(), c.em("notas/a.jsonl")).unwrap();
    assert_eq!(r.falhas[0].motivo, "leva para fora da pasta");
}

#[test]
fn a_linha_enorme_e_pulada_sem_perder_as_outras() {
    let mut dados = vec![b'x'; LIMITE_DA_LINHA as usize + 10];
    dados.extend(b"\n{}\nmeia");
    let (mut r, mut l) = (io::Cursor::new(dados), Vec::new());
    assert_eq!(proxima(&mut r, &mut l).unwrap(), LIMITE_DA_LINHA + 11);
    assert!(l.is_empty());
    assert_eq!((proxima(&mut r, &mut l).unwrap(), l.as_slice()), (3, &b"{}\n"[..]));
    assert_eq!(proxima(&mut r, &mut l).unwrap(), 0);
}

fn estado(login: Option<&str>, dono: &str, resto: &str) -> String {
    let oauth = login.map(|l| format!(r#""oauthAccount":{{"accountUuid":"{l}","emailAddress":"lia@exemplo.invalid"}},"#)).unwrap_or_default();
    format!(r#"{{{oauth}"projects":{{"/b":{{"history":["segredo"]}}}},"cachedUsageUtilization":{{"fetchedAtMs":1795645119242,"accountUuid":"{dono}","utilization":{{{resto}}}}}}}"#)
}

#[test]
fn o_uso_de_cada_conta_vem_do_arquivo_dela() {
    let c = Casa::nova();
    c.gravar(".claude/.claude.json", &[r#"{"userID":"ensaio"}"#.into()]);
    c.gravar(".claude.json", &[estado(Some("conta-a"), "conta-a", r#""five_hour":null,"seven_day":{"utilization":82,"resets_at":"2026-11-26T05:00:00.091120+00:00"}"#)]);
    c.gravar(".claude-contas/b/.claude.json", &[estado(Some("conta-a"), "conta-b", r#""five_hour":{"utilization":20,"resets_at":null},"seven_day":null,"limits":[{"kind":"weekly_scoped","percent":12},{"kind":"weekly_all","percent":64}]"#)]);
    c.gravar(".claude-contas/meia/.claude.json", &[r#"{"oauthAccount":{"acc"#.into()]);
    let contas = ["b", "meia", "nova"].map(|n| c.em(&format!(".claude-contas/{n}")));
    let u = uso(&c.home, &contas).claude;
    let a = u[0].limites.as_ref().unwrap();
    assert_eq!((a.lido_em, a.cinco_horas.clone()), (1_795_645_119_242, None), "a janela nula fica de fora, sem inventar 0%");
    assert_eq!(a.semana, Some(Janela { usado: 82.0, renova_em: hora("2026-11-26T05:00:00.091Z") }));
    assert_eq!(a.login, u[0].login);
    let b = u[1].limites.as_ref().unwrap();
    assert_eq!(b.semana.as_ref().unwrap().usado, 64.0, "a semana de todos os modelos, da lista");
    assert_eq!(b.cinco_horas.as_ref().unwrap().usado, 20.0);
    assert_eq!(u[1].login, u[0].login, "o mesmo login em duas pastas");
    assert_ne!(b.login, u[1].login, "o número é de outro login");
    assert!(u[2].ilegivel && u[2].login.is_none());
    assert_eq!(u[3], UsoDaConta { pasta: contas[2].clone(), ..Default::default() }, "nunca entrou");
    let tudo = serde_json::to_string(&u).unwrap();
    for x in ["conta-a", "conta-b", "exemplo.invalid", "segredo"] {
        assert!(!tudo.contains(x), "saiu {x}");
    }
}

#[test]
fn o_limite_do_codex_vem_da_resposta_mais_nova() {
    let c = Casa::nova();
    assert_eq!(uso(&c.home, &[]).codex, None);
    let conta = |pct: u32| format!(r#"{{"timestamp":"{}","type":"event_msg","payload":{{"type":"token_count","rate_limits":{{"primary":{{"used_percent":{pct}.0,"window_minutes":10080,"resets_at":1795803737}},"secondary":null}}}}}}"#, iso(0));
    let enchimento = format!(r#"{{"type":"event_msg","payload":{{"type":"x","t":"{}"}}}}"#, "a".repeat(FIM_DO_CODEX as usize));
    c.gravar(".codex/sessions/2026/10/20/rollout-a.jsonl", &[conta(3), enchimento, conta(6), r#"{"type":"response_item","payload":{"type":"message"}}"#.into()]);
    let l = uso(&c.home, &[]).codex.unwrap();
    assert_eq!((l.lido_em, l.cinco_horas), (T0, None));
    assert_eq!(l.semana, Some(Janela { usado: 6.0, renova_em: Some(1_795_803_737_000) }));
    let duas = limite_do_codex(br#"{"timestamp":"2026-11-22T00:25:13Z","payload":{"type":"token_count","rate_limits":{"primary":{"used_percent":30,"window_minutes":300,"resets_at":1},"secondary":{"used_percent":12,"window_minutes":10080,"resets_at":2}}}}"#).unwrap();
    assert_eq!((duas.cinco_horas.unwrap().usado, duas.semana.unwrap().usado), (30.0, 12.0));
}

/// Quanto custa a primeira leitura e a de sempre, com muitos arquivos grandes inventados:
/// `cargo test --release -p maos-comum medida_da_leitura -- --ignored --nocapture`.
#[test]
#[ignore = "mede; roda à mão"]
fn medida_da_leitura() {
    let (arquivos, mb) = (300, 6);
    let c = Casa::nova();
    let texto = r#"a \"resposta\" que ninguém lê\n\tcom { \"type\": \"assistant\" }\n"#.repeat(40);
    let bloco: String = (0..200)
        .map(|i| match i % 4 {
            0 => resposta(i, &format!("m{i}"), "claude-opus-5-6", 900).replace("resposta secreta", &texto) + "\n",
            1 => format!("{{\"type\":\"user\",\"timestamp\":\"{}\",\"cwd\":\"/b\",\"message\":{{\"role\":\"user\",\"content\":[{{\"type\":\"tool_result\",\"content\":\"{}\"}}]}}}}\n", iso(i), texto.repeat(8)),
            _ => format!("{{\"type\":\"user\",\"timestamp\":\"{}\",\"cwd\":\"/b\",\"message\":{{\"role\":\"user\",\"content\":\"{texto}\"}}}}\n", iso(i)),
        })
        .collect();
    let gravar = |p: String, bytes: usize| {
        let caminho = do_sistema(&c.em(&p));
        fs::create_dir_all(caminho.parent().unwrap()).unwrap();
        let mut f = File::create(caminho).unwrap();
        (0..bytes.div_ceil(bloco.len())).for_each(|_| f.write_all(bloco.as_bytes()).unwrap());
    };
    (0..arquivos).for_each(|i| gravar(format!(".claude/projects/-p{}/s{i}.jsonl", i % 20), mb << 20));
    gravar(".claude/projects/-p0/enorme.jsonl".into(), 500 << 20);
    let contar = |nome: &str, antes: &[Leitura]| {
        let t = std::time::Instant::now();
        let lista = listar(&c.home, &[], 0).arquivos;
        let listou = t.elapsed();
        let mudou: Vec<_> = lista.into_iter().filter(|a| !antes.iter().any(|l| l.arquivo == *a)).collect();
        let total: u64 = mudou.iter().map(|a| a.tamanho).sum();
        let n = mudou.len();
        let lidas = ler(&c.home, &[], mudou.into_iter().map(|arquivo| ParaLer { antes: antes.iter().find(|l| l.arquivo.caminho == arquivo.caminho).cloned(), arquivo }).collect()).unwrap();
        println!("{nome}: {n} arquivos, {} MB; listar {listou:?}, tudo {:?}; resumo de {} KB", total >> 20, t.elapsed(), serde_json::to_string(&lidas).unwrap().len() >> 10);
        lidas.leituras
    };
    let primeira = contar("primeira leitura", &[]);
    assert_eq!(primeira.len(), arquivos + 1);
    assert!(contar("nada mudou", &primeira).is_empty());
    c.somar(".claude/projects/-p0/enorme.jsonl", &format!("{}\n", resposta(300, "nova", "claude-opus-5-6", 5)));
    assert_eq!(contar("uma linha a mais no enorme", &primeira).len(), 1);
}
