//! A mão do host do lado do Rust. No Linux fora do Flatpak e no Windows ela roda
//! dentro do app; no Flatpak, o app chama o ajudante no sistema (caminho B da spec
//! 8.2). A tela fala o mesmo protocolo nos dois. Com `--ensaio`, `--autoteste` ou
//! noutro sistema, a tela usa a mão de ensaio.

#[cfg(target_os = "linux")]
mod flatpak;

use std::sync::{Arc, Mutex};

use serde_json::Value;
use tauri::ipc::Channel;
use tauri::State;

#[cfg(any(target_os = "linux", windows))]
mod ligada {
    use super::*;
    #[cfg(target_os = "linux")]
    use maos_host::{ajudante::Cliente, protocolo::Evento, servidor::Servidor, sistema::Linux as Aqui};
    #[cfg(windows)]
    use maos_windows::{protocolo::Evento, servidor::Servidor, sistema::Windows as Aqui};

    pub enum Mao {
        Direta(Servidor<Aqui>),
        #[cfg(target_os = "linux")]
        Ajudante(Cliente),
    }

    type Canal = Arc<Mutex<Option<Channel<Value>>>>;

    #[derive(Default)]
    pub struct Estado {
        canal: Canal,
        mao: Mutex<Option<Arc<Mao>>>,
    }

    impl Estado {
        /// A tela liga o canal dos eventos. Uma tela nova (recarregada) não conhece os
        /// terminais da anterior: eles fecham.
        pub fn ligar(&self, canal: Channel<Value>) -> Result<Value, String> {
            let mut mao = self.mao.lock().unwrap();
            if let Some(Mao::Direta(s)) = mao.as_deref() {
                s.soltar_tudo();
            }
            *self.canal.lock().unwrap() = Some(canal);
            let nova = Arc::new(self.abrir()?);
            *mao = Some(nova.clone());
            drop(mao);
            nova.pedir(serde_json::json!({ "op": "lugar" }))
        }

        fn abrir(&self) -> Result<Mao, String> {
            let canal = self.canal.clone();
            let emitir = move |e: Evento| {
                if let (Some(c), Ok(v)) = (canal.lock().unwrap().as_ref(), serde_json::to_value(&e)) {
                    let _ = c.send(v);
                }
            };
            #[cfg(target_os = "linux")]
            if super::flatpak::dentro() {
                return super::flatpak::abrir(emitir).map(Mao::Ajudante);
            }
            Ok(Mao::Direta(Servidor::novo(Aqui::default(), emitir)))
        }

        pub fn mao(&self) -> Result<Arc<Mao>, String> {
            self.mao.lock().unwrap().clone().ok_or_else(|| "a mão do host ainda não abriu".to_string())
        }
    }

    impl Mao {
        pub fn pedir(&self, pedido: Value) -> Result<Value, String> {
            match self {
                Mao::Direta(s) => s.pedir(pedido),
                #[cfg(target_os = "linux")]
                Mao::Ajudante(c) => c.pedir(pedido),
            }
        }
    }
}

#[cfg(not(any(target_os = "linux", windows)))]
mod ligada {
    use super::*;

    #[derive(Default)]
    pub struct Estado;
    pub struct Mao;

    impl Estado {
        pub fn ligar(&self, _: Channel<Value>) -> Result<Value, String> {
            Err("este sistema só tem a mão de ensaio".into())
        }
        pub fn mao(&self) -> Result<Arc<Mao>, String> {
            Err("este sistema só tem a mão de ensaio".into())
        }
    }

    impl Mao {
        pub fn pedir(&self, _: Value) -> Result<Value, String> {
            Err("este sistema só tem a mão de ensaio".into())
        }
    }
}

pub use ligada::Estado;

/// Qual mão vale, pelos argumentos e pelo lugar em que o app roda.
pub fn qual(ensaio: bool, flatpak: bool, tem_mao: bool) -> &'static str {
    match (ensaio || !tem_mao, flatpak) {
        (true, _) => "ensaio",
        (false, true) => "ajudante",
        (false, false) => "direta",
    }
}

/// Qual mão este app traz: a tela usa a de ensaio só quando a resposta é essa.
#[tauri::command]
pub fn tipo_da_mao() -> &'static str {
    let ensaio = ["--ensaio", "--autoteste"].iter().any(|a| crate::tem_argumento(std::env::args(), a));
    qual(ensaio, std::env::var_os("FLATPAK_ID").is_some(), cfg!(any(target_os = "linux", windows)))
}

/// Abre a mão e liga os eventos dela à tela. Devolve o lugar (casa, shell, notas).
#[tauri::command]
pub async fn mao_ligar(estado: State<'_, Arc<Estado>>, canal: Channel<Value>) -> Result<Value, String> {
    let estado = estado.inner().clone();
    tauri::async_runtime::spawn_blocking(move || estado.ligar(canal)).await.map_err(|e| e.to_string())?
}

/// Um pedido do protocolo. Sempre fora da linha da janela: um git demorado não a congela.
#[tauri::command]
pub async fn mao_pedir(estado: State<'_, Arc<Estado>>, pedido: Value) -> Result<Value, String> {
    let mao = estado.mao()?;
    tauri::async_runtime::spawn_blocking(move || mao.pedir(pedido)).await.map_err(|e| e.to_string())?
}

#[cfg(test)]
mod testes {
    use super::*;

    #[test]
    fn a_mao_de_verdade_e_a_padrao() {
        assert_eq!(qual(false, false, true), "direta");
        assert_eq!(qual(false, true, true), "ajudante");
        assert_eq!(qual(true, true, true), "ensaio");
        assert_eq!(qual(false, false, false), "ensaio");
    }
}
