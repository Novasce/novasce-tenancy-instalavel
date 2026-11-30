//! W7, a parte do CI (spec v0.2, seção 7): pasta com espaço e acento e caminho acima de 260 caracteres. O perfil com
//! espaço e acento entra no roteiro do W1 (a conta padrão criada no CI); o OneDrive fica para a pessoa.
#![cfg(windows)]

use std::fs;
use std::path::PathBuf;
use std::process::Command;

fn base(nome: &str) -> PathBuf {
    let b = std::env::temp_dir().join(format!("{nome} {}", std::process::id())).join("Área de exemplo com espaço");
    let _ = fs::remove_dir_all(&b);
    fs::create_dir_all(&b).unwrap();
    b
}

#[test]
fn w7_nota_em_pasta_com_espaco_e_acento() {
    let b = base("w7 acento");
    let nota = b.join("Referência da semana.md");
    fs::write(&nota, "# Referência da semana\r\n\r\nPeça de exemplo.\r\n").unwrap();
    assert_eq!(fs::read_to_string(&nota).unwrap(), "# Referência da semana\r\n\r\nPeça de exemplo.\r\n");
    let nova = b.join("Referência da semana 43.md");
    fs::rename(&nota, &nova).unwrap();
    let nomes: Vec<String> = fs::read_dir(&b).unwrap().map(|e| e.unwrap().file_name().to_string_lossy().into_owned()).collect();
    assert_eq!(nomes, vec!["Referência da semana 43.md".to_string()]);
    // Um programa aberto nessa pasta vê o caminho inteiro, com o acento.
    let o = Command::new("powershell")
        .args(["-NoProfile", "-Command", "[Console]::OutputEncoding=[Text.Encoding]::UTF8; (Get-Location).Path"])
        .current_dir(&b)
        .output()
        .unwrap();
    let visto = String::from_utf8_lossy(&o.stdout).trim().to_string();
    assert!(visto.ends_with("Área de exemplo com espaço"), "o programa viu {visto:?}");
    println!("W7: nota com acento gravada, lida e renomeada; o PowerShell abre em {visto:?}");
    fs::remove_dir_all(b.parent().unwrap()).unwrap();
}

#[test]
fn w7_caminho_acima_de_260_caracteres() {
    let b = base("w7 longo");
    let mut longo = b.clone();
    while longo.as_os_str().len() < 300 {
        longo.push("pasta com acentuação de exemplo");
    }
    let tamanho = longo.as_os_str().len();
    fs::create_dir_all(&longo).expect("criar a pasta longa");
    let nota = longo.join("nota do dia.md");
    fs::write(&nota, "texto\n").expect("gravar no caminho longo");
    assert_eq!(fs::read_to_string(&nota).unwrap(), "texto\n");
    assert!(nota.as_os_str().len() > 260);
    // O que o Windows faz com um programa aberto dentro dela: medido e registrado, a decisão é do P3.
    let dentro = Command::new("cmd").args(["/c", "cd"]).current_dir(&longo).output();
    let sessao = match &dentro {
        Ok(o) if o.status.success() => "abre".to_string(),
        Ok(o) => format!("sai com {:?}", o.status.code()),
        Err(e) => format!("não abre ({e})"),
    };
    println!("W7: caminho de {tamanho} caracteres: criar, gravar e ler passam; sessão aberta dentro dele: {sessao}");
    fs::remove_dir_all(b.parent().unwrap()).expect("apagar o caminho longo");
}
