# Tenancy instalável

## TLDR

- O Tenancy para Windows e Linux, do mesmo código: o mesmo produto do Tenancy para Mac, com a pele de cada sistema. Feito pela Novasce.
- Ainda não há versão para usar. O app está em construção, mirando a paridade com o app do Mac área por área; a **sonda** é um app de teste das permissões do Flatpak.
- Windows (instalador por usuário) e Linux (Flatpak) juntos.
- O código é público para leitura. Não há licença por ora: todos os direitos são reservados à Novasce.
- Para trabalhar no código: [AGENTS.md](AGENTS.md).

## O que tem aqui

| Pasta | Para quê |
|---|---|
| `apps/tenancy/` | O app: Tauri 2, React e TypeScript |
| `apps/sonda/` | A sonda: só para teste; nunca se passa pelo produto |
| `pacotes/` | Os núcleos em TypeScript, um por contrato |
| `crates/maos-comum/` | O que as mãos do Linux e do Windows têm em comum, em Rust |
| `crates/maos-host/` | As mãos do host Linux e o ajudante do Flatpak, em Rust |
| `casos-de-prova/` | Os casos que este app e o Tenancy para Mac passam igual (formato no README da pasta) |
| `flatpak/` | O manifesto da sonda, o gerador do canal de teste e o script que cria a chave do canal (a parte privada vai direto para os segredos do GitHub) |
| `.github/workflows/` | Conferência (segredos, tipos, testes, Linux e Windows), o canal de teste e o pacote Linux de teste |

## Canal de teste

A sonda sai num canal de teste, assinado, nas páginas deste repositório. É só para conferir o pacote numa máquina da casa. Não há versão para uso.

## Regras deste repositório

1. Nenhum segredo, token, chave ou senha, nem falso com cara de real.
2. Nenhum endereço interno. Endereços de serviço são configuração, nunca constante no código.
3. Casos de prova e dados de exemplo só com nomes fictícios.
4. Varredura de segredos em todo envio, aqui e no CI.

Problema de segurança: veja [SEGURANCA.md](SEGURANCA.md).
