import * as THREE from 'three';
import { Finger, FingerShared } from './finger';
import { TEX_W, TEX_H, FW, FH } from './anatomy';

export const FINGER_NAMES = ['Polegar', 'Indicador', 'Médio', 'Anelar', 'Mínimo'];

// Posição de cada dedo na mão (unidades do mundo, mão espalmada vista de cima).
const LAYOUT = [
  { x: 2.0, y: -1.9, rot: -0.62, sx: 1.2, sy: 0.9 }, // polegar: mais largo, mais baixo, inclinado
  { x: 0.82, y: -0.1, rot: -0.05, sx: 0.96, sy: 0.96 },
  { x: 0, y: 0.08, rot: 0, sx: 1, sy: 1 },
  { x: -0.8, y: -0.06, rot: 0.05, sx: 0.94, sy: 0.94 },
  { x: -1.56, y: -0.42, rot: 0.13, sx: 0.8, sy: 0.8 },
];
type Place = (typeof LAYOUT)[number];

// ── Corpo da mão ──────────────────────────────────────────────────────────────────────────────────────
// Uma peça só: palma, a parte de baixo de cada dedo e a base do polegar, unidas por campos de distância.
// Dedo com palma se une com curva suave (vira a "membrana" entre os dedos); dedo com dedo, não (senão grudam).
// A altura sai do mesmo campo, com o perfil do tubo do dedo, então o dedo detalhado encaixa por cima sem degrau.

const BODY = { x0: -2.8, x1: 3.3, y0: -6.6, y1: -0.5 }; // retângulo coberto (o punho sai da tela)
const TEX = 900; // resolução da textura do corpo (lado maior)
const PALM_H = 0.25; // altura do dorso da mão
const PALM_EDGE = 0.5; // raio da borda arredondada da palma
const WEB_K = 0.32; // quanto a palma "sobe" entre os dedos (membrana)

/** Ponto do espaço de um dedo (antes de escala/rotação) no espaço da mão. */
function place(l: Place, lx: number, ly: number): [number, number] {
  const x = lx * l.sx;
  const y = ly * l.sy;
  const c = Math.cos(l.rot);
  const s = Math.sin(l.rot);
  return [l.x + x * c - y * s, l.y + x * s + y * c];
}

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));
const smooth = (a: number, b: number, x: number): number => {
  const k = clamp01((x - a) / (b - a));
  return k * k * (3 - 2 * k);
};
/** União suave de duas distâncias (k = tamanho da curva). */
function smin(a: number, b: number, k: number): number {
  const h = clamp01(0.5 + (0.5 * (b - a)) / k);
  return b + (a - b) * h - k * h * (1 - h);
}

interface Seg {
  ax: number; // ponta dentro da palma
  ay: number;
  bx: number; // ponta dentro do dedo detalhado (fica escondida debaixo dele)
  by: number;
  ra: number;
  rb: number;
}

const SEGS: Seg[] = LAYOUT.map((l, i) => {
  const [bx, by] = place(l, 0, -0.8);
  const rb = FW * l.sx;
  if (i === 0) return { ax: 0.75, ay: -4.4, bx, by, ra: rb * 1.3, rb }; // polegar nasce perto do punho
  const [ax, ay] = place(l, 0, -3.3);
  return { ax, ay, bx, by, ra: rb * 1.08, rb };
});
const KNUCKLES = LAYOUT.slice(1).map((l) => place(l, 0, -2.4));
const MID_JOINTS = LAYOUT.slice(1).map((l) => ({ p: place(l, 0, -1.55), l }));

/** Distância até o segmento e o raio naquele ponto (o dedo engrossa perto da palma). */
function segDist(s: Seg, x: number, y: number): { d: number; r: number } {
  const vx = s.bx - s.ax;
  const vy = s.by - s.ay;
  const t = clamp01(((x - s.ax) * vx + (y - s.ay) * vy) / (vx * vx + vy * vy));
  const px = s.ax + vx * t - x;
  const py = s.ay + vy * t - y;
  const r = s.rb + (s.ra - s.rb) * smooth(0.5, 1, 1 - t);
  return { d: Math.hypot(px, py) - r, r };
}

/** Distância até a borda da palma (negativa dentro): larga nos nós, afina até o punho. */
function palmDist(x: number, y: number): number {
  const t = smooth(-5.4, -2.2, y); // 0 = punho, 1 = nós dos dedos
  // Lados levemente curvos (a borda do mindinho e a do polegar não são retas).
  const left = -1.42 - 0.43 * t - 0.09 * Math.exp(-(((t - 0.55) / 0.3) ** 2));
  const right = 0.92 + 0.3 * t + 0.05 * Math.exp(-(((t - 0.45) / 0.3) ** 2));
  const top = -2.0 - 0.14 * ((x + 0.35) / 1.5) ** 2; // arco: mais alto no meio
  return -Math.min(x - left, right - x, top - y);
}

