#!/usr/bin/env bash
# Publica o NAILPAINT em selvamkt.com.br/nail3d/ por SSH, direto desta máquina (uso: npm run deploy).
# O caminho normal é a esteira do GitHub (.github/workflows/deploy.yml); este é o plano B.
#
# Credenciais: .env.deploy na raiz (não versionado) com SSH_HOST, SSH_PORT, SSH_USER e SSH_KEY (caminho da chave).
# A versão anterior fica em ~/deploy-backups/nail3d.prev no servidor (fora do public_html).
# Voltar: npm run deploy -- --rollback
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
DEPLOY_ENV="${DEPLOY_ENV:-$ROOT/.env.deploy}"

die() { echo "✗ $*" >&2; exit 1; }

[ -f "$DEPLOY_ENV" ] || die "credenciais não encontradas: $DEPLOY_ENV"
# shellcheck disable=SC1090
set -a; . "$DEPLOY_ENV"; set +a
for v in SSH_HOST SSH_PORT SSH_USER SSH_KEY; do
  [ -n "${!v:-}" ] || die "$v vazio em $DEPLOY_ENV"
done
[ -f "$SSH_KEY" ] || die "chave SSH não encontrada (SSH_KEY)"

SSH=(ssh -i "$SSH_KEY" -p "$SSH_PORT" -o BatchMode=yes -o IdentitiesOnly=yes -o ConnectTimeout=20 "$SSH_USER@$SSH_HOST")
SITE_DIR="domains/selvamkt.com.br/public_html/nail3d"
BACKUP_DIR="deploy-backups"

if [ "${1:-}" = "--rollback" ]; then
  echo "↩ voltando para a versão anterior..."
  "${SSH[@]}" "set -e; cd \$HOME; [ -d $BACKUP_DIR/nail3d.prev ] || { echo 'sem versão anterior'; exit 1; }
    rm -rf $BACKUP_DIR/nail3d.rollback
    [ -d $SITE_DIR ] && mv $SITE_DIR $BACKUP_DIR/nail3d.rollback
    mv $BACKUP_DIR/nail3d.prev $SITE_DIR"
  echo "✓ rollback feito"
  exit 0
fi

echo "▸ build (base /nail3d/)"
npm run build:selva --silent

test -f dist/.htaccess || die "dist/.htaccess ausente"
grep -q 'src="/nail3d/assets/' dist/index.html || die "build sem a base /nail3d/"

PKG="$(mktemp -d)/nail3d.tgz"
tar -czf "$PKG" -C dist .
echo "▸ enviando $(du -h "$PKG" | cut -f1)"
scp -q -i "$SSH_KEY" -P "$SSH_PORT" -o BatchMode=yes -o IdentitiesOnly=yes "$PKG" "$SSH_USER@$SSH_HOST:nail3d-deploy.tgz"
rm -rf "$(dirname "$PKG")"

# Extrai ao lado e troca de uma vez: ninguém pega o jogo pela metade.
"${SSH[@]}" "set -e; cd \$HOME
  mkdir -p $BACKUP_DIR
  rm -rf $SITE_DIR.new && mkdir $SITE_DIR.new
  tar -xzf nail3d-deploy.tgz -C $SITE_DIR.new
  rm -f nail3d-deploy.tgz
  chmod 755 $SITE_DIR.new
  rm -rf $BACKUP_DIR/nail3d.prev
  [ -d $SITE_DIR ] && mv $SITE_DIR $BACKUP_DIR/nail3d.prev
  mv $SITE_DIR.new $SITE_DIR"

# A raiz do selvamkt.com.br devolve a landing com 200 para qualquer caminho: o que prova é o título do jogo.
URL="https://www.selvamkt.com.br/nail3d/"
UA="Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/130 Safari/537.36"
sleep 2
if curl -s -A "$UA" "$URL" | grep -q '<title>NAILPAINT'; then
  echo "✓ no ar em $URL"
else
  die "$URL não devolveu o jogo (rollback: npm run deploy -- --rollback)"
fi
