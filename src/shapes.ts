// Formatos de unha que a cliente pode pedir. Cada formato define a borda livre
// (a parte que passa da ponta do dedo) para um comprimento L.
import { FREE_START, NW, baseCurve, maskCanvas, toPx } from './anatomy';

export type Shape = 'quadrada' | 'squoval' | 'redonda' | 'oval' | 'amendoada' | 'bailarina' | 'garra';
export type Length = 'curta' | 'media' | 'longa';

export const LENGTH_L: Record<Length, number> = { curta: 0.07, media: 0.18, longa: 0.32 };
export const LENGTH_LABEL: Record<Length, string> = { curta: 'curta', media: 'média', longa: 'longa' };

interface ShapeDef {
  label: string;
  taper: number; // quanto afina até a ponta (0 = laterais retas)
  pow: number; // curva do afinamento
  cap: number; // profundidade da curva da ponta (relativa à meia-largura final)
  corner: number; // raio dos cantos (formatos retos)
  minLength: Length; // formatos pontudos não existem curtos
}

const DEF: Record<Shape, ShapeDef> = {
  quadrada: { label: 'Quadrada', taper: 0, pow: 1, cap: 0, corner: 0.012, minLength: 'curta' },
  squoval: { label: 'Quadrada arredondada', taper: 0.03, pow: 2, cap: 0, corner: 0.055, minLength: 'curta' },
  redonda: { label: 'Redonda', taper: 0.02, pow: 2, cap: 0.55, corner: 0, minLength: 'curta' },
  oval: { label: 'Oval', taper: 0.18, pow: 1.6, cap: 0.9, corner: 0, minLength: 'media' },
  amendoada: { label: 'Amendoada', taper: 0.5, pow: 1.25, cap: 1.0, corner: 0, minLength: 'media' },
  bailarina: { label: 'Bailarina', taper: 0.42, pow: 1.1, cap: 0, corner: 0.015, minLength: 'media' },
  garra: { label: 'Garra (stiletto)', taper: 0.93, pow: 1.1, cap: 0.6, corner: 0, minLength: 'longa' },
};

export const SHAPES = Object.keys(DEF) as Shape[];

export function shapeLabel(s: Shape): string {
  return DEF[s].label;
}

export function allowedLengths(s: Shape): Length[] {
  const order: Length[] = ['curta', 'media', 'longa'];
  return order.slice(order.indexOf(DEF[s].minLength));
}

function halfWidth(d: ShapeDef, t: number): number {
  return NW * (1 - d.taper * Math.pow(Math.max(0, Math.min(1, t)), d.pow));
}

/** Altura (y) da ponta para uma posição x, no formato e comprimento dados. */
function topAt(d: ShapeDef, L: number, x: number): number {
  const yEnd = FREE_START + L;
  const hwEnd = halfWidth(d, 1);
  const ax = Math.abs(x);
  let y = yEnd;
  if (d.cap > 0) {
    const depth = Math.min(L * 0.95, d.cap * hwEnd);
    const u = Math.min(1, ax / hwEnd);
    y -= depth * (1 - Math.sqrt(Math.max(0, 1 - u * u)));
  }
  if (d.corner > 0 && ax > hwEnd - d.corner) {
    const u = Math.min(1, (ax - (hwEnd - d.corner)) / d.corner);
    y -= d.corner * (1 - Math.sqrt(Math.max(0, 1 - u * u)));
  }
  return y;
}

export function insideShape(s: Shape, len: Length, x: number, y: number): boolean {
  if (y < baseCurve(x)) return false;
  if (y <= FREE_START) return Math.abs(x) <= NW;
  const d = DEF[s];
  const L = LENGTH_L[len];
  const t = (y - FREE_START) / L;
  if (t > 1) return false;
  if (Math.abs(x) > halfWidth(d, t)) return false;
  return y <= topAt(d, L, x);
}

export function shapeMask(s: Shape, len: Length): HTMLCanvasElement {
  return maskCanvas((x, y) => insideShape(s, len, x, y));
}

/** Contorno da borda livre pedida, em pixels da textura (para a guia tracejada). */
export function shapeOutline(s: Shape, len: Length): [number, number][] {
  const d = DEF[s];
  const L = LENGTH_L[len];
  const pts: [number, number][] = [];
  const n = 24;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const y = FREE_START + t * L;
    const x = -halfWidth(d, t);
    pts.push(toPx(x, Math.min(y, topAt(d, L, x))));
  }
  const hwEnd = halfWidth(d, 1);
  for (let i = 0; i <= n; i++) {
    const x = -hwEnd + (2 * hwEnd * i) / n;
    pts.push(toPx(x, topAt(d, L, x)));
  }
  for (let i = n; i >= 0; i--) {
    const t = i / n;
    const y = FREE_START + t * L;
    const x = halfWidth(d, t);
    pts.push(toPx(x, Math.min(y, topAt(d, L, x))));
  }
  return pts;
}
