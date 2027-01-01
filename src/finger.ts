import * as THREE from 'three';
import { PaintSim, SIM_W, SIM_H, type Finish } from './paint';
import {
  TEX_W,
  TEX_H,
  WORLD_W,
  WORLD_H,
  FW,
  TIP_Y,
  NW,
  BASE_Y,
  FREE_START,
  NAIL_TOP,
  MIN_TOP,
  CUT_BAND,
  makeCanvas,
  ctx2d,
  toPx,
  toWorld,
  fingerD,
  fingerZ,
  baseCurve,
  nailHalfW,
  insideNail,
  nailZ,
  nailBox,
  maskCanvas,
  stamp,
} from './anatomy';

const SIM_SCALE = SIM_W / TEX_W; // 0.5
const EXT_H = 1.3; // comprimento da falange de baixo (mundo)
const ROUGH_NAIL = 70; // unha natural tem um leve brilho
// Grade de cutícula/dano (1 célula = 8 px da textura)
const G = 8;
const GW = TEX_W / G;
const GH = TEX_H / G;

export type Layer = 'old' | 'cuticle' | 'nailMask' | 'rough';
export interface Snap {
  finger: number;
  layers: Partial<Record<Layer, ImageData>>;
  paint: Float32Array[];
  injuries: Injury[];
  cut: Float32Array;
  damage: Float32Array;
}
interface Injury {
  x: number;
  y: number;
  ang: number;
}

function heightGeometry(fz: (x: number, y: number) => number): THREE.PlaneGeometry {
  const geo = new THREE.PlaneGeometry(WORLD_W, WORLD_H, 120, 210);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) pos.setZ(i, fz(pos.getX(i), pos.getY(i)));
  geo.computeVertexNormals();
  return geo;
}

function canvasTex(c: HTMLCanvasElement, srgb: boolean): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

// ---------------------------------------------------------------------------
// Partes iguais em todos os dedos (criadas uma vez só, para poupar memória)
// ---------------------------------------------------------------------------

export class FingerShared {
  readonly skinBase = makeCanvas();
  readonly skinBump = makeCanvas();
  readonly nailBase = makeCanvas();
  readonly folds = makeCanvas();
  readonly fingerMask = maskCanvas((x, y) => fingerD(x, y) < 1);
  readonly nailMaskInitial = maskCanvas(insideNail);
  readonly skinGeo = heightGeometry(fingerZ);
  readonly nailGeo = heightGeometry(nailZ);
  readonly fingerMaskTex: THREE.CanvasTexture;
  readonly skinMat: THREE.MeshPhysicalMaterial;
  // Falange de baixo (continuação do dedo até a palma): só pele, sem pintura.
  readonly extGeo: THREE.PlaneGeometry;
  readonly extMat: THREE.MeshPhysicalMaterial;

