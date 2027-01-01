import * as THREE from 'three';
import { Finger, FingerShared } from './finger';
import { TEX_W, TEX_H } from './anatomy';

export const FINGER_NAMES = ['Polegar', 'Indicador', 'Médio', 'Anelar', 'Mínimo'];

// Posição de cada dedo na mão (unidades do mundo, mão espalmada vista de cima).
const LAYOUT = [
  { x: 2.0, y: -1.9, rot: -0.62, sx: 1.2, sy: 0.9 }, // polegar: mais largo, mais baixo, inclinado
  { x: 0.82, y: -0.1, rot: -0.05, sx: 0.96, sy: 0.96 },
  { x: 0, y: 0.08, rot: 0, sx: 1, sy: 1 },
  { x: -0.8, y: -0.06, rot: 0.05, sx: 0.94, sy: 0.94 },
  { x: -1.56, y: -0.42, rot: 0.13, sx: 0.8, sy: 0.8 },
];

// Palma (dorso da mão): larga nos nós dos dedos, afina até o punho, que sai da tela.
const PALM_RX = 2.05;
const PALM_RY = 1.75;
const PALM_TOP = -1.9; // onde os dedos nascem

function smooth(a: number, b: number, x: number): number {
  const k = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return k * k * (3 - 2 * k);
}

/**
 * Silhueta da palma. u em [-1,1] (polegar em +1), v em [-1,1] (dedos em +1).
 * Retorna < 1 dentro da mão (0 no meio), >= 1 fora.
 */
function palmShape(u: number, v: number): number {
  const t = (v + 1) / 2; // 0 = punho, 1 = nós dos dedos
  const width = 0.58 + 0.42 * smooth(0.1, 0.72, t);
  const thenar = 0.12 * Math.exp(-(((t - 0.55) / 0.2) ** 2)); // volume na base do polegar
  const w = u < 0 ? width : width + thenar;
  return Math.pow(Math.abs(u) / w, 3) + Math.pow(Math.max(0, v), 8);
}

function palmMesh(material: THREE.Material): THREE.Mesh {
  const geo = new THREE.PlaneGeometry(PALM_RX * 2, PALM_RY * 2, 90, 72);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const s = palmShape(pos.getX(i) / PALM_RX, pos.getY(i) / PALM_RY);
    pos.setZ(i, s < 1 ? 0.235 * Math.sqrt(1 - s) : -0.05);
  }
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, material);
  mesh.position.set(0.15, PALM_TOP - PALM_RY, -0.005);
  return mesh;
}

function palmMaterial(): THREE.MeshPhysicalMaterial {
  const W = 256;
  const H = 220;
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const c = cv.getContext('2d');
  if (!c) throw new Error('Canvas 2D indisponível');
  const g = c.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#d49a82'); // emenda com a base dos dedos
  g.addColorStop(1, '#c98f78');
  c.fillStyle = g;
  c.fillRect(0, 0, W, H);
  // Nós dos dedos: leve vermelhidão logo abaixo de onde cada dedo nasce.
  for (const l of LAYOUT.slice(1)) {
    const kx = ((l.x - 0.15) / PALM_RX + 1) * (W / 2);
    const rg = c.createRadialGradient(kx, 16, 2, kx, 16, 26);
    rg.addColorStop(0, 'rgba(200,110,96,0.35)');
    rg.addColorStop(1, 'rgba(200,110,96,0)');
    c.fillStyle = rg;
    c.fillRect(0, 0, W, H);
  }
  // Tendões: faixas claras suaves do punho para os dedos.
  c.strokeStyle = 'rgba(236,190,170,0.18)';
  c.lineWidth = 7;
  for (const l of LAYOUT.slice(1)) {
    const kx = ((l.x - 0.15) / PALM_RX + 1) * (W / 2);
    c.beginPath();
    c.moveTo(kx, 20);
    c.quadraticCurveTo(kx * 0.85 + W * 0.075, H * 0.5, W * 0.45 + (kx - W / 2) * 0.35, H);
    c.stroke();
  }
  for (let i = 0; i < 1400; i++) {
    c.fillStyle = `rgba(140,80,62,${0.04 + Math.random() * 0.06})`;
    c.fillRect(Math.random() * W, Math.random() * H, 1, 1);
  }
  // Recorte com a silhueta da mão (fora fica transparente)
  const mask = document.createElement('canvas');
  mask.width = W;
  mask.height = H;
  const m = mask.getContext('2d');
  if (!m) throw new Error('Canvas 2D indisponível');
  const img = m.createImageData(W, H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const u = ((x + 0.5) / W) * 2 - 1;
      const v = 1 - ((y + 0.5) / H) * 2;
      const inside = palmShape(u, v) < 1 ? 255 : 0;
      const j = (y * W + x) * 4;
      img.data[j] = img.data[j + 1] = img.data[j + 2] = inside;
      img.data[j + 3] = 255;
    }
  }
  m.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshPhysicalMaterial({
    map: tex,
    alphaMap: new THREE.CanvasTexture(mask),
    alphaTest: 0.5,
    roughness: 0.65,
    sheen: 0.5,
    sheenColor: new THREE.Color('#ffb4a0'),
  });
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
    this.group.add(palmMesh(palmMaterial()));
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