interface BodySample {
  h: number; // altura
  e: number; // distância para dentro da borda (negativa fora)
  web: number; // quanto a curva da união acrescentou (vinco entre dedo e palma)
}

function sampleBody(x: number, y: number): BodySample {
  let fingers = Infinity;
  let rNear = FW;
  let best = Infinity;
  for (const s of SEGS) {
    const { d, r } = segDist(s, x, y);
    if (d < fingers) fingers = d;
    if (d < best) {
      best = d;
      rNear = r;
    }
  }
  const palm = palmDist(x, y);
  const hard = Math.min(palm, fingers);
  const sdf = smin(palm, fingers, WEB_K);
  const e = -sdf;
  // Perfil: perto do dedo usa o tubo do dedo (raio r, altura FH); na palma, a borda arredondada do dorso.
  const wPalm = 1 / (1 + Math.exp((palm - fingers) / 0.08));
  const R = PALM_EDGE * wPalm + rNear * (1 - wPalm);
  const H = PALM_H * wPalm + FH * (1 - wPalm);
  let h = 0;
  if (e > 0) {
    const u = Math.min(1, e / R);
    h = H * Math.sqrt(1 - (1 - u) * (1 - u));
    for (const [kx, ky] of KNUCKLES) h += 0.035 * Math.exp(-((x - kx) ** 2 + (y - ky) ** 2) / 0.07);
    // Fica um fio abaixo do dedo detalhado, que cobre a emenda.
    h = h * 0.985 - 0.002;
  }
  return { h, e, web: Math.max(0, hard - sdf) };
}

function bodyTextures(): { color: HTMLCanvasElement; bump: HTMLCanvasElement; mask: HTMLCanvasElement } {
  const W = BODY.x1 - BODY.x0;
  const Hh = BODY.y1 - BODY.y0;
  const tw = Math.round((TEX * W) / Math.max(W, Hh));
  const th = Math.round((TEX * Hh) / Math.max(W, Hh));
  const mk = (): [HTMLCanvasElement, CanvasRenderingContext2D] => {
    const cv = document.createElement('canvas');
    cv.width = tw;
    cv.height = th;
    const c = cv.getContext('2d');
    if (!c) throw new Error('Canvas 2D indisponível');
    return [cv, c];
  };
  const [color, cc] = mk();
  const [bump, bc] = mk();
  const [mask, mc] = mk();
  const ci = cc.createImageData(tw, th);
  const bi = bc.createImageData(tw, th);
  const mi = mc.createImageData(tw, th);
  for (let j = 0; j < th; j++) {
    const y = BODY.y1 - ((j + 0.5) / th) * Hh;
    for (let i = 0; i < tw; i++) {
      const x = BODY.x0 + ((i + 0.5) / tw) * W;
      const s = sampleBody(x, y);
      const k = (j * tw + i) * 4;
      // Pele: mesma cor da base do dedo, um pouco mais escura para o punho.
      const down = smooth(-2.0, -5.5, y);
      let r = 212 - 11 * down;
      let g = 154 - 11 * down;
      let b = 130 - 10 * down;
      // Nós dos dedos mais rosados.
      let red = 0;
      for (const [kx, ky] of KNUCKLES) red += Math.exp(-((x - kx) ** 2 + (y - ky) ** 2) / 0.05);
      red = Math.min(1, red) * 0.35;
      r += (200 - r) * red;
      g += (112 - g) * red;
      b += (98 - b) * red;
      // Sombra no vinco entre dedo e palma e perto da borda (oclusão).
      const shade = Math.min(0.16, s.web * 0.9) + 0.08 * (1 - clamp01(s.e / 0.12));
      const n = (Math.random() - 0.5) * 6;
      ci.data[k] = r * (1 - shade) + n;
      ci.data[k + 1] = g * (1 - shade) + n;
      ci.data[k + 2] = b * (1 - shade) + n;
      ci.data[k + 3] = 255;
      const bv = 128 + (Math.random() - 0.5) * 18; // poros
      bi.data[k] = bi.data[k + 1] = bi.data[k + 2] = bv;
      bi.data[k + 3] = 255;
      // Borda com degradê: o recorte (alphaTest) sai liso, sem serrilhado.
      const a = clamp01(s.e / 0.016 + 0.5) * 255;
      mi.data[k] = mi.data[k + 1] = mi.data[k + 2] = a;
      mi.data[k + 3] = 255;
    }
  }
  cc.putImageData(ci, 0, 0);
  bc.putImageData(bi, 0, 0);
  mc.putImageData(mi, 0, 0);

  // Dobrinhas: nos nós (de través) e na articulação do meio de cada dedo.
  const toPx = (x: number, y: number): [number, number] => [((x - BODY.x0) / W) * tw, ((BODY.y1 - y) / Hh) * th];
  const creases = (cx: number, cy: number, ang: number, half: number, n: number, gap: number): void => {
    for (const [ctx, col, lw] of [
      [cc, 'rgba(150,86,68,0.22)', 1.1],
      [bc, 'rgba(70,70,70,0.5)', 1.4],
    ] as [CanvasRenderingContext2D, string, number][]) {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(ang);
      ctx.strokeStyle = col;
      ctx.lineWidth = lw;
      for (let i = 0; i < n; i++) {
        const yy = (i - (n - 1) / 2) * gap + (Math.random() - 0.5) * 1.5;
        const w = half * (0.6 + 0.4 * Math.random());
        ctx.beginPath();
        ctx.moveTo(-w, yy);
        ctx.quadraticCurveTo(0, yy - 3 - Math.random() * 2, w, yy);
        ctx.stroke();
      }
      ctx.restore();
    }
  };
  const pxPerUnit = tw / W;
  LAYOUT.slice(1).forEach((l, i) => {
    const [kx, ky] = toPx(...KNUCKLES[i]);
    creases(kx, ky, -l.rot, FW * l.sx * pxPerUnit * 0.55, 3, 5);
    const [mx, my] = toPx(...MID_JOINTS[i].p);
    creases(mx, my, -l.rot, FW * l.sx * pxPerUnit * 0.6, 5, 3.5);
  });
  // Articulação do polegar.
  {
    const s = SEGS[0];
    const [jx, jy] = toPx(s.bx + (s.ax - s.bx) * 0.3, s.by + (s.ay - s.by) * 0.3);
    creases(jx, jy, Math.atan2(s.by - s.ay, s.bx - s.ax) - Math.PI / 2, FW * 1.2 * pxPerUnit * 0.5, 4, 4);
  }
  return { color, bump, mask };
}