  constructor() {
    this.paintSkin();
    this.paintNailBase();
    this.paintFolds();
    this.fingerMaskTex = canvasTex(this.fingerMask, false);
    this.extGeo = new THREE.PlaneGeometry(WORLD_W, EXT_H, 60, 40);
    const ep = this.extGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < ep.count; i++) {
      const d = Math.min(1, Math.abs(ep.getX(i)) / FW);
      ep.setZ(i, 0.22 * Math.sqrt(1 - d * d));
    }
    this.extGeo.computeVertexNormals();
    this.extMat = this.makeExtMaterial();
    // Pele: cor, poros (bump), brilho suave de pele (sheen).
    this.skinMat = new THREE.MeshPhysicalMaterial({
      map: canvasTex(this.skinBase, true),
      bumpMap: canvasTex(this.skinBump, false),
      bumpScale: 1.2,
      roughness: 0.62,
      sheen: 0.5,
      sheenRoughness: 0.45,
      sheenColor: new THREE.Color('#ffb4a0'),
      alphaMap: this.fingerMaskTex,
      alphaTest: 0.5,
    });
  }

  private makeExtMaterial(): THREE.MeshPhysicalMaterial {
    const W = 128;
    const H = 192;
    const cv = makeCanvas(W, H);
    const c = ctx2d(cv);
    const g = c.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#d49a82'); // emenda com a base do dedo
    g.addColorStop(1, '#cf947c');
    c.fillStyle = g;
    c.fillRect(0, 0, W, H);
    for (let i = 0; i < 700; i++) {
      c.fillStyle = `rgba(140,80,62,${0.04 + Math.random() * 0.06})`;
      c.fillRect(Math.random() * W, Math.random() * H, 1, 1);
    }
    // Dobras da articulação do meio do dedo
    c.strokeStyle = 'rgba(150,86,68,0.25)';
    c.lineWidth = 1.2;
    for (let i = 0; i < 6; i++) {
      const y = H * 0.55 + i * 4 + Math.random() * 2;
      c.beginPath();
      c.moveTo(W * 0.18, y);
      c.quadraticCurveTo(W * 0.5, y - 5, W * 0.82, y);
      c.stroke();
    }
    const mask = makeCanvas(W, H);
    const m = ctx2d(mask);
    m.fillStyle = '#000';
    m.fillRect(0, 0, W, H);
    m.fillStyle = '#fff';
    const half = (FW / WORLD_W) * W;
    m.fillRect(W / 2 - half, 0, half * 2, H);
    const tex = canvasTex(cv, true);
    return new THREE.MeshPhysicalMaterial({
      map: tex,
      alphaMap: canvasTex(mask, false),
      alphaTest: 0.5,
      roughness: 0.62,
      sheen: 0.5,
      sheenRoughness: 0.45,
      sheenColor: new THREE.Color('#ffb4a0'),
    });
  }

  private paintSkin(): void {
    const c = ctx2d(this.skinBase);
    const g = c.createLinearGradient(0, TEX_H, 0, 0);
    g.addColorStop(0, '#d49a82');
    g.addColorStop(0.5, '#e0aa92');
    g.addColorStop(1, '#e49d8a');
    c.fillStyle = g;
    c.fillRect(0, 0, TEX_W, TEX_H);

    // Vermelhidão ao redor da unha e na ponta do dedo (pele mais fina, mais sangue).
    const [bx, by] = toPx(0, BASE_Y);
    const rg = c.createRadialGradient(bx, by, 8, bx, by, 150);
    rg.addColorStop(0, 'rgba(206,112,100,0.45)');
    rg.addColorStop(1, 'rgba(206,112,100,0)');
    c.fillStyle = rg;
    c.fillRect(0, 0, TEX_W, TEX_H);
    const [tx, ty] = toPx(0, TIP_Y + 0.22);
    const tg = c.createRadialGradient(tx, ty, 10, tx, ty, 190);
    tg.addColorStop(0, 'rgba(226,128,116,0.35)');
    tg.addColorStop(1, 'rgba(226,128,116,0)');
    c.fillStyle = tg;
    c.fillRect(0, 0, TEX_W, TEX_H);

    for (let i = 0; i < 3200; i++) {
      c.fillStyle = `rgba(140,80,62,${0.04 + Math.random() * 0.07})`;
      c.beginPath();
      c.arc(Math.random() * TEX_W, Math.random() * TEX_H, 0.5 + Math.random() * 1.3, 0, Math.PI * 2);
      c.fill();
    }

    const b = ctx2d(this.skinBump);
    b.fillStyle = 'rgb(128,128,128)';
    b.fillRect(0, 0, TEX_W, TEX_H);
    for (let i = 0; i < 9000; i++) {
      const v = Math.random() < 0.5 ? 95 : 160;
      b.fillStyle = `rgba(${v},${v},${v},0.5)`;
      b.beginPath();
      b.arc(Math.random() * TEX_W, Math.random() * TEX_H, 0.6 + Math.random() * 1.1, 0, Math.PI * 2);
      b.fill();
    }
    const drawWrinkles = (ctx: CanvasRenderingContext2D, color: string, width: number): void => {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      for (let i = 0; i < 8; i++) {
        const yw = -0.92 + i * 0.03 + Math.random() * 0.012;
        const [lx, ly] = toPx(-FW, yw);
        const [mx, my] = toPx(0, yw + 0.03 + Math.random() * 0.02);
        const [rx, ry] = toPx(FW, yw);
        ctx.beginPath();
        ctx.moveTo(lx, ly);
        ctx.quadraticCurveTo(mx, my, rx, ry);
        ctx.stroke();
      }
    };
    drawWrinkles(c, 'rgba(150,86,68,0.22)', 1.3);
    drawWrinkles(b, 'rgba(60,60,60,0.7)', 1.6);
  }

  private paintNailBase(): void {
    const c = ctx2d(this.nailBase);
    const box = nailBox();
    const g = c.createLinearGradient(0, box.y + box.h, 0, box.y);
    g.addColorStop(0, '#e9a89c');
    g.addColorStop(0.5, '#efb4a8');
    g.addColorStop(1, '#f1bcae');
    c.fillStyle = g;
    c.fillRect(0, 0, TEX_W, TEX_H);

    // Lúnula
    const [lx, ly] = toPx(0, BASE_Y + 0.02);
    const lr = NW * 0.62 * (TEX_W / WORLD_W);
    c.save();
    c.translate(lx, ly);
    c.scale(1, 0.62);
    const lg = c.createRadialGradient(0, 0, 10, 0, 0, lr);
    lg.addColorStop(0, 'rgba(250,234,228,0.85)');
    lg.addColorStop(0.75, 'rgba(250,234,228,0.55)');
    lg.addColorStop(1, 'rgba(250,234,228,0)');
    c.fillStyle = lg;
    c.beginPath();
    c.arc(0, 0, lr, 0, Math.PI * 2);
    c.fill();
    c.restore();

    // Borda livre marfim, com a linha do sorriso
    c.beginPath();
    const steps = 40;
    for (let i = 0; i <= steps; i++) {
      const x = -NW * 1.1 + (2.2 * NW * i) / steps;
      const [px, py] = toPx(x, FREE_START + 0.035 * (1 - (x / NW) ** 2));
      if (i === 0) c.moveTo(px, py);
      else c.lineTo(px, py);
    }
    c.lineTo(TEX_W, 0);
    c.lineTo(0, 0);
    c.closePath();
    const fg = c.createLinearGradient(0, toPx(0, FREE_START)[1], 0, toPx(0, NAIL_TOP)[1]);
    fg.addColorStop(0, '#f3e9de');
    fg.addColorStop(1, '#ebdfcd');
    c.fillStyle = fg;
    c.fill();
    c.strokeStyle = 'rgba(255,255,255,0.6)';
    c.lineWidth = 3;
    c.stroke();

    for (let i = 0; i < 46; i++) {
      const x = -NW + (2 * NW * i) / 45 + (Math.random() - 0.5) * 0.004;
      const [px, py0] = toPx(x, BASE_Y);
      const [, py1] = toPx(x, NAIL_TOP);
      c.strokeStyle = Math.random() < 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(150,80,70,0.04)';
      c.lineWidth = 1 + Math.random() * 1.5;
      c.beginPath();
      c.moveTo(px, py0);
      c.lineTo(px, py1);
      c.stroke();
    }
  }

  /** Dobras de pele sobre a raiz e as laterais da unha, com uma sombra fina. */
  private paintFolds(): void {
    const skin = ctx2d(this.skinBase).getImageData(0, 0, TEX_W, TEX_H).data;
    const c = ctx2d(this.folds);
    const img = c.createImageData(TEX_W, TEX_H);
    const box = nailBox();
    const smooth = (e0: number, e1: number, v: number): number => {
      const t = Math.max(0, Math.min(1, (v - e0) / (e1 - e0)));
      return t * t * (3 - 2 * t);
    };
    const px0 = Math.max(0, Math.floor(box.x) - 4);
    const px1 = Math.min(TEX_W - 1, Math.ceil(box.x + box.w) + 4);
    const py0 = Math.max(0, Math.floor(box.y));
    const py1 = Math.min(TEX_H - 1, Math.ceil(box.y + box.h) + 4);
    for (let py = py0; py <= py1; py++) {
      for (let px = px0; px <= px1; px++) {
        const [x, y] = toWorld(px + 0.5, py + 0.5);
        const dy = y - baseCurve(x);
        let fold = dy < 0 ? 1 : 1 - smooth(0, 0.028, dy);
        let shadow = Math.exp(-(((dy - 0.034) / 0.012) ** 2)) * 0.32;
        if (y < FREE_START) {
          const dx = NW - Math.abs(x);
          const fade = 1 - smooth(FREE_START - 0.1, FREE_START, y);
          fold = Math.max(fold, (1 - smooth(0, 0.016, dx)) * fade);
          shadow = Math.max(shadow, Math.exp(-(((dx - 0.02) / 0.009) ** 2)) * 0.25 * fade);
        }
        const a = Math.max(fold, shadow);
        if (a < 0.004) continue;
        const dark = 1 - 0.45 * (shadow / a) * (1 - fold);
        const j = (py * TEX_W + px) * 4;
        img.data[j] = skin[j] * dark;
        img.data[j + 1] = skin[j + 1] * dark;
        img.data[j + 2] = skin[j + 2] * dark;
        img.data[j + 3] = a * 255;
      }
    }
    c.putImageData(img, 0, 0);
  }
}

