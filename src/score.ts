import { SIM_H, SIM_W } from './paint';
import { TEX_H, TEX_W, FREE_START, ctx2d, toWorld } from './anatomy';
import type { Finger } from './finger';
import type { Hand } from './hand';
import type { Order } from './targets';

// Comparações numa grade pequena (64 x 112) para serem baratas no celular.
const W = 64;
const H = 112;
const SY = TEX_H / H;

function small(src: HTMLCanvasElement, w = W, h = H): Uint8ClampedArray {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const x = ctx2d(c);
  x.imageSmoothingQuality = 'high';
  x.drawImage(src, 0, 0, w, h);
  return x.getImageData(0, 0, w, h).data;
}

interface FingerStats {
  design: number; // 0..1
  shape: number; // 0..1
  freeLen: number; // comprimento da borda livre (mundo)
  color: [number, number, number];
  dirty: number; // células de pele com tinta
  cuticle: number; // 0..1 removida
  injuries: number;
  finishOk: boolean;
}

function fingerStats(f: Finger, order: Order): FingerStats {
  f.update(0);
  const view = document.createElement('canvas');
  view.width = TEX_W;
  view.height = TEX_H;
  const v = ctx2d(view);
  v.drawImage(f.nailColor, 0, 0);
  v.drawImage(f.paint.colorCanvas, 0, 0, TEX_W, TEX_H);

  const a = small(view);
  const b = small(order.target);
  const m = small(f.nailMask);
  const t = small(order.mask);
  const norm = 255 * Math.sqrt(3);
  let sum = 0;
  let n = 0;
  let inter = 0;
  let union = 0;
  let cr = 0;
  let cg = 0;
  let cb = 0;
  let topRow = H;
  for (let y = 0; y < H; y++) {
    const [, wy] = toWorld(0, (y + 0.5) * SY);
    const freeRow = wy > FREE_START - 0.02;
    for (let x = 0; x < W; x++) {
      const j = (y * W + x) * 4;
      const inCur = m[j] > 127;
      const inTgt = t[j] > 127;
      if (freeRow) {
        if (inCur && inTgt) inter++;
        if (inCur || inTgt) union++;
      }
      if (!inCur) continue;
      if (y < topRow && Math.abs(x + 0.5 - W / 2) < 6) topRow = y;
      const dr = a[j] - b[j];
      const dg = a[j + 1] - b[j + 1];
      const db = a[j + 2] - b[j + 2];
      sum += Math.sqrt(dr * dr + dg * dg + db * db) / norm;
      cr += a[j];
      cg += a[j + 1];
      cb += a[j + 2];
      n++;
    }
  }
  const meanDiff = n > 0 ? sum / n : 1;
  const iou = union > 0 ? inter / union : 0;
  const [, topY] = toWorld(0, topRow * SY);

  const fm = small(f.shared.fingerMask, SIM_W, SIM_H);
  const nm = small(f.nailMask, SIM_W, SIM_H);
  let dirty = 0;
  for (let i = 0; i < SIM_W * SIM_H; i++) {
    if (fm[i * 4] > 127 && nm[i * 4] < 64 && f.paint.h[i] > 0.08) dirty++;
  }
  const remaining = f.alphaSum(f.cuticle) / f.cuticleInitial;

  return {
    design: Math.max(0, Math.min(1, 1 - meanDiff / 0.28)),
    shape: Math.max(0, Math.min(1, (iou - 0.5) / 0.45)),
    freeLen: topY - FREE_START,
    color: n > 0 ? [cr / n / 255, cg / n / 255, cb / n / 255] : [0, 0, 0],
    dirty,
    cuticle: Math.max(0, Math.min(1, (1 - remaining) / 0.85)),
    injuries: f.injuries.length,
    finishOk: f.topcoat === order.preset.glossy && f.paint.uncuredGel < 40,
  };
}

function std(values: number[]): number {
  const mean = values.reduce((s, v) => s + v, 0) / values.length;
  return Math.sqrt(values.reduce((s, v) => s + (v - mean) ** 2, 0) / values.length);
}

export interface HandScore {
  design: number; // 0..30  desenho e cor iguais ao pedido
  shape: number; // 0..20  formato e comprimento pedidos
  harmony: number | null; // 0..15 unhas combinando entre si (null com uma unha só: não se aplica)
  clean: number; // 0..10  pele limpa
  cuticle: number; // 0..10 cutículas feitas
  care: number; // 0..10   sem machucar a cliente
  finish: number; // 0..5   acabamento (top coat / gel curado)
  total: number;
  injuries: number;
}

/** Nota das unhas pedidas (padrão: as 5). Com uma unha só, sem harmonia e o total volta a valer 100. */
export function scoreHand(hand: Hand, order: Order, only?: number[]): HandScore {
  const fingers = only ? only.map((i) => hand.fingers[i]) : hand.fingers;
  const st = fingers.map((f) => fingerStats(f, order));
  const avg = (k: (s: FingerStats) => number): number => st.reduce((s, x) => s + k(x), 0) / st.length;

  const design = Math.round(30 * avg((s) => s.design));
  const shape = Math.round(20 * avg((s) => s.shape));

  // Harmonia: mesmo comprimento, mesma cor e mesmo capricho no formato em todas as unhas.
  const lenH = 1 - Math.min(1, std(st.map((s) => s.freeLen)) / 0.05);
  const mean = [0, 1, 2].map((k) => avg((s) => s.color[k]));
  const colDist = avg((s) => Math.hypot(s.color[0] - mean[0], s.color[1] - mean[1], s.color[2] - mean[2]));
  const colH = 1 - Math.min(1, colDist / 0.15);
  const shpH = 1 - Math.min(1, std(st.map((s) => s.shape)) / 0.25);
  const harmony = st.length > 1 ? Math.round(15 * (0.4 * lenH + 0.3 * colH + 0.3 * shpH)) : null;

  const dirty = st.reduce((s, x) => s + x.dirty, 0);
  const clean = Math.round(10 * Math.max(0, 1 - dirty / (300 * st.length)));
  const cuticle = Math.round(10 * avg((s) => s.cuticle));
  const injuries = st.reduce((s, x) => s + x.injuries, 0);
  const care = Math.max(0, 10 - 4 * injuries);
  const finish = Math.round(5 * avg((s) => (s.finishOk ? 1 : 0)));

  const sum = design + shape + clean + cuticle + care + finish;
  return {
    design,
    shape,
    harmony,
    clean,
    cuticle,
    care,
    finish,
    total: harmony === null ? Math.round((sum * 100) / 85) : sum + harmony,
    injuries,
  };
}
