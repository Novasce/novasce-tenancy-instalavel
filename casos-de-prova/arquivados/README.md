# Casos arquivados

Casos que caducaram na reavaliação de 28/11/2026, contra o Tenancy (macOS) 1.5.3 (spec do instalável v0.2, seção 4). Ficam aqui sem apagar, fora do conferidor de `pacotes/casos` e fora do `ids.json` (a lista deles está no campo `arquivados` de lá).

| Pasta | Por quê |
|---|---|
| `dia/` (CP-DIA-01 a 07) | A mesa do dia e os cinco dias por papel saíram do Mac na 1.0. Os testes do pacote `dia` ainda leem estes casos, até o pacote sair. |
| `lote/` (CP-LOT-01 a 04) | O lote do Mac é a rota `/tasks/lote/acao`, não uma chamada por cartão. Se a regra voltar, nasce um CP-LOT novo contra essa rota. Os testes do lote no pacote `tenancy` ainda leem estes casos, até o código sair. |