// ---------------------------------------------------------------------------
// Um dedo
// ---------------------------------------------------------------------------

export class Finger {
  readonly group = new THREE.Group();
  readonly paint = new PaintSim();
  readonly nailMask = makeCanvas();
  readonly old = makeCanvas();
  readonly cuticle = makeCanvas();
  readonly rough = makeCanvas();
  readonly nailColor = makeCanvas(); // base + esmalte velho + cutícula + dobras + machucados + guia

  topcoat = false;
  cuticleInitial = 1;
  injuries: Injury[] = [];
  /** Chamado quando a cliente se machuca (para a interface reagir). */
  onInjury: ((reason: 'cuticula' | 'corte') => void) | null = null;

  private cut = new Float32Array(GW * GH); // quanto de cutícula resta em cada célula
  private damage = new Float32Array(GW * GH); // quanto a pele já sofreu em cada célula
  private lastBleed = 0;
  private guide: [number, number][] | null = null;
  private readonly nailMesh: THREE.Mesh;
  private readonly skinMesh: THREE.Mesh;
  private readonly nailMat: THREE.MeshPhysicalMaterial;
  private readonly paintNailMat: THREE.MeshPhysicalMaterial;
  private readonly nailColorTex: THREE.CanvasTexture;
  private readonly roughTex: THREE.CanvasTexture;
  private readonly nailMaskTex: THREE.CanvasTexture;
  private readonly paintColorTex: THREE.CanvasTexture;
  private readonly paintNormalTex: THREE.CanvasTexture;
  private readonly paintRoughTex: THREE.CanvasTexture;
  private layersDirty = true;
  private maskDirty = true;
  private readonly probe: CanvasRenderingContext2D;

