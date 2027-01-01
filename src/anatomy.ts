// Medidas do dedo e da unha, compartilhadas por todos os dedos e pelos formatos de unha.
// Tudo usa o mesmo espaço de textura: a projeção de cima do dedo (y para cima = ponta).

export const TEX_W = 512;
export const TEX_H = 896;
export const WORLD_W = 1.2;
export const WORLD_H = 2.1;

// Dedo
export const FW = 0.4; // meia-largura
export const FH = 0.22; // altura
export const TIP_Y = 0.3; // começo da curva da ponta do dedo
export const CAP_RY = FW * 0.95;
// Unha
export const NW = 0.26; // meia-largura
export const BASE_Y = -0.36; // base (cutícula)
export const FREE_START = TIP_Y + 0.1; // onde a unha descola do dedo (borda livre)
export const NAIL_TOP = TIP_Y + 0.62; // unha longa no início (cliente chega com a unha crescida)
export const MIN_TOP = FREE_START + 0.02; // a lixa não passa daqui
export const CUT_BAND = 0.075; // largura da cutícula

export function makeCanvas(w = TEX_W, h = TEX_H): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

export function ctx2d(c: HTMLCanvasElement): CanvasRenderingContext2D {
  const x = c.getContext('2d', { willReadFrequently: true });
  if (!x) throw new Error('Canvas 2D indisponível neste navegador');
  return x;
}

export function toPx(x: number, y: number): [number, number] {
  return [(x / WORLD_W + 0.5) * TEX_W, (0.5 - y / WORLD_H) * TEX_H];
}

export function toWorld(px: number, py: number): [number, number] {
  return [(px / TEX_W - 0.5) * WORLD_W, (0.5 - py / TEX_H) * WORLD_H];
}

export function fingerD(x: number, y: number): number {
  if (y <= TIP_Y) return Math.abs(x) / FW;
  const dy = (y - TIP_Y) / CAP_RY;
  return Math.sqrt((x / FW) ** 2 + dy * dy);
}

export function fingerZ(x: number, y: number): number {
  const d = fingerD(x, y);
  return d < 1 ? FH * Math.sqrt(1 - d * d) : 0;
}

function crestZ(x: number): number {
  const d = Math.min(1, Math.abs(x) / FW);
  return FH * Math.sqrt(1 - d * d);
}

export function baseCurve(x: number): number {
  return BASE_Y + 0.07 * (x / NW) ** 2;
}

export function nailHalfW(y: number): number {
  if (y <= FREE_START) return NW;
  const t = (y - FREE_START) / (NAIL_TOP - FREE_START);
  return NW * (1 - 0.18 * t * t);
}

/** Unha crescida, como a cliente chega. */
export function insideNail(x: number, y: number): boolean {
  if (y < baseCurve(x)) return false;
  const hw = nailHalfW(y);
  if (Math.abs(x) > hw) return false;
  return y <= NAIL_TOP - 0.09 * Math.pow(Math.abs(x) / hw, 3);
}

export function nailZ(x: number, y: number): number {
  const t = Math.max(0, (y - FREE_START) / (NAIL_TOP - FREE_START));
  return crestZ(x) + 0.012 - 0.035 * t * t;
}

/** Caixa da unha original em pixels. */
export function nailBox(): { x: number; y: number; w: number; h: number } {
  const [x0, y0] = toPx(-NW, NAIL_TOP);
  const [x1, y1] = toPx(NW, BASE_Y);
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

export function maskCanvas(inside: (x: number, y: number) => boolean): HTMLCanvasElement {
  const cv = makeCanvas();
  const c = ctx2d(cv);
  const img = c.createImageData(TEX_W, TEX_H);
  for (let py = 0; py < TEX_H; py++) {
    for (let px = 0; px < TEX_W; px++) {
      const [x, y] = toWorld(px + 0.5, py + 0.5);
      const v = inside(x, y) ? 255 : 0;
      const j = (py * TEX_W + px) * 4;
      img.data[j] = v;
      img.data[j + 1] = v;
      img.data[j + 2] = v;
      img.data[j + 3] = 255;
    }
  }
  c.putImageData(img, 0, 0);
  return cv;
}

export function stamp(
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  rgb: [number, number, number],
  a: number,
): void {
  const [R, G, B] = rgb;
  const g = c.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, `rgba(${R},${G},${B},${a})`);
  g.addColorStop(0.6, `rgba(${R},${G},${B},${a * 0.8})`);
  g.addColorStop(1, `rgba(${R},${G},${B},0)`);
  c.fillStyle = g;
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
  c.fill();
}
