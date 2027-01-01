import { TEX_H, TEX_W, NW, BASE_Y, FREE_START, toPx } from './anatomy';
import { LENGTH_L, LENGTH_LABEL, SHAPES, allowedLengths, shapeLabel, shapeMask, shapeOutline, type Length, type Shape } from './shapes';

// Modelos de desenho. Cada um desenha a unha final num retângulo (topo = ponta da unha).
export interface Preset {
  id: string;
  name: string;
  desc: string;
  glossy: boolean; // exige top coat?
  draw: (c: CanvasRenderingContext2D, w: number, h: number) => void;
}

function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export const PRESETS: Preset[] = [
  {
    id: 'francesinha',
    name: 'Francesinha Rosé',
    desc: 'Base rosé e ponta branca bem definida. Top coat no final.',
    glossy: true,
    draw(c, w, h) {
      c.fillStyle = '#e9a3b5';
      c.fillRect(0, 0, w, h);
      c.fillStyle = '#fbf7f4';
      c.fillRect(0, 0, w, h * 0.2);
      const g = c.createLinearGradient(0, h * 0.2, 0, h * 0.26);
      g.addColorStop(0, '#fbf7f4');
      g.addColorStop(1, '#e9a3b5');
      c.fillStyle = g;
      c.fillRect(0, h * 0.2, w, h * 0.06);
    },
  },
  {
    id: 'ombre',
    name: 'Ombré Vinho',
    desc: 'Degradê: vinho na base, rosa na ponta. Top coat no final.',
    glossy: true,
    draw(c, w, h) {
      const g = c.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, '#ff7aa2');
      g.addColorStop(0.5, '#a0264f');
      g.addColorStop(1, '#4e0c1f');
      c.fillStyle = g;
      c.fillRect(0, 0, w, h);
    },
  },
  {
    id: 'glitter',
    name: 'Glitter Dourado',
    desc: 'Dourado com glitter. Top coat para o brilho.',
    glossy: true,
    draw(c, w, h) {
      const rng = seeded(7);
      c.fillStyle = '#c9943e';
      c.fillRect(0, 0, w, h);
      for (let i = 0; i < 450; i++) {
        c.fillStyle = rng() < 0.5 ? '#fff1b8' : '#ffe08a';
        c.globalAlpha = 0.6 + rng() * 0.4;
        c.beginPath();
        c.arc(rng() * w, rng() * h, 1 + rng() * 2, 0, Math.PI * 2);
        c.fill();
      }
      c.globalAlpha = 1;
    },
  },
  {
    id: 'nude',
    name: 'Nude Fosco',
    desc: 'Nude sem brilho. Não use top coat.',
    glossy: false,
    draw(c, w, h) {
      const g = c.createLinearGradient(0, h, 0, 0);
      g.addColorStop(0, '#c99f88');
      g.addColorStop(1, '#dcb9a6');
      c.fillStyle = g;
      c.fillRect(0, 0, w, h);
    },
  },
  {
    id: 'vermelho',
    name: 'Vermelho Clássico',
    desc: 'Vermelho intenso e uniforme, sem falhas. Top coat no final.',
    glossy: true,
    draw(c, w, h) {
      c.fillStyle = '#b3122e';
      c.fillRect(0, 0, w, h);
    },
  },
  {
    id: 'azul',
    name: 'Azul Profundo',
    desc: 'Azul com degradê suave. Top coat para o brilho.',
    glossy: true,
    draw(c, w, h) {
      const g = c.createRadialGradient(w * 0.4, h * 0.35, 4, w * 0.5, h * 0.5, h * 0.7);
      g.addColorStop(0, '#4a86b8');
      g.addColorStop(1, '#14334f');
      c.fillStyle = g;
      c.fillRect(0, 0, w, h);
    },
  },
];

/** Pedido da cliente: desenho + formato + comprimento (vale para as 5 unhas). */
export interface Order {
  preset: Preset;
  shape: Shape;
  length: Length;
  target: HTMLCanvasElement; // unha pronta, em pixels da textura
  mask: HTMLCanvasElement; // formato pedido
  outline: [number, number][]; // contorno para a guia
}

function pick<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

/** Retângulo onde o desenho vai: da base da unha até a ponta pedida. */
export function designBox(length: Length): { x: number; y: number; w: number; h: number } {
  const [x0, y0] = toPx(-NW, FREE_START + LENGTH_L[length]);
  const [x1, y1] = toPx(NW, BASE_Y);
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

export function makeOrder(prev?: Order): Order {
  let preset = pick(PRESETS);
  if (prev && PRESETS.length > 1) while (preset === prev.preset) preset = pick(PRESETS);
  const shape = pick(SHAPES);
  const length = pick(allowedLengths(shape));
  const target = document.createElement('canvas');
  target.width = TEX_W;
  target.height = TEX_H;
  const c = target.getContext('2d');
  if (!c) throw new Error('Canvas 2D indisponível');
  const box = designBox(length);
  c.save();
  c.translate(box.x, box.y);
  c.beginPath();
  c.rect(0, 0, box.w, box.h);
  c.clip();
  preset.draw(c, box.w, box.h);
  c.restore();
  return { preset, shape, length, target, mask: shapeMask(shape, length), outline: shapeOutline(shape, length) };
}

/**
 * Cores principais do pedido (as que ocupam pelo menos 12% da unha), de 0 a 1.
 * A cliente usa isso para reagir quando você pega o esmalte: "essa mesmo!" ou "não era essa".
 */
export function orderColors(o: Order): [number, number, number][] {
  const box = designBox(o.length);
  const w = 24;
  const h = 40;
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  const c = cv.getContext('2d');
  if (!c) return [];
  c.drawImage(o.target, box.x, box.y, box.w, box.h, 0, 0, w, h);
  const d = c.getImageData(0, 0, w, h).data;
  const buckets = new Map<number, { n: number; r: number; g: number; b: number }>();
  for (let i = 0; i < w * h; i++) {
    const r = d[i * 4];
    const g = d[i * 4 + 1];
    const b = d[i * 4 + 2];
    const key = ((r >> 5) << 6) | ((g >> 5) << 3) | (b >> 5); // 8 níveis por canal
    const e = buckets.get(key) ?? { n: 0, r: 0, g: 0, b: 0 };
    e.n++;
    e.r += r;
    e.g += g;
    e.b += b;
    buckets.set(key, e);
  }
  return [...buckets.values()]
    .filter((e) => e.n >= w * h * 0.12)
    .sort((a, b) => b.n - a.n)
    .map((e) => [e.r / e.n / 255, e.g / e.n / 255, e.b / e.n / 255]);
}

export function orderTitle(o: Order): string {
  return `${o.preset.name} · ${shapeLabel(o.shape)} · ${LENGTH_LABEL[o.length]}`;
}