  constructor(readonly shared: FingerShared) {
    this.probe = ctx2d(this.nailMask);
    this.nailColorTex = canvasTex(this.nailColor, true);
    this.roughTex = canvasTex(this.rough, false);
    this.nailMaskTex = canvasTex(this.nailMask, false);
    this.paintColorTex = canvasTex(this.paint.colorCanvas, true);
    this.paintNormalTex = canvasTex(this.paint.normalCanvas, false);
    this.paintRoughTex = canvasTex(this.paint.roughCanvas, false);

    this.skinMesh = new THREE.Mesh(shared.skinGeo, shared.skinMat);
    this.nailMat = new THREE.MeshPhysicalMaterial({
      map: this.nailColorTex,
      roughnessMap: this.roughTex,
      roughness: 1,
      clearcoat: 0,
      clearcoatRoughness: 0.04,
      alphaMap: this.nailMaskTex,
      alphaTest: 0.5,
      side: THREE.DoubleSide,
    });
    this.nailMesh = new THREE.Mesh(shared.nailGeo, this.nailMat);

    // Tinta: uma película sobre a pele e outra sobre a unha, com as mesmas texturas.
    const paintProps: THREE.MeshPhysicalMaterialParameters = {
      map: this.paintColorTex,
      normalMap: this.paintNormalTex,
      roughnessMap: this.paintRoughTex,
      roughness: 1,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -4,
    };
    const paintSkin = new THREE.Mesh(
      shared.skinGeo,
      new THREE.MeshPhysicalMaterial({ ...paintProps, alphaMap: shared.fingerMaskTex }),
    );
    this.paintNailMat = new THREE.MeshPhysicalMaterial({
      ...paintProps,
      alphaMap: this.nailMaskTex,
      clearcoat: 0,
      clearcoatRoughness: 0.03,
      side: THREE.DoubleSide,
    });
    const paintNail = new THREE.Mesh(shared.nailGeo, this.paintNailMat);
    paintSkin.renderOrder = 1;
    paintNail.renderOrder = 2;
    const ext = new THREE.Mesh(shared.extGeo, shared.extMat);
    ext.position.y = -WORLD_H / 2 - EXT_H / 2 + 0.01;
    this.group.add(this.skinMesh, this.nailMesh, paintSkin, paintNail, ext);
    this.reset();
  }

  /** Malhas que respondem ao toque (para escolher o dedo na vista da mão). */
  get hitMeshes(): THREE.Object3D[] {
    return [this.skinMesh, this.nailMesh];
  }

  // Camadas por dedo ------------------------------------------------------------

  private paintCuticle(): void {
    const c = ctx2d(this.cuticle);
    c.clearRect(0, 0, TEX_W, TEX_H);
    const ph = [Math.random() * 6, Math.random() * 6, Math.random() * 6];
    const noise = (x: number): number =>
      0.5 + 0.25 * Math.sin(x * 23 + ph[0]) + 0.15 * Math.sin(x * 57 + ph[1]) + 0.1 * Math.sin(x * 131 + ph[2]);
    const steps = 60;
    const lower: [number, number][] = [];
    const upper: [number, number][] = [];
    for (let i = 0; i <= steps; i++) {
      const x = -NW * 1.05 + (2.1 * NW * i) / steps;
      const y0 = baseCurve(x) + 0.015;
      lower.push(toPx(x, y0));
      upper.push(toPx(x, y0 + CUT_BAND * (0.45 + 0.55 * noise(x))));
    }
    c.beginPath();
    lower.forEach(([px, py], i) => (i === 0 ? c.moveTo(px, py) : c.lineTo(px, py)));
    for (let i = upper.length - 1; i >= 0; i--) c.lineTo(upper[i][0], upper[i][1]);
    c.closePath();
    const [, yTop] = toPx(0, BASE_Y + CUT_BAND * 1.3);
    const [, yBot] = toPx(0, BASE_Y);
    const cg = c.createLinearGradient(0, yBot, 0, yTop);
    cg.addColorStop(0, 'rgba(232,186,170,0.85)');
    cg.addColorStop(1, 'rgba(240,206,194,0.5)');
    c.fillStyle = cg;
    c.fill();
    c.strokeStyle = 'rgba(252,236,228,0.6)';
    c.lineWidth = 1.6;
    c.beginPath();
    upper.forEach(([px, py], i) => (i === 0 ? c.moveTo(px, py) : c.lineTo(px, py)));
    c.stroke();
    for (let i = 0; i < 70; i++) {
      const k = Math.floor(Math.random() * steps);
      const t = 0.4 + Math.random() * 0.6;
      const px = lower[k][0] + (upper[k][0] - lower[k][0]) * t;
      const py = lower[k][1] + (upper[k][1] - lower[k][1]) * t;
      c.fillStyle = `rgba(255,244,238,${0.12 + Math.random() * 0.18})`;
      c.beginPath();
      c.ellipse(px, py, 1 + Math.random() * 2.5, 0.6 + Math.random(), Math.random() * Math.PI, 0, Math.PI * 2);
      c.fill();
    }
  }

