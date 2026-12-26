//! A saída do terminal chega em pedaços que cortam letra no meio. Aqui o resto
//! de um caractere espera o próximo pedaço; byte inválido vira `U+FFFD`.

#[derive(Default)]
pub struct Decodificador {
    resto: Vec<u8>,
}

impl Decodificador {
    pub fn ler(&mut self, pedaco: &[u8]) -> String {
        self.resto.extend_from_slice(pedaco);
        let bytes = std::mem::take(&mut self.resto);
        let mut fim = String::with_capacity(bytes.len());
        let mut aqui = &bytes[..];
        while !aqui.is_empty() {
            match std::str::from_utf8(aqui) {
                Ok(s) => {
                    fim.push_str(s);
                    break;
                }
                Err(e) => {
                    let (bom, depois) = aqui.split_at(e.valid_up_to());
                    fim.push_str(std::str::from_utf8(bom).unwrap_or_default());
                    match e.error_len() {
                        // Caractere incompleto no fim: espera o resto dele.
                        None => {
                            self.resto = depois.to_vec();
                            break;
                        }
                        Some(n) => {
                            fim.push('\u{fffd}');
                            aqui = &depois[n..];
                        }
                    }
                }
            }
        }
        fim
    }

    /// O que sobrou quando a saída acaba.
    pub fn terminar(&mut self) -> String {
        String::from_utf8_lossy(&std::mem::take(&mut self.resto)).into_owned()
    }
}

#[cfg(test)]
mod testes {
    use super::*;

    #[test]
    fn letra_cortada_no_meio_espera_o_resto() {
        let bytes = "Ateliê ❯".as_bytes();
        for corte in 0..=bytes.len() {
            let mut d = Decodificador::default();
            let texto = d.ler(&bytes[..corte]) + &d.ler(&bytes[corte..]) + &d.terminar();
            assert_eq!(texto, "Ateliê ❯", "corte em {corte}");
        }
    }

    #[test]
    fn byte_invalido_nao_trava() {
        let mut d = Decodificador::default();
        assert_eq!(d.ler(b"a\xffb"), "a\u{fffd}b");
        assert_eq!(d.ler(b"\xc3"), "");
        assert_eq!(d.terminar(), "\u{fffd}");
    }
}
