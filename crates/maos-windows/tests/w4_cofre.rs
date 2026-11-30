//! W4 (spec v0.2, seção 7): gravar e ler o token e uma senha de e-mail no Gerenciador de Credenciais, sem o valor
//! aparecer em log.
#![cfg(windows)]

use std::process::Command;
use std::time::{SystemTime, UNIX_EPOCH};

use maos_windows::cofre;

fn valor_de_teste(nome: &str) -> String {
    let n = SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_nanos();
    format!("{nome}-{n:x}-valor-que-nao-pode-sair")
}

fn lista_do_windows() -> String {
    let o = Command::new("cmdkey").arg("/list").output().expect("cmdkey");
    String::from_utf8_lossy(&o.stdout).into_owned()
}

#[test]
fn w4_token_e_senha_de_email_no_gerenciador_de_credenciais() {
    let servico = format!("novasce-teste-ci-{}", std::process::id());
    let token = valor_de_teste("token");
    let senha = valor_de_teste("senha");
    let caixa = "email:lia@exemplo.invalid";

    assert_eq!(cofre::presenca(&servico, cofre::CONTA), "sem login");
    cofre::gravar(&servico, cofre::CONTA, &token).expect("gravar o token");
    cofre::gravar(&servico, caixa, &senha).expect("gravar a senha");

    assert_eq!(cofre::ler(&servico, cofre::CONTA).unwrap().map(|s| s.expor().to_string()), Some(token.clone()));
    assert_eq!(cofre::ler(&servico, caixa).unwrap().map(|s| s.expor().to_string()), Some(senha.clone()));
    assert_eq!(cofre::presenca(&servico, cofre::CONTA), "login no cofre");

    // O Windows mostra o nome da credencial, nunca o valor.
    let lista = lista_do_windows();
    assert!(lista.contains(&servico), "a credencial não apareceu no cmdkey");
    assert!(!lista.contains(&token) && !lista.contains(&senha), "o valor apareceu no cmdkey");
    println!("W4: duas credenciais gravadas e lidas em {servico}; o cmdkey mostra o nome e não o valor");

    assert!(cofre::apagar(&servico, cofre::CONTA).unwrap());
    assert!(cofre::apagar(&servico, caixa).unwrap());
    assert!(cofre::ler(&servico, cofre::CONTA).unwrap().is_none());
    assert!(!cofre::apagar(&servico, caixa).unwrap());
    assert!(!lista_do_windows().contains(&servico));
}