  private paintOld(): void {
    const c = ctx2d(this.old);
    c.globalCompositeOperation = 'source-over';
    c.clearRect(0, 0, TEX_W, TEX_H);
    c.fillStyle = '#7a1c33';
    c.fillRect(0, 0, TEX_W, TEX_H);
    c.globalCompositeOperation = 'destination-out';
    c.fillStyle = '#000';
    c.beginPath();
    for (let i = 0; i <= 40; i++) {
      const x = -NW * 1.1 + (2.2 * NW * i) / 40;
      const [px, py] = toPx(x, baseCurve(x) + 0.12);
      if (i === 0) c.moveTo(px, py);
      else c.lineTo(px, py);
    }
    c.lineTo(TEX_W, TEX_H);
    c.lineTo(0, TEX_H);
    c.closePath();
    c.fill();
    const chip = (x: number, y: number, size: number): void => {
      const [cx, cy] = toPx(x, y);
      const n = 7 + Math.floor(Math.random() * 5);
      c.beginPath();
      for (let k = 0; k < n; k++) {
        const ang = (k / n) * Math.PI * 2;
        const rad = size * (0.4 + Math.random() * 0.9);
        const px = cx + Math.cos(ang) * rad * 1.4;
        const py = cy + Math.sin(ang) * rad;
        if (k === 0) c.moveTo(px, py);
        else c.lineTo(px, py);
      }
      c.closePath();
      c.fill();
    };
    for (let i = 0; i < 9; i++) chip((Math.random() * 2 - 1) * NW * 0.9, NAIL_TOP - Math.random() * 0.02, 6 + Math.random() * 14);
    for (let i = 0; i < 4; i++) {
      const s = Math.random() < 0.5 ? -1 : 1;
      const y = FREE_START + Math.random() * 0.4;
      chip(s * nailHalfW(y), y, 4 + Math.random() * 8);
    }
    c.globalCompositeOperation = 'source-over';
  }

  /** Cliente chegou: unha longa, esmalte velho, cutícula crescida, sem tinta nova. */
  reset(): void {
    const m = ctx2d(this.nailMask);
    m.clearRect(0, 0, TEX_W, TEX_H);
    m.drawImage(this.shared.nailMaskInitial, 0, 0);
    this.paintOld();
    this.paintCuticle();
    const r = ctx2d(this.rough);
    r.fillStyle = `rgb(${ROUGH_NAIL},${ROUGH_NAIL},${ROUGH_NAIL})`;
    r.fillRect(0, 0, TEX_W, TEX_H);
    this.paint.clear();
    this.updateAllowed();
    this.cuticleInitial = Math.max(1, this.alphaSum(this.cuticle));
    this.loadCutGrid();
    this.damage.fill(0);
    this.injuries = [];
    this.setTopcoat(false);
    this.layersDirty = true;
    this.maskDirty = true;
  }

  private loadCutGrid(): void {
    const s = makeCanvas(GW, GH);
    const c = ctx2d(s);
    c.drawImage(this.cuticle, 0, 0, GW, GH);
    const d = c.getImageData(0, 0, GW, GH).data;
    for (let i = 0; i < GW * GH; i++) this.cut[i] = d[i * 4 + 3] / 255;
  }

  setTopcoat(on: boolean): void {
    const changed = this.topcoat !== on;
    this.topcoat = on;
    this.nailMat.clearcoat = on ? 1 : 0;
    this.paintNailMat.clearcoat = on ? 1 : 0;
    if (changed) {
      this.nailMat.needsUpdate = true;
      this.paintNailMat.needsUpdate = true;
    }
  }

  setGuide(pts: [number, number][] | null): void {
    this.guide = pts;
    this.layersDirty = true;
  }

  // Ferramentas (coordenadas em pixels da textura) ----------------------------

  /** Algodão/cotonete com acetona: remove esmalte velho, tinta nova e sangue. */
  acetoneAt(x: number, y: number, r: number, strength: number): void {
    const c = ctx2d(this.old);
    c.save();
    c.globalCompositeOperation = 'destination-out';
    stamp(c, x, y, r, [0, 0, 0], strength);
    c.restore();
    this.paint.acetone(x * SIM_SCALE, y * SIM_SCALE, r * SIM_SCALE, strength);
    this.layersDirty = true;
  }

