# NAILPAINT

Simulador de nail design 3D para celular. Roda no navegador do celular (web/PWA); versão de loja (iPhone e Android) depois.

**Jogar:** https://www.selvamkt.com.br/nail3d/

- Documento de design: [docs/GDD.md](docs/GDD.md)
- Decisões tomadas: [docs/DECISOES.md](docs/DECISOES.md)

## Rodar no PC

```
npm install
npm run dev
```

Abra no celular o endereço `http://IP-DO-PC:5173` (mesmo Wi-Fi). Build de produção: `npm run build`.

## Publicar

- **Normal:** push na `main` → GitHub Actions (`.github/workflows/deploy.yml`) faz o build com base `/nail3d/` e envia por rsync/SSH
  para a Hostinger. Precisa dos Secrets `DEPLOY_SSH_KEY`, `DEPLOY_HOST` e `DEPLOY_USER`; sem eles o build roda e o envio pula com aviso.
- **Plano B, da máquina do dono:** `npm run deploy` (`tools/deploy.sh`). Lê `.env.deploy` (não versionado: `SSH_HOST`, `SSH_PORT`,
  `SSH_USER`, `SSH_KEY` = caminho da chave). Guarda a versão anterior no servidor; para voltar: `npm run deploy -- --rollback`.
- `public/.htaccess` troca a CSP herdada da raiz do selvamkt.com.br pela do jogo (tudo local, sem rede externa).

## Estrutura

| Pasta | Conteúdo |
|---|---|
| `src/` | Jogo: cena da mão (`hand.ts`, `finger.ts`), física do esmalte (`paint.ts`), formatos (`shapes.ts`), pedidos e nota (`targets.ts`, `score.ts`), som (`audio.ts`), interface (`main.ts`) |
| `public/` | Manifesto PWA e `.htaccess` do servidor |
| `tools/` | `shot.mjs` (prints automáticos do jogo no Chrome sem interface) e `deploy.sh` |
| `docs/` | Design e decisões |
