// Simulação do esmalte como um FILME LÍQUIDO de espessura variável (grade 2D).
//
// Cada célula guarda: espessura (h), cor do pigmento, quanto está molhada, fosco e glitter.
// - O pincel tem um reservatório: deposita tinta (mais no começo, menos no fim)
//   e arrasta a tinta molhada que encontra. Por isso dá para espalhar.
// - Enquanto molhada, a tinta flui do grosso para o fino (nivelamento), com
//   mobilidade proporcional a h² (filme fino quase não anda: borda firme; excesso escorre).
// - Opacidade = 1 - e^(-k·h): camada fina é translúcida, camada grossa é opaca.
// - O relevo (gradiente de h) vira normal map: a luz pega nas estrias e na borda.
//
// Referências: IMPaSTo (Baxter et al. 2004), Wetbrush (Chen et al. 2015),
// Fluid Paint (david.li/paint), modelos de thin film (equação de lubrificação).

export const SIM_W = 256;
export const SIM_H = 448;
const N = SIM_W * SIM_H;

/** gel: não seca no ar; só cura na cabine UV (e então fica vítreo e duro). */
export type Finish = 'cremoso' | 'glitter' | 'fosco' | 'gel';

const LOAD = 9000; // tinta que o pincel carrega a cada "mergulho" no vidro
const DEPOSIT = 0.05; // fração do reservatório depositada a cada passo
const FIRST_DROP = 0.08; // gota inicial ao encostar o pincel
const PICKUP = 0.16; // fração da tinta molhada que o pincel arrasta
const FLOW = 0.2; // velocidade de nivelamento
const DRY_SECONDS = 7; // tempo até secar
const OPACITY_K = 3.2;
const NORMAL_STRENGTH = 2.4;
const MAX_H = 3;

interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

function emptyBox(): Box {
  return { x0: SIM_W, y0: SIM_H, x1: -1, y1: -1 };
}

function grow(b: Box, x0: number, y0: number, x1: number, y1: number): void {
  b.x0 = Math.max(0, Math.min(b.x0, Math.floor(x0)));
  b.y0 = Math.max(0, Math.min(b.y0, Math.floor(y0)));
  b.x1 = Math.min(SIM_W - 1, Math.max(b.x1, Math.ceil(x1)));
  b.y1 = Math.min(SIM_H - 1, Math.max(b.y1, Math.ceil(y1)));
}

function isEmpty(b: Box): boolean {
  return b.x1 < b.x0 || b.y1 < b.y0;
}

function makeCanvas(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = SIM_W;
  c.height = SIM_H;
  return c;
}