  /**
   * Empurrador de cutícula. force: 1 normal; mais rápido = mais força.
   * Insistir onde não há mais cutícula, ou empurrar a pele da dobra, machuca.
   */
  pushAt(x: number, y: number, r: number, force: number): void {
    const c = ctx2d(this.cuticle);
    c.save();
    c.globalCompositeOperation = 'destination-out';
    stamp(c, x, y, r, [0, 0, 0], Math.min(0.6, 0.35 * force));
    c.restore();

    const gx = x / G;
    const gy = y / G;
    const gr = r / G + 0.5;
    for (let j = Math.max(0, Math.floor(gy - gr)); j <= Math.min(GH - 1, Math.ceil(gy + gr)); j++) {
      for (let i = Math.max(0, Math.floor(gx - gr)); i <= Math.min(GW - 1, Math.ceil(gx + gr)); i++) {
        const d = Math.hypot(i + 0.5 - gx, j + 0.5 - gy) / gr;
        if (d >= 1) continue;
        const prof = 1 - d * d;
        const k = j * GW + i;
        this.cut[k] = Math.max(0, this.cut[k] - 0.35 * prof * force);
        const [wx, wy] = toWorld((i + 0.5) * G, (j + 0.5) * G);
        if (Math.abs(wx) > NW * 1.08) continue;
        const rel = wy - baseCurve(wx);
        if (rel > CUT_BAND * 1.5) continue; // longe da cutícula: só unha, não machuca
        const onSkin = rel < 0.012; // dobra de pele
        const bare = onSkin ? 1.5 : this.cut[k] < 0.12 ? 0.6 : 0;
        if (bare === 0) continue;
        this.damage[k] += 0.03 * prof * force * force * bare;
        if (this.damage[k] > 1) {
          const px = (i + 0.5) * G;
          const py = (j + 0.5) * G;
          if (this.injuredNear(px, py)) {
            // Cutucou o machucado de novo: sangra um pouco mais (não conta outro machucado).
            // Com intervalo, senão cada célula raspada vira uma gota e forma uma faixa.
            const now = performance.now();
            if (now - this.lastBleed > 600) {
              const near = this.injuries.find((p) => Math.hypot(p.x - px, p.y - py) < 70);
              const at = near ?? { x: px, y: py };
              this.paint.drop(at.x * SIM_SCALE, at.y * SIM_SCALE, 3, [0.5, 0.02, 0.06], 16);
              this.lastBleed = now;
            }
            this.damage[k] = 0.4;
          } else {
            this.injure(px, py, 'cuticula');
          }
        }
      }
    }
    this.layersDirty = true;
  }

  private injuredNear(x: number, y: number): boolean {
    // Um machucado por região: insistir no mesmo lugar aumenta o sangue, não cria fileira de pontos.
    return this.injuries.some((p) => Math.hypot(p.x - x, p.y - y) < 70);
  }

  /** Machucado: marca vermelha e uma gota de sangue que escorre como líquido. */
  private injure(x: number, y: number, reason: 'cuticula' | 'corte'): void {
    this.injuries.push({ x, y, ang: (Math.random() - 0.5) * 0.6 });
    this.paint.drop(x * SIM_SCALE, y * SIM_SCALE, 4.5, [0.5, 0.02, 0.06], 70);
    for (let k = 0; k < this.damage.length; k++) this.damage[k] *= 0.6;
    this.layersDirty = true;
    this.onInjury?.(reason);
  }

  /** Lixa: na borda livre encurta e dá formato; na superfície deixa a unha áspera. */
  fileAt(x: number, y: number, r: number, grit: 80 | 180 | 240): void {
    const cut = grit === 80 ? 0.5 : grit === 180 ? 0.28 : 0.12;
    const minPy = toPx(0, MIN_TOP)[1];
    const m = ctx2d(this.nailMask);
    m.save();
    m.beginPath();
    m.rect(0, 0, TEX_W, minPy);
    m.clip();
    // Pinta de preto (não apaga com transparência): o 3D lê a COR da máscara, não o alfa.
    stamp(m, x, y, r, [0, 0, 0], cut);
    m.restore();
    const v = grit === 80 ? 225 : grit === 180 ? 180 : 140;
    stamp(ctx2d(this.rough), x, y, r, [v, v, v], 0.05);
    this.maskDirty = true;
    this.layersDirty = true;
  }

