#!/usr/bin/env bash
# Traz o que o canal já publica para a pasta do repositório, antes de montar a versão nova.
# As Pages trocam o site inteiro a cada publicação: sem isto, publicar o app apagaria a sonda, e o contrário.
# Só aceita o que foi assinado com a chave da casa. Canal que ainda não existe (404) começa vazio;
# qualquer outra resposta para aqui, para não publicar por cima do que não foi lido.
# Uso: flatpak/trazer-canal.sh <pasta-do-repositório> <endereço-base>
set -euo pipefail
REPO="$1"
BASE="${2%/}"
AQUI="$(cd "$(dirname "$0")" && pwd)"
CHAVE="${CHAVE_PUBLICA:-$AQUI/chave-publica.gpg}"
[ -s "$CHAVE" ] || { echo "Falta flatpak/chave-publica.gpg (a parte pública da chave do canal)."; exit 1; }
[ -e "$REPO" ] || ostree init --repo="$REPO" --mode=archive-z2
STATUS="$(curl -sS -L -o /dev/null -w '%{http_code}' --retry 3 "$BASE/repo/summary" || true)"
case "$STATUS" in
  200) ;;
  404) echo "O canal ainda não tem nada publicado: começa vazio."; exit 0 ;;
  *) echo "O canal respondeu ${STATUS:-nada}: não dá para saber o que já está publicado. Nada foi montado."; exit 1 ;;
esac
ostree --repo="$REPO" remote add --if-not-exists --set=gpg-verify=true --set=gpg-verify-summary=true --gpg-import="$CHAVE" canal "$BASE/repo/"
ostree --repo="$REPO" pull --mirror --depth=1 canal
ostree --repo="$REPO" remote delete canal
echo "O canal tem:"
ostree --repo="$REPO" refs --list | sort
