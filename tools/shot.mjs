// Prints automáticos do jogo para avaliar visual e mecânica sem precisar do celular.
// Uso: node tools/shot.mjs [pasta-de-saida] [url]
// Precisa do servidor de dev rodando (npm run dev) e do Chrome instalado.
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

const out = process.argv[2] ?? 'shots';
const url = process.argv[3] ?? 'http://localhost:5173/';
mkdirSync(out, { recursive: true });

const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
  args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--ignore-gpu-blocklist'],
});
// Escala 1: o Chrome sem GPU renderiza por software; 2x deixa tudo 4x mais lento.
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
const logs = [];
page.on('console', (m) => {
  if (m.type() === 'error') logs.push(`[${m.type()}] ${m.text()}`);
});
page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}`));

await page.goto(url, { waitUntil: 'load' });
await page.waitForTimeout(2500);
page.setDefaultTimeout(180000);
// Modo livre: sem relógio (o Chrome sem GPU é lento e o desafio acabaria no meio).
// Trocar antes de medir: o cabeçalho muda de altura e desloca a cena.
await page.click('#modeFree');
await page.waitForTimeout(800);

const box = await page.locator('#stage canvas').first().boundingBox();
if (!box) throw new Error('canvas não encontrado');
const clip = { x: box.x, y: box.y, width: box.width, height: box.height };
const P = (fx, fy) => [box.x + box.width * fx, box.y + box.height * fy];

// Ferramentas ficam em etapas (só a etapa aberta aparece).
const STEP = { clean: 'prep', swab: 'prep', push: 'prep', cutter: 'shape', file: 'shape', buff: 'shape', polish: 'paint', detail: 'paint', spread: 'paint' };
async function tool(name) {
  await page.click(`#steps [data-step="${STEP[name]}"]`);
  await page.click(`.tool[data-tool="${name}"]`);
  await page.waitForTimeout(150);
}
async function drag(points, steps = 12) {
  const [sx, sy] = P(...points[0]);
  await page.mouse.move(sx, sy);
  await page.mouse.down();
  for (const pt of points.slice(1)) {
    const [x, y] = P(...pt);
    await page.mouse.move(x, y, { steps });
  }
  await page.mouse.up();
}
async function shot(name, full = false) {
  await page.waitForTimeout(150);
  await page.screenshot({ path: join(out, name), clip: full ? undefined : clip, timeout: 180000 });
}
// Tempo médio de um quadro (ms), medido dentro da página.
async function frameMs() {
  return page.evaluate(
    () =>
      new Promise((res) => {
        const t0 = performance.now();
        let n = 0;
        const f = () => (++n < 5 ? requestAnimationFrame(f) : res(Math.round((performance.now() - t0) / 5)));
        requestAnimationFrame(f);
      }),
  );
}

console.log('quadro na vista da mão (ms):', await frameMs());
await shot('0-mao.png', true);

// Foco no dedo médio
await page.click('[data-finger="2"]');
await page.waitForTimeout(2500);
console.log('quadro no dedo (ms):', await frameMs());
await shot('1-medio.png');

// Algodão
await tool('clean');
for (const fx of [0.4, 0.5, 0.6]) await drag([[fx, 0.62], [fx, 0.22], [fx, 0.62]], 10);

// Cortador: linha na ponta
await tool('cutter');
await drag([[0.25, 0.27], [0.75, 0.27]], 6);
await shot('2-cortada.png');

// Cutícula com força: vai e volta rápido várias vezes (deve machucar)
await tool('push');
for (let i = 0; i < 8; i++) await drag([[0.32, 0.86], [0.68, 0.86], [0.32, 0.89]], 3);
await page.waitForTimeout(800);
await shot('3-cuticula-machucou.png', true);

// Lixa: cantos arredondados
await tool('file');
await drag([[0.3, 0.34], [0.38, 0.24]], 8);
await drag([[0.7, 0.34], [0.62, 0.24]], 8);
await shot('4-lixada.png');

// Esmalte em gel
await tool('polish');
await page.click('[data-finish="gel"]');
await drag([[0.5, 0.6], [0.5, 0.3]], 18);
await drag([[0.42, 0.6], [0.42, 0.3]], 18);
await drag([[0.58, 0.6], [0.58, 0.3]], 18);
await shot('5-gel-molhado.png');
await page.waitForTimeout(3000);
// Clica e confere no mesmo instante (no Chrome sem GPU um quadro leva segundos).
const uvOn = await page.evaluate(() => {
  document.getElementById('uv')?.click();
  return !document.getElementById('uvGlow')?.classList.contains('hidden');
});
console.log('cabine UV ligou:', uvOn);
await shot('6-cabine-uv.png');
await page.waitForTimeout(4500);
await shot('7-gel-curado.png');

// Volta à mão (câmera anda por quadros: no Chrome sem GPU precisa de mais tempo)
await page.click('[data-finger="-1"]');
await page.waitForTimeout(20000);
await shot('8-mao-final.png', true);

console.log(logs.join('\n') || '(sem erros no console)');
await browser.close();