  /**
   * Cortador: corta tudo o que está além da linha (lado da ponta), com borda irregular.
   * Cortar rente demais (no leito da unha) machuca.
   */
  cutLine(ax: number, ay: number, bx: number, by: number): boolean {
    const dx = bx - ax;
    const dy = by - ay;
    const len = Math.hypot(dx, dy);
    if (len < 25) return false;
    const ux = dx / len;
    const uy = dy / len;
    let nx = -uy;
    let ny = ux;
    if (ny > 0) {
      nx = -nx;
      ny = -ny;
    }
    // Machucou? A linha passou pelo leito da unha (abaixo da borda livre).
    for (let t = 0; t <= 1; t += 0.05) {
      const px = ax + dx * t;
      const py = ay + dy * t;
      const [wx, wy] = toWorld(px, py);
      if (wy < FREE_START - 0.01 && wy > baseCurve(wx) + 0.05 && Math.abs(wx) < NW * 0.9 && this.nailAt(px, py)) {
        this.injure(px, py, 'corte');
        break;
      }
    }
    const minPy = toPx(0, MIN_TOP)[1];
    const m = ctx2d(this.nailMask);
    m.save();
    m.beginPath();
    m.rect(0, 0, TEX_W, minPy);
    m.clip();
    m.beginPath();
    const ext = 600;
    const n = 80;
    const sx = ax - ux * ext;
    const sy = ay - uy * ext;
    const total = len + 2 * ext;
    for (let i = 0; i <= n; i++) {
      const s = (total * i) / n;
      const j = (Math.random() - 0.5) * 3; // borda irregular do corte
      const px = sx + ux * s + nx * j;
      const py = sy + uy * s + ny * j;
      if (i === 0) m.moveTo(px, py);
      else m.lineTo(px, py);
    }
    m.lineTo(sx + ux * total + nx * 2000, sy + uy * total + ny * 2000);
    m.lineTo(sx + nx * 2000, sy + ny * 2000);
    m.closePath();
    m.fillStyle = '#000';
    m.fill();
    m.restore();
    this.maskDirty = true;
    this.updateAllowed();
    return true;
  }

  buffAt(x: number, y: number, r: number): void {
    stamp(ctx2d(this.rough), x, y, r, [26, 26, 26], 0.06);
    this.layersDirty = true;
  }

  /**
   * Lascas soltas: pedacinhos de unha que a lixa ou o corte separaram do resto caem fora.
   * Percorre a unha a partir do centro; o que não está ligado a ela some da máscara.
   */
  private dropLooseBits(): void {
    const m = ctx2d(this.nailMask);
    const img = m.getImageData(0, 0, TEX_W, TEX_H);
    const d = img.data;
    const solid = (i: number): boolean => d[i * 4] >= 128; // o 3D só mostra acima de 0.5
    const [cx, cy] = toPx(0, (BASE_Y + FREE_START) / 2);
    const start = Math.round(cy) * TEX_W + Math.round(cx);
    if (!solid(start)) return;
    const seen = new Uint8Array(TEX_W * TEX_H);
    const stack = new Int32Array(TEX_W * TEX_H);
    let top = 0;
    stack[top++] = start;
    seen[start] = 1;
    while (top > 0) {
      const i = stack[--top];
      const x = i % TEX_W;
      const nb = [x > 0 ? i - 1 : -1, x < TEX_W - 1 ? i + 1 : -1, i - TEX_W, i + TEX_W];
      for (const k of nb) {
        if (k < 0 || k >= seen.length || seen[k] || !solid(k)) continue;
        seen[k] = 1;
        stack[top++] = k;
      }
    }
    let changed = false;
    for (let i = 0; i < seen.length; i++) {
      if (seen[i] || !solid(i)) continue;
      d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = 0;
      changed = true;
    }
    if (!changed) return;
    m.putImageData(img, 0, 0);
    this.maskDirty = true;
    this.layersDirty = true;
  }

  /** Remove a tinta que ficou no ar (ex.: depois de lixar ou cortar). */
  updateAllowed(): void {
    this.dropLooseBits();
    const small = makeCanvas(SIM_W, SIM_H);
    const c = ctx2d(small);
    c.drawImage(this.shared.fingerMask, 0, 0, SIM_W, SIM_H);
    c.globalCompositeOperation = 'lighten';
    c.drawImage(this.nailMask, 0, 0, SIM_W, SIM_H);
    const d = c.getImageData(0, 0, SIM_W, SIM_H).data;
    const allowed = new Uint8Array(SIM_W * SIM_H);
    for (let i = 0; i < allowed.length; i++) allowed[i] = d[i * 4] > 100 ? 1 : 0;
    this.paint.setAllowed(allowed);
  }

  // Toque -> textura ------------------------------------------------------------

  /** Ponto da textura sob o dedo do jogador. onNailPlane: usa a altura da unha mesmo fora dela. */
  pick(ray: THREE.Raycaster, onNailPlane: boolean): { x: number; y: number } | null {
    const hn = ray.intersectObject(this.nailMesh, false)[0];
    if (hn?.uv) {
      const x = hn.uv.x * TEX_W;
      const y = (1 - hn.uv.y) * TEX_H;
      if (onNailPlane || this.nailAt(x, y)) return { x, y };
    }
    const hs = ray.intersectObject(this.skinMesh, false)[0];
    if (hs?.uv) return { x: hs.uv.x * TEX_W, y: (1 - hs.uv.y) * TEX_H };
    return null;
  }

  /** O ponto (px da textura) é pele ou unha deste dedo? (o plano do dedo é maior que o dedo) */
  surfaceAt(x: number, y: number): boolean {
    if (x < 0 || y < 0 || x >= TEX_W || y >= TEX_H) return false;
    if (this.nailAt(x, y)) return true;
    return ctx2d(this.shared.fingerMask).getImageData(Math.floor(x), Math.floor(y), 1, 1).data[0] > 127;
  }