function bodyMesh(): THREE.Mesh {
  const W = BODY.x1 - BODY.x0;
  const Hh = BODY.y1 - BODY.y0;
  const geo = new THREE.PlaneGeometry(W, Hh, 200, 200);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const cx = (BODY.x0 + BODY.x1) / 2;
  const cy = (BODY.y0 + BODY.y1) / 2;
  for (let i = 0; i < pos.count; i++) {
    pos.setZ(i, sampleBody(pos.getX(i) + cx, pos.getY(i) + cy).h);
  }
  geo.computeVertexNormals();
  const { color, bump, mask } = bodyTextures();
  const tex = (c: HTMLCanvasElement, srgb: boolean): THREE.CanvasTexture => {
    const t = new THREE.CanvasTexture(c);
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  };
  const mat = new THREE.MeshPhysicalMaterial({
    map: tex(color, true),
    bumpMap: tex(bump, false),
    bumpScale: 1.0,
    alphaMap: tex(mask, false),
    alphaTest: 0.5,
    roughness: 0.62,
    sheen: 0.5,
    sheenRoughness: 0.45,
    sheenColor: new THREE.Color('#ffb4a0'),
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(cx, cy, 0);
  return mesh;
}

export class Hand {
  readonly group = new THREE.Group();
  readonly shared = new FingerShared();
  readonly fingers: Finger[];

  constructor() {
    this.fingers = LAYOUT.map((l) => {
      const f = new Finger(this.shared);
      f.group.position.set(l.x, l.y, 0);
      f.group.rotation.z = l.rot;
      f.group.scale.set(l.sx, l.sy, 1);
      this.group.add(f.group);
      return f;
    });
    this.group.add(bodyMesh());
  }

  /** Centro da unha do dedo i, em coordenadas do mundo. */
  nailCenter(i: number): THREE.Vector3 {
    this.group.updateMatrixWorld(true);
    return this.fingers[i].group.localToWorld(new THREE.Vector3(0, 0.3, 0.2));
  }

  /** Escala do dedo (para enquadrar a câmera). */
  fingerScale(i: number): number {
    return LAYOUT[i].sy;
  }

  /** Qual dedo está sob o raio (-1 se nenhum). */
  pickFinger(ray: THREE.Raycaster): number {
    let best = -1;
    let bestD = Infinity;
    this.fingers.forEach((f, i) => {
      for (const hit of ray.intersectObjects(f.hitMeshes, false)) {
        if (!hit.uv || hit.distance >= bestD) continue;
        if (!f.surfaceAt(hit.uv.x * TEX_W, (1 - hit.uv.y) * TEX_H)) continue;
        bestD = hit.distance;
        best = i;
        break;
      }
    });
    return best;
  }

  update(dt: number, blow: number): void {
    for (const f of this.fingers) f.update(dt, blow);
  }

  reset(): void {
    for (const f of this.fingers) f.reset();
  }

  /** Cabine UV: cura o gel de todas as unhas. */
  cure(): number {
    let n = 0;
    for (const f of this.fingers) n += f.paint.cure();
    return n;
  }
}