function hexToUnit(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

export class PaintSim {
  readonly h = new Float32Array(N);
  readonly cr = new Float32Array(N);
  readonly cg = new Float32Array(N);
  readonly cb = new Float32Array(N);
  readonly wet = new Float32Array(N);
  readonly matte = new Float32Array(N);
  readonly gel = new Float32Array(N); // 0..1: quanto da tinta da célula é gel
  readonly cured = new Uint8Array(N); // gel já curado na cabine UV
  readonly sparkle = new Uint8Array(N);
  /** Onde a tinta pode existir (pele + unha). Fora disso (ar), não há tinta. */
  allowed: Uint8Array = new Uint8Array(N).fill(1);

  readonly colorCanvas = makeCanvas();
  readonly normalCanvas = makeCanvas();
  readonly roughCanvas = makeCanvas();
  private readonly colorImg: ImageData;
  private readonly normalImg: ImageData;
  private readonly roughImg: ImageData;

  // Buffers de fluxo (reaproveitados a cada quadro)
  private readonly dH = new Float32Array(N);
  private readonly dR = new Float32Array(N);
  private readonly dG = new Float32Array(N);
  private readonly dB = new Float32Array(N);

  private wetBox = emptyBox();
  private renderBox = emptyBox();

  // Reservatório do pincel
  private res = { amt: 0, r: 0, g: 0, b: 0, matte: 0, gel: 0, glitter: false };
  private phase = 0;
  private strokeStarted = false;
  private dirX = 0;
  private dirY = -1;

  constructor() {
    this.colorImg = new ImageData(SIM_W, SIM_H);
    this.normalImg = new ImageData(SIM_W, SIM_H);
    this.roughImg = new ImageData(SIM_W, SIM_H);
    this.clear();
  }

  clear(): void {
    this.h.fill(0);
    this.wet.fill(0);
    this.matte.fill(0);
    this.gel.fill(0);
    this.cured.fill(0);
    this.sparkle.fill(0);
    this.cr.fill(0);
    this.cg.fill(0);
    this.cb.fill(0);
    this.wetBox = emptyBox();
    this.renderBox = { x0: 0, y0: 0, x1: SIM_W - 1, y1: SIM_H - 1 };
  }

  /** Define onde a tinta pode ficar; apaga a tinta que ficou no ar (ex.: unha lixada). */
  setAllowed(mask: Uint8Array): void {
    this.allowed = mask;
    for (let i = 0; i < N; i++) {
      if (!mask[i] && this.h[i] > 0) {
        this.h[i] = 0;
        this.sparkle[i] = 0;
      }
    }
    this.renderBox = { x0: 0, y0: 0, x1: SIM_W - 1, y1: SIM_H - 1 };
  }

  get isWet(): boolean {
    return !isEmpty(this.wetBox);
  }

  // Pincel -----------------------------------------------------------------

  /**
   * hex = null: pincel sem tinta (ferramenta Espalhar).
   * loadScale: pincel menor carrega menos tinta (mesma espessura por área).
   */
  beginStroke(hex: string | null, finish: Finish, loadScale = 1): void {
    if (hex) {
      const [r, g, b] = hexToUnit(hex);
      this.res = {
        amt: LOAD * loadScale,
        r,
        g,
        b,
        matte: finish === 'fosco' ? 1 : 0,
        gel: finish === 'gel' ? 1 : 0,
        glitter: finish === 'glitter',
      };
    } else {
      this.res = { amt: 0, r: 0, g: 0, b: 0, matte: 0, gel: 0, glitter: false };
    }
    this.phase = Math.random() * Math.PI * 2;
    this.strokeStarted = false;
  }

  /** Arrasta o pincel de (x0,y0) a (x1,y1), em células da grade. r = raio em células. */
  brushPath(x0: number, y0: number, x1: number, y1: number, r: number): void {
    const dx = x1 - x0;
    const dy = y1 - y0;
    const len = Math.hypot(dx, dy);
    if (len > 0.01) {
      this.dirX = dx / len;
      this.dirY = dy / len;
    }
    if (!this.strokeStarted) {
      this.strokeStarted = true;
      this.dab(x0, y0, r, FIRST_DROP);
    }
    const step = Math.max(0.75, r * 0.35);
    const n = Math.max(1, Math.ceil(len / step));
    for (let i = 1; i <= n; i++) {
      const t = i / n;
      this.dab(x0 + dx * t, y0 + dy * t, r, DEPOSIT);
    }
  }

  /** Um toque do pincel: arrasta a tinta molhada embaixo dele e deposita do reservatório. */
  private dab(cx: number, cy: number, r: number, depositFrac: number): void {
    const x0 = Math.max(0, Math.floor(cx - r));
    const x1 = Math.min(SIM_W - 1, Math.ceil(cx + r));
    const y0 = Math.max(0, Math.floor(cy - r));
    const y1 = Math.min(SIM_H - 1, Math.ceil(cy + r));
    const area = 0.83 * Math.PI * r * r;
    const res = this.res;
    const give = res.amt * depositFrac; // quanto sai do pincel neste toque
    let pickAmt = 0;
    let pickR = 0;
    let pickG = 0;
    let pickB = 0;
    let given = 0;
    const px = -this.dirY;
    const py = this.dirX;

    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const i = y * SIM_W + x;
        if (!this.allowed[i]) continue;
        const ddx = x - cx;
        const ddy = y - cy;
        const d = Math.sqrt(ddx * ddx + ddy * ddy) / r;
        if (d >= 1) continue;
        const d2 = d * d;
        const prof = 1 - d2 * d2; // pincel achatado: topo plano, borda rápida

        // 1) arrasta a tinta molhada (vai para o reservatório e será redepositada à frente)
        const hi = this.h[i];
        if (hi > 0 && this.wet[i] > 0) {
          const take = hi * this.wet[i] * PICKUP * prof;
          this.h[i] = hi - take;
          pickAmt += take;
          pickR += take * this.cr[i];
          pickG += take * this.cg[i];
          pickB += take * this.cb[i];
        }

        // 2) deposita do reservatório, com estrias das cerdas (somem ao nivelar)
        if (give > 0) {
          const across = (ddx * px + ddy * py) / r;
          const streak = 0.8 + 0.2 * Math.sin(across * 11 + this.phase);
          const dep = (give * prof * streak) / area;
          if (dep > 0) {
            const h0 = this.h[i];
            const h1 = Math.min(MAX_H, h0 + dep);
            const w = h0 > 1e-4 ? (h1 - h0) / h1 : 1;
            this.cr[i] += (res.r - this.cr[i]) * w;
            this.cg[i] += (res.g - this.cg[i]) * w;
            this.cb[i] += (res.b - this.cb[i]) * w;
            this.matte[i] += (res.matte - this.matte[i]) * w;
            this.gel[i] += (res.gel - this.gel[i]) * w;
            if (res.gel > 0) this.cured[i] = 0; // gel novo por cima precisa de cura de novo
            this.h[i] = h1;
            given += h1 - h0;
            if (res.glitter && Math.random() < dep * 6) this.sparkle[i] = 1;
          }
        }
        if (this.h[i] > 0) this.wet[i] = 1;
      }
    }

    // Atualiza o reservatório: sai o que foi depositado, entra o que foi arrastado (mistura cores).
    res.amt = Math.max(0, res.amt - given);
    if (pickAmt > 0) {
      const tot = res.amt + pickAmt;
      res.r = (res.r * res.amt + pickR) / tot;
      res.g = (res.g * res.amt + pickG) / tot;
      res.b = (res.b * res.amt + pickB) / tot;
      res.amt = tot;
    }
    grow(this.wetBox, x0 - 1, y0 - 1, x1 + 1, y1 + 1);
    grow(this.renderBox, x0 - 1, y0 - 1, x1 + 1, y1 + 1);
  }

  /** Solta um líquido direto na superfície (ex.: gota de sangue de um machucado). */
  drop(cx: number, cy: number, r: number, rgb: [number, number, number], amount: number): void {
    const x0 = Math.max(0, Math.floor(cx - r));
    const x1 = Math.min(SIM_W - 1, Math.ceil(cx + r));
    const y0 = Math.max(0, Math.floor(cy - r));
    const y1 = Math.min(SIM_H - 1, Math.ceil(cy + r));
    const area = 0.5 * Math.PI * r * r;
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const i = y * SIM_W + x;
        if (!this.allowed[i]) continue;
        const d = Math.hypot(x - cx, y - cy) / r;
        if (d >= 1) continue;
        const dep = (amount * (1 - d * d)) / area;
        const h0 = this.h[i];
        const h1 = Math.min(MAX_H, h0 + dep);
        const w = h0 > 1e-4 ? (h1 - h0) / h1 : 1;
        this.cr[i] += (rgb[0] - this.cr[i]) * w;
        this.cg[i] += (rgb[1] - this.cg[i]) * w;
        this.cb[i] += (rgb[2] - this.cb[i]) * w;
        this.matte[i] *= 1 - w;
        this.gel[i] *= 1 - w;
        if (w > 0.5) this.sparkle[i] = 0;
        this.h[i] = h1;
        this.wet[i] = 1;
      }
    }
    grow(this.wetBox, x0 - 1, y0 - 1, x1 + 1, y1 + 1);
    grow(this.renderBox, x0 - 1, y0 - 1, x1 + 1, y1 + 1);
  }

  /** Acetona: dissolve e remove a tinta (seca ou molhada). */
  acetone(cx: number, cy: number, r: number, strength: number): void {
    const x0 = Math.max(0, Math.floor(cx - r));
    const x1 = Math.min(SIM_W - 1, Math.ceil(cx + r));
    const y0 = Math.max(0, Math.floor(cy - r));
    const y1 = Math.min(SIM_H - 1, Math.ceil(cy + r));
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const i = y * SIM_W + x;
        const d = Math.hypot(x - cx, y - cy) / r;
        if (d >= 1 || this.h[i] <= 0) continue;
        const k = strength * (1 - d * d);
        this.h[i] *= 1 - k;
        if (this.h[i] < 0.01) {
          this.h[i] = 0;
          this.sparkle[i] = 0;
        }
      }
    }
    grow(this.renderBox, x0 - 1, y0 - 1, x1 + 1, y1 + 1);
  }

  // Física por quadro --------------------------------------------------------

  /** Nivelamento e secagem. dt em segundos. blow > 1: assoprando (seca mais rápido). */
  step(dt: number, blow = 1): void {
    if (isEmpty(this.wetBox)) return;
    const b = this.wetBox;
    const k = Math.min(0.24, FLOW * dt * 60);
    const { h, wet, allowed, dH, dR, dG, dB } = this;

    // Fluxo entre vizinhos (direita e baixo), guardado em buffers e aplicado depois.
    for (let y = b.y0; y <= b.y1; y++) {
      for (let x = b.x0; x <= b.x1; x++) {
        const i = y * SIM_W + x;
        dH[i] = 0;
        dR[i] = 0;
        dG[i] = 0;
        dB[i] = 0;
      }
    }
    const flux = (i: number, j: number): void => {
      const hi = h[i];
      const hj = h[j];
      if (hi === hj || !allowed[i] || !allowed[j]) return;
      const w = (wet[i] + wet[j]) * 0.5;
      if (w <= 0) return;
      const ha = Math.min(1.2, (hi + hj) * 0.5);
      // Gel é mais viscoso: nivela mais devagar. Gel curado e tinta seca não fluem (w = 0).
      const gelAvg = (this.gel[i] + this.gel[j]) * 0.5;
      let f = k * w * ha * ha * (hi - hj) * (1 - 0.6 * gelAvg);
      // Nunca tira mais de 1/5 da célula de origem (estabilidade).
      if (f > 0) f = Math.min(f, hi * 0.2);
      else f = Math.max(f, -hj * 0.2);
      if (f === 0) return;
      const s = f > 0 ? i : j;
      const a = Math.abs(f);
      const to = f > 0 ? j : i;
      dH[s] -= a;
      dH[to] += a;
      const mr = a * this.cr[s];
      const mg = a * this.cg[s];
      const mb = a * this.cb[s];
      dR[s] -= mr;
      dR[to] += mr;
      dG[s] -= mg;
      dG[to] += mg;
      dB[s] -= mb;
      dB[to] += mb;
    };
    for (let y = b.y0; y <= b.y1; y++) {
      for (let x = b.x0; x <= b.x1; x++) {
        const i = y * SIM_W + x;
        if (x < b.x1) flux(i, i + 1);
        if (y < b.y1) flux(i, i + SIM_W);
      }
    }

    // Aplica o fluxo e seca. Recalcula a área molhada.
    const nb = emptyBox();
    const dry = (dt / DRY_SECONDS) * blow;
    for (let y = b.y0; y <= b.y1; y++) {
      for (let x = b.x0; x <= b.x1; x++) {
        const i = y * SIM_W + x;
        const h0 = h[i];
        const h1 = h0 + dH[i];
        if (dH[i] !== 0) {
          if (h1 > 1e-4) {
            this.cr[i] = Math.min(1, Math.max(0, (this.cr[i] * h0 + dR[i]) / h1));
            this.cg[i] = Math.min(1, Math.max(0, (this.cg[i] * h0 + dG[i]) / h1));
            this.cb[i] = Math.min(1, Math.max(0, (this.cb[i] * h0 + dB[i]) / h1));
            h[i] = h1;
            if (wet[i] <= 0) wet[i] = 0.3; // tinta que chegou numa célula seca chega molhada
          } else {
            h[i] = 0;
          }
        }
        if (wet[i] > 0) {
          // Camada fina seca mais rápido. Gel não curado não seca no ar (nem assoprando).
          const gelHold = this.cured[i] ? 0 : this.gel[i];
          wet[i] = Math.max(0, wet[i] - dry * (1 + 0.5 / (h[i] + 0.25)) * (1 - gelHold));
          if (gelHold > 0.5 && h[i] > 0) wet[i] = Math.max(wet[i], 0.6);
          if (wet[i] > 0) grow(nb, x - 1, y - 1, x + 1, y + 1);
        }
      }
    }
    grow(this.renderBox, b.x0, b.y0, b.x1, b.y1);
    this.wetBox = nb;
  }

  /** Cabine UV: endurece todo o gel (fica vítreo). Esmalte comum não é afetado. */
  cure(): number {
    let n = 0;
    const curing = new Uint8Array(N);
    for (let i = 0; i < N; i++) {
      if (this.h[i] > 0 && this.gel[i] > 0.2 && !this.cured[i]) {
        curing[i] = 1;
        this.cured[i] = 1;
        this.wet[i] = 0;
        // Gel curado ganha profundidade: cor mais densa, como vidro colorido.
        this.cr[i] = Math.pow(this.cr[i], 1.12);
        this.cg[i] = Math.pow(this.cg[i], 1.12);
        this.cb[i] = Math.pow(this.cb[i], 1.12);
        n++;
      }
    }
    if (n === 0) return 0;
    // A superfície se nivela antes de endurecer: marcas do pincel somem, fica espelhada.
    const h = this.h;
    const tmp = new Float32Array(N);
    for (let pass = 0; pass < 12; pass++) {
      tmp.set(h);
      for (let y = 1; y < SIM_H - 1; y++) {
        for (let x = 1; x < SIM_W - 1; x++) {
          const i = y * SIM_W + x;
          if (!curing[i]) continue;
          let s = 0;
          let c = 0;
          for (const k of [i - 1, i + 1, i - SIM_W, i + SIM_W]) {
            if (!curing[k]) continue;
            s += tmp[k];
            c++;
          }
          if (c > 0) h[i] = tmp[i] * 0.4 + (s / c) * 0.6;
        }
      }
    }
    this.renderBox = { x0: 0, y0: 0, x1: SIM_W - 1, y1: SIM_H - 1 };
    return n;
  }

  /** Há gel ainda mole (não curado)? */
  get uncuredGel(): number {
    let n = 0;
    for (let i = 0; i < N; i++) if (this.h[i] > 0.05 && this.gel[i] > 0.5 && !this.cured[i]) n++;
    return n;
  }

  // Renderização -------------------------------------------------------------

  /** Atualiza os canvases de cor, relevo e brilho. Retorna true se algo mudou. */
  render(): boolean {
    const b = this.renderBox;
    if (isEmpty(b)) return false;
    const { h } = this;
    const C = this.colorImg.data;
    const Nn = this.normalImg.data;
    const R = this.roughImg.data;
    for (let y = b.y0; y <= b.y1; y++) {
      for (let x = b.x0; x <= b.x1; x++) {
        const i = y * SIM_W + x;
        const j = i * 4;
        const hi = h[i];
        const a = hi > 0 ? 1 - Math.exp(-hi * OPACITY_K) : 0;
        let r = this.cr[i];
        let g = this.cg[i];
        let bl = this.cb[i];
        let alpha = a;
        if (this.sparkle[i] && hi > 0.05) {
          r = r + (1 - r) * 0.75;
          g = g + (1 - g) * 0.7;
          bl = bl + (1 - bl) * 0.55;
          alpha = Math.max(alpha, 0.95);
        }
        C[j] = r * 255;
        C[j + 1] = g * 255;
        C[j + 2] = bl * 255;
        C[j + 3] = alpha * 255;

        // Relevo: gradiente da espessura. Verde = para cima na textura (v crescente).
        const hl = x > 0 ? h[i - 1] : hi;
        const hr = x < SIM_W - 1 ? h[i + 1] : hi;
        const hu = y > 0 ? h[i - SIM_W] : hi;
        const hd = y < SIM_H - 1 ? h[i + SIM_W] : hi;
        let nx = -(hr - hl) * NORMAL_STRENGTH;
        let ny = -(hu - hd) * NORMAL_STRENGTH;
        const inv = 1 / Math.sqrt(nx * nx + ny * ny + 1);
        nx *= inv;
        ny *= inv;
        Nn[j] = (nx * 0.5 + 0.5) * 255;
        Nn[j + 1] = (ny * 0.5 + 0.5) * 255;
        Nn[j + 2] = (inv * 0.5 + 0.5) * 255;
        Nn[j + 3] = 255;

        // Brilho: esmalte é brilhante (cremoso) ou fosco. Glitter brilha mais.
        let rough = this.sparkle[i] ? 10 : 18 + this.matte[i] * 190;
        // Gel mole tem brilho "de geleia", meio opaco; curado fica vítreo, espelhado.
        if (this.gel[i] > 0.5) rough = this.cured[i] ? 3 : 34;
        R[j] = rough;
        R[j + 1] = rough;
        R[j + 2] = rough;
        R[j + 3] = 255;
      }
    }
    const w = b.x1 - b.x0 + 1;
    const hh = b.y1 - b.y0 + 1;
    const ctx = (c: HTMLCanvasElement): CanvasRenderingContext2D => {
      const x = c.getContext('2d');
      if (!x) throw new Error('Canvas 2D indisponível');
      return x;
    };
    ctx(this.colorCanvas).putImageData(this.colorImg, 0, 0, b.x0, b.y0, w, hh);
    ctx(this.normalCanvas).putImageData(this.normalImg, 0, 0, b.x0, b.y0, w, hh);
    ctx(this.roughCanvas).putImageData(this.roughImg, 0, 0, b.x0, b.y0, w, hh);
    this.renderBox = emptyBox();
    return true;
  }

  // Desfazer -----------------------------------------------------------------

  snapshot(): Float32Array[] {
    return [
      this.h.slice(),
      this.cr.slice(),
      this.cg.slice(),
      this.cb.slice(),
      this.matte.slice(),
      Float32Array.from(this.sparkle),
      this.gel.slice(),
      Float32Array.from(this.cured),
    ];
  }

  restore(s: Float32Array[]): void {
    const [h, r, g, b, m, sp, gl, cu] = s;
    this.gel.set(gl);
    for (let i = 0; i < N; i++) this.cured[i] = cu[i] > 0 ? 1 : 0;
    this.h.set(h);
    this.cr.set(r);
    this.cg.set(g);
    this.cb.set(b);
    this.matte.set(m);
    for (let i = 0; i < N; i++) this.sparkle[i] = sp[i] > 0 ? 1 : 0;
    this.wet.fill(0);
    this.wetBox = emptyBox();
    this.renderBox = { x0: 0, y0: 0, x1: SIM_W - 1, y1: SIM_H - 1 };
  }
}
