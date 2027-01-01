# NAILPAINT

Simulador de nail design 3D para celular. Roda no navegador do celular (web/PWA); versão de loja (iPhone e Android) depois.

**Jogar:** https://www.selvamkt.com.br/nail3d/

- Documento de design: [docs/GDD.md](docs/GDD.md)
- Decisões tomadas: [docs/DECISOES.md](docs/DECISOES.md)
- Próximos passos (viciar, viralizar, loja, Roblox): [docs/ROADMAP.md](docs/ROADMAP.md)

## Rodar no PC

```
npm install
npm run dev
```

Abra no celular o endereço `http://IP-DO-PC:5173` (mesmo Wi-Fi). Build de produção: `npm run build`.

## Publicar

- **Normal:** push na `main` → GitHub Actions (`.github/workflows/deploy.yml`):
  1. **build:** type-check, build com base `/nail3d/`, confere o pacote (inclusive o limite de 500 KB comprimido) e abre o jogo num Chrome
     (`tools/smoke.mjs` contra o `vite preview`). Erro de JavaScript ou tela sem 3D reprova antes de publicar. PR roda só esta parte.
  2. **deploy:** `tools/deploy.sh` com o pacote testado: troca atômica, backup da versão anterior, teste no navegador contra o site no ar e
     **rollback automático** se reprovar. Secrets: `DEPLOY_SSH_KEY`, `DEPLOY_HOST`, `DEPLOY_USER`.
- **Plano B, da máquina do dono:** `npm run deploy` (o mesmo `tools/deploy.sh`, com build). Lê `.env.deploy` (não versionado: `SSH_HOST`,
  `SSH_PORT`, `SSH_USER`, `SSH_KEY` = caminho da chave). Voltar à mão: `npm run deploy -- --rollback`.
- **Teste de fumaça avulso:** `node tools/smoke.mjs <url>`.
- `public/.htaccess` troca a CSP herdada da raiz do selvamkt.com.br pela do jogo (tudo local, sem rede externa).

## Estrutura

| Pasta | Conteúdo |
|---|---|
| `src/` | Jogo: cena da mão (`hand.ts`, `finger.ts`), física do esmalte (`paint.ts`), formatos (`shapes.ts`), pedidos e nota (`targets.ts`, `score.ts`), som (`audio.ts`), interface (`main.ts`) |
| `public/` | Manifesto PWA e `.htaccess` do servidor |
| `tools/` | `shot.mjs` (prints do fluxo do jogo), `smoke.mjs` (teste de fumaça no Chrome) e `deploy.sh` |
| `docs/` | Design e decisões |