  nailAt(x: number, y: number): boolean {
    if (x < 0 || y < 0 || x >= TEX_W || y >= TEX_H) return false;
    return this.probe.getImageData(Math.floor(x), Math.floor(y), 1, 1).data[0] > 127;
  }

  // Quadro --------------------------------------------------------------------

  /** blow > 1: assoprando (o esmalte comum seca mais rápido). */
  update(dt: number, blow = 1): void {
    this.paint.step(dt, blow);
    if (this.paint.render()) {
      this.paintColorTex.needsUpdate = true;
      this.paintNormalTex.needsUpdate = true;
      this.paintRoughTex.needsUpdate = true;
    }
    if (this.layersDirty) this.composeLayers();
    if (this.maskDirty) {
      this.nailMaskTex.needsUpdate = true;
      this.maskDirty = false;
    }
  }

  composeLayers(): void {
    const c = ctx2d(this.nailColor);
    c.clearRect(0, 0, TEX_W, TEX_H);
    c.drawImage(this.shared.nailBase, 0, 0);
    c.drawImage(this.old, 0, 0);
    c.drawImage(this.cuticle, 0, 0);
    c.drawImage(this.shared.folds, 0, 0);
    for (const p of this.injuries) {
      // Corte: linha fina vermelho-escura com a pele irritada em volta.
      const g = c.createRadialGradient(p.x, p.y, 1, p.x, p.y, 12);
      g.addColorStop(0, 'rgba(205,60,70,0.45)');
      g.addColorStop(1, 'rgba(205,60,70,0)');
      c.fillStyle = g;
      c.beginPath();
      c.arc(p.x, p.y, 12, 0, Math.PI * 2);
      c.fill();
      c.strokeStyle = 'rgba(120,10,22,0.9)';
      c.lineWidth = 1.6;
      c.beginPath();
      c.moveTo(p.x - 6 * Math.cos(p.ang), p.y - 6 * Math.sin(p.ang));
      c.lineTo(p.x + 6 * Math.cos(p.ang), p.y + 6 * Math.sin(p.ang));
      c.stroke();
    }
    if (this.guide) {
      c.save();
      c.setLineDash([7, 6]);
      c.lineWidth = 2;
      c.strokeStyle = 'rgba(255,255,255,0.85)';
      c.shadowColor = 'rgba(0,0,0,0.35)';
      c.shadowBlur = 2;
      c.beginPath();
      this.guide.forEach(([px, py], i) => (i === 0 ? c.moveTo(px, py) : c.lineTo(px, py)));
      c.stroke();
      c.restore();
    }
    this.nailColorTex.needsUpdate = true;
    this.roughTex.needsUpdate = true;
    this.layersDirty = false;
  }

  alphaSum(cv: HTMLCanvasElement): number {
    const s = makeCanvas(64, 112);
    const c = ctx2d(s);
    c.drawImage(cv, 0, 0, 64, 112);
    const d = c.getImageData(0, 0, 64, 112).data;
    let sum = 0;
    for (let i = 3; i < d.length; i += 4) sum += d[i];
    return sum / 255;
  }

  // Desfazer -------------------------------------------------------------------

  snapshot(index: number, layers: Layer[]): Snap {
    const out: Partial<Record<Layer, ImageData>> = {};
    for (const l of layers) out[l] = ctx2d(this.layerCanvas(l)).getImageData(0, 0, TEX_W, TEX_H);
    return {
      finger: index,
      layers: out,
      paint: this.paint.snapshot(),
      injuries: this.injuries.slice(),
      cut: this.cut.slice(),
      damage: this.damage.slice(),
    };
  }

  restore(s: Snap): void {
    for (const [l, img] of Object.entries(s.layers) as [Layer, ImageData][]) {
      ctx2d(this.layerCanvas(l)).putImageData(img, 0, 0);
    }
    this.paint.restore(s.paint);
    this.injuries = s.injuries.slice();
    this.cut.set(s.cut);
    this.damage.set(s.damage);
    if (s.layers.nailMask) this.maskDirty = true;
    this.updateAllowed();
    this.layersDirty = true;
  }

  private layerCanvas(l: Layer): HTMLCanvasElement {
    switch (l) {
      case 'old':
        return this.old;
      case 'cuticle':
        return this.cuticle;
      case 'nailMask':
        return this.nailMask;
      case 'rough':
        return this.rough;
    }
  }

  // Pincel ----------------------------------------------------------------------

  beginBrush(hex: string | null, finish: Finish, r: number): void {
    const cells = r * SIM_SCALE;
    this.paint.beginStroke(hex, finish, (cells / 15) ** 2);
  }

  brush(x0: number, y0: number, x1: number, y1: number, r: number): void {
    this.paint.brushPath(x0 * SIM_SCALE, y0 * SIM_SCALE, x1 * SIM_SCALE, y1 * SIM_SCALE, r * SIM_SCALE);
  }
}

export { TEX_W, TEX_H, SIM_H };
