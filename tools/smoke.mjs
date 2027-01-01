// Teste de fumaça: abre o jogo num Chrome de verdade e reprova se algo básico quebrou.
// Uso: node tools/smoke.mjs <url> [print.png]
// Reprova se: erro no console, erro de JavaScript, recurso que não carregou, bloqueio de CSP,
// título errado ou a cena 3D (canvas WebGL) não apareceu.
// Chrome: CHROME_PATH, ou o caminho padrão do sistema (Linux do GitHub Actions ou Windows).
import { chromium } from 'playwright-core';
import { existsSync } from 'node:fs';

const url = process.argv[2];
const shotPath = process.argv[3];
if (!url) {
  console.error('uso: node tools/smoke.mjs <url> [print.png]');
  process.exit(2);
}
const candidates = [
  process.env.CHROME_PATH,
  '/usr/bin/google-chrome',
  '/usr/bin/chromium-browser',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
].filter(Boolean);
const executablePath = candidates.find((p) => existsSync(p));
if (!executablePath) {
  console.error('Chrome não encontrado (defina CHROME_PATH).');
  process.exit(2);
}

const browser = await chromium.launch({
  executablePath,
  headless: true,
  args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'],
});
const problems = [];
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  page.on('console', (m) => {
    if (m.type() === 'error') problems.push(`console: ${m.text()}`);
  });
  page.on('pageerror', (e) => problems.push(`javascript: ${e.message}`));
  page.on('requestfailed', (r) => problems.push(`não carregou: ${r.url()} (${r.failure()?.errorText ?? '?'})`));
  page.on('response', (r) => {
    if (r.status() >= 400) problems.push(`HTTP ${r.status()}: ${r.url()}`);
  });

  await page.goto(url, { waitUntil: 'load', timeout: 120000 });
  await page.waitForTimeout(6000);

  const title = await page.title();
  if (!title.startsWith('NAILPAINT')) problems.push(`título inesperado: "${title}"`);
  const scene = await page.evaluate(() => {
    const c = document.querySelector('#stage > canvas');
    if (!(c instanceof HTMLCanvasElement)) return 'sem canvas da cena';
    if (c.width === 0 || c.height === 0) return 'canvas com tamanho zero';
    const gl = c.getContext('webgl2') ?? c.getContext('webgl');
    return gl ? 'ok' : 'sem WebGL';
  });
  if (scene !== 'ok') problems.push(`cena 3D: ${scene}`);
  if (shotPath) await page.screenshot({ path: shotPath, timeout: 180000 });
} catch (e) {
  problems.push(`falha ao abrir: ${e instanceof Error ? e.message : String(e)}`);
} finally {
  await browser.close();
}

if (problems.length) {
  console.error(`✗ ${url}\n  - ${problems.join('\n  - ')}`);
  process.exit(1);
}
console.log(`✓ ${url} abriu sem erros (título, cena 3D, console e recursos)`);
