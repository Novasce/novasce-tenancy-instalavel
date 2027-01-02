//! O protocolo entre a tela e as mãos. Pela tubulação do ajudante vai um JSON
//! por linha: o pedido `{"n":1,"op":"tabela"}` volta como `{"n":1,"ok":...}` ou
//! `{"n":1,"erro":"..."}`; o evento não tem `n` (`{"evento":"dados",...}`).

use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};

use crate::registros::ParaLer;

/// Sobe quando um pedido ou um evento muda de forma, ou quando nasce um pedido.
/// O app só usa um ajudante que responda o mesmo número (o da imagem do sistema
/// pode estar atrás).
pub const PROTOCOLO: u32 = 8;

/// A marca que o app põe em toda sessão. Do ambiente só ela é lida.
pub const MARCA: &str = "TENANCY_SESSAO";

#[derive(Debug, Clone, PartialEq, Deserialize)]
pub struct PedidoDeTerminal {
    pub programa: String,
    #[serde(default)]
    pub args: Vec<String>,
    pub pasta: String,
    #[serde(default)]
    pub ambiente: BTreeMap<String, String>,
    /// Nomes que saem do ambiente; terminado em `*` vale como prefixo.
    #[serde(default)]
    pub tirar: Vec<String>,
    pub colunas: u16,
    pub linhas: u16,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
pub struct Alvo {
    pub pid: i32,
    pub inicio: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum Sinal {
    #[serde(rename = "HUP")]
    Hup,
    #[serde(rename = "TERM")]
    Term,
    #[serde(rename = "KILL")]
    Kill,
}

/// Um valor que não pode cair num log: o `Debug` não o mostra.
#[derive(Clone, PartialEq, Deserialize)]
#[serde(transparent)]
pub struct Segredo(pub String);

impl std::fmt::Debug for Segredo {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str("Segredo(…)")
    }
}

#[derive(Debug, Clone, PartialEq, Deserialize)]
#[serde(tag = "op", rename_all = "kebab-case")]
pub enum Pedido {
    /// Onde a mão está: protocolo, sistema, casa, shell e as pastas da pessoa.
    Lugar,
    Abrir(PedidoDeTerminal),
    Escrever { id: String, dados: String },
    Redimensionar { id: String, colunas: u16, linhas: u16 },
    /// A tela desenhou estes bytes: a leitura do terminal pode seguir.
    Recebi { id: String, bytes: usize },
    Tabela,
    Sinal { alvos: Vec<Alvo>, sinal: Sinal },
    SinalAoGrupo { lider: Alvo, sinal: Sinal },
    DoApp,
    /// Encerrar as sessões pela árvore do sistema (o Job Object do Windows).
    /// No Linux quem decide é a tela, pelos sinais (casos CP-PRC).
    Encerrar { ids: Vec<String> },
    Git { pasta: String, args: Vec<String> },
    Cli { cli: String, args: Vec<String> },
    /// Os repositórios de `<pasta>/repos`.
    Repos { pasta: String },
    Listar { caminho: String },
    Existe { caminho: String },
    /// O caminho sem atalhos, para comparar pastas. Nunca para decidir o que se lê ou grava.
    CaminhoReal { caminho: String },
    // Todo pedido que lê ou muda um arquivo leva a raiz autorizada, conferida no
    // que está aberto (ver `dentro`). Não existe pedido desses sem raiz.
    LerDentro { raiz: String, caminho: String },
    /// Troca o arquivo só se o texto dele ainda é `antes` (sem ele, só cria).
    TrocarDentro { raiz: String, caminho: String, antes: Option<String>, depois: String },
    ApagarDentro { raiz: String, caminho: String },
    MoverDentro { raiz: String, origem: String, destino: String },
    // As Notas (ver `notas`): só leem. `pular` são as pastas que a pessoa tirou do índice.
    NotasListar { raiz: String, pular: Vec<String> },
    NotasBuscar { raiz: String, pular: Vec<String>, termo: String, limite: usize },
    NotasLer { raiz: String, caminhos: Vec<String> },
    /// Mostra a pasta no gerenciador de arquivos do sistema. Só pasta: arquivo abriria um programa.
    AbrirPasta { raiz: String, caminho: String },
    /// A pasta de uma conta do Claude, relativa à casa: criar e ligar o que falta (ver `conta`).
    PrepararConta { pasta: String },
    // O Relatório (ver `registros`): só os campos da conta, nunca o texto das conversas.
    // `contas` são as pastas das outras contas do Claude; a de sempre vai sozinha.
    /// Os registros em que se mexeu de `desde` (milissegundos) em diante.
    RegistrosListar { contas: Vec<String>, desde: i64 },
    /// O resumo de cada um, de onde a leitura anterior parou.
    RegistrosLer { contas: Vec<String>, arquivos: Vec<ParaLer> },
    /// Quanto do limite de cada conta já foi.
    UsoDasContas { contas: Vec<String> },
    // A chave de acesso da conta, no cofre do sistema. Só a do app: não existe
    // pedido que leia outra conta do cofre (o login do Novasce OS fica fora).
    CofreLer,
    CofreGravar { valor: Segredo },
    CofreApagar,
    // O token deste computador no Tenancy, que só existe com a aprovação de longe ligada. Outra
    // conta do cofre, com pedidos próprios: nenhum deles lê nem troca a chave de acesso.
    CofreDaMaquinaLer,
    CofreDaMaquinaGravar { valor: Segredo },
    CofreDaMaquinaApagar,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(tag = "evento", rename_all = "kebab-case")]
pub enum Evento {
    Dados { id: String, texto: String, bytes: usize },
    Saiu { id: String, codigo: u32 },
    /// O ajudante caiu: nenhuma sessão segue ligada a ele.
    MaoCaiu { motivo: String },
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Aberto {
    pub id: String,
    pub pid: i32,
    pub inicio: String,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Processo {
    pub pid: i32,
    pub ppid: i32,
    pub pgid: i32,
    pub sid: i32,
    /// A identidade do processo, junto com o pid. Só se compara, nunca se lê.
    pub inicio: String,
    /// Quando começou, em milissegundos desde 1970, para o "há 1 h".
    #[serde(skip_serializing_if = "Option::is_none")]
    pub comecou_em: Option<i64>,
    pub argv: Vec<String>,
    /// Só a marca da sessão; o resto do ambiente nunca sai daqui.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub marca: Option<String>,
    /// Memória própria em MB, só de quem tem a marca (a conta é cara).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub mb: Option<f64>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub enum Recusa {
    /// O pid não existe mais.
    Saiu,
    /// O pid existe com outro início: foi reaproveitado.
    OutroProcesso,
    /// Pid 0, 1, negativo ou do próprio app: nunca.
    Proibido,
    Falhou(i32),
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct DoApp {
    pub pid: i32,
    pub pgid: i32,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Encerramento {
    pub id: String,
    /// Passou do prazo e a árvore foi encerrada à força.
    pub forcou: bool,
    pub sobraram: u32,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Lugar {
    pub protocolo: u32,
    /// `linux` ou `windows`.
    pub sistema: &'static str,
    pub home: String,
    pub shell: String,
    pub brain: String,
    pub espacos: Vec<String>,
}

#[cfg(test)]
mod testes {
    use super::*;

    #[test]
    fn a_chave_de_acesso_nao_aparece_no_debug_nem_no_erro() {
        let p: Pedido = serde_json::from_value(serde_json::json!({ "op": "cofre-gravar", "valor": "chave-de-exemplo" })).unwrap();
        assert_eq!(p, Pedido::CofreGravar { valor: Segredo("chave-de-exemplo".into()) });
        assert!(!format!("{p:?}").contains("chave-de-exemplo"));
        let m: Pedido = serde_json::from_value(serde_json::json!({ "op": "cofre-da-maquina-gravar", "valor": "chave-de-exemplo" })).unwrap();
        assert_eq!(m, Pedido::CofreDaMaquinaGravar { valor: Segredo("chave-de-exemplo".into()) });
        assert!(!format!("{m:?}").contains("chave-de-exemplo"));
        for torto in [serde_json::json!({ "op": "cofre-gravar", "valor": ["chave-de-exemplo"] }), serde_json::json!({ "op": "cofre", "valor": "chave-de-exemplo" })] {
            let e = serde_json::from_value::<Pedido>(torto).unwrap_err().to_string();
            assert!(!e.contains("chave-de-exemplo"), "{e}");
        }
    }
}
