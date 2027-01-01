#!/usr/bin/env bash
# Publica o NAILPAINT em selvamkt.com.br/nail3d/ por SSH. O MESMO script serve aos dois caminhos:
#   - esteira do GitHub (.github/workflows/deploy.yml): credenciais nas variáveis de ambiente, SKIP_BUILD=1 (o dist/ já vem testado);
#   - máquina do dono (plano B): npm run deploy, credenciais em .env.deploy (não versionado).
#
# Variáveis: SSH_HOST, SSH_PORT, SSH_USER, SSH_KEY (caminho da chave). Opcionais: SKIP_BUILD=1, SMOKE=0 (pula o teste no navegador).
# A versão anterior fica em ~/deploy-backups/nail3d.prev no servidor (fora do public_html).
# Depois de publicar: confere o título e abre o jogo num Chrome (tools/smoke.mjs). Se o teste falhar, VOLTA SOZINHO para a anterior.
# Voltar à mão: npm run deploy -- --rollback
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
DEPLOY_ENV="${DEPLOY_ENV:-$ROOT/.env.deploy}"

die() { echo "✗ $*" >&2; exit 1; }

if [ -z "${SSH_HOST:-}" ] && [ -f "$DEPLOY_ENV" ]; then
  # shellcheck disable=SC1090
  set -a; . "$DEPLOY_ENV"; set +a
fi
for v in SSH_HOST SSH_PORT SSH_USER SSH_KEY; do
  [ -n "${!v:-}" ] || die "$v vazio (defina no ambiente ou em $DEPLOY_ENV)"
done
[ -f "$SSH_KEY" ] || die "chave SSH não encontrada (SSH_KEY)"

OPTS=(-i "$SSH_KEY" -o BatchMode=yes -o IdentitiesOnly=yes -o ConnectTimeout=20 -o StrictHostKeyChecking=accept-new)
SSH=(ssh "${OPTS[@]}" -p "$SSH_PORT" "$SSH_USER@$SSH_HOST")
SITE_DIR="domains/selvamkt.com.br/public_html/nail3d"
BACKUP_DIR="deploy-backups"
URL="https://www.selvamkt.com.br/nail3d/"
UA="Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/130 Safari/537.36"

rollback() {
  "${SSH[@]}" "set -e; cd \$HOME; [ -d $BACKUP_DIR/nail3d.prev ] || { echo 'sem versão anterior'; exit 1; }
    rm -rf $BACKUP_DIR/nail3d.rollback
    [ -d $SITE_DIR ] && mv $SITE_DIR $BACKUP_DIR/nail3d.rollback
    mv $BACKUP_DIR/nail3d.prev $SITE_DIR"
}

if [ "${1:-}" = "--rollback" ]; then
  echo "↩ voltando para a versão anterior..."
  rollback
  echo "✓ rollback feito"
  exit 0
fi

if [ "${SKIP_BUILD:-0}" != "1" ]; then
  echo "▸ build (base /nail3d/)"
  npm run build:selva --silent
fi
test -f dist/.htaccess || die "dist/.htaccess ausente"
grep -q 'src="/nail3d/assets/' dist/index.html || die "build sem a base /nail3d/"

PKG="$(mktemp -d)/nail3d.tgz"
tar -czf "$PKG" -C dist .
echo "▸ enviando $(du -h "$PKG" | cut -f1)"
# A Hostinger às vezes recusa o SSH depois de conexões seguidas (fail2ban): tenta de novo com espera.
sent=
for attempt in 1 2 3 4; do
  if scp -q "${OPTS[@]}" -P "$SSH_PORT" "$PKG" "$SSH_USER@$SSH_HOST:nail3d-deploy.tgz"; then sent=1; break; fi
  echo "  envio falhou (tentativa $attempt), nova tentativa em $((attempt * 20))s"
  sleep $((attempt * 20))
done
rm -rf "$(dirname "$PKG")"
[ -n "$sent" ] || die "não consegui enviar o pacote"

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
sleep 2
ok=
body="$(curl -s -A "$UA" "$URL" || true)"
if echo "$body" | grep -qi "just a moment\|cf-mitigated\|challenge-platform"; then
  # Cloudflare desafiou este IP (acontece com os do GitHub): não dá para verificar daqui, e não é motivo para reverter.
  echo "::warning::Cloudflare desafiou o IP desta máquina; o site não foi verificado daqui. Confira no navegador: $URL"
  exit 0
fi
if echo "$body" | grep -q '<title>NAILPAINT'; then
  ok=1
  if [ "${SMOKE:-1}" != "0" ] && [ -d node_modules/playwright-core ]; then
    echo "▸ abrindo o jogo publicado num Chrome"
    node tools/smoke.mjs "$URL" || { ok=; echo "  o teste no navegador reprovou"; }
  fi
fi
if [ -z "$ok" ]; then
  echo "↩ o site novo não passou: voltando para a versão anterior"
  rollback || die "rollback falhou: confira o servidor"
  die "deploy revertido (o site continua na versão anterior)"
fi
echo "✓ no ar em $URL"
