// Som 100% sintetizado (Web Audio). Sem arquivos externos por enquanto.
// Sons graves e suaves (nada de chiado agudo). O volume acompanha a velocidade do gesto.

type Kind = 'sand' | 'brush' | 'wipe' | 'blow';

interface Engine {
  ac: AudioContext;
  filter: BiquadFilterNode;
  gain: GainNode;
  lfo: OscillatorNode;
  lfoGain: GainNode;
  base: number; // volume base do tipo de som atual
}

let engine: Engine | null = null;
let intensity = 0.5; // 0 parado, 1 gesto rápido

function ensure(): Engine | null {
  if (engine) {
    if (engine.ac.state === 'suspended') void engine.ac.resume();
    return engine;
  }
  const Ctor =
    window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  const ac = new Ctor();

  // Ruído em loop (base dos sons de atrito).
  const len = ac.sampleRate * 2;
  const buf = ac.createBuffer(1, len, ac.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  const src = ac.createBufferSource();
  src.buffer = buf;
  src.loop = true;

  const filter = ac.createBiquadFilter();
  const gain = ac.createGain();
  gain.gain.value = 0;

  // LFO modula o volume: dá textura suave em vez de um chiado constante.
  const lfo = ac.createOscillator();
  lfo.frequency.value = 2;
  const lfoGain = ac.createGain();
  lfoGain.gain.value = 0;
  lfo.connect(lfoGain).connect(gain.gain);
  lfo.start();

  src.connect(filter).connect(gain).connect(ac.destination);
  src.start();

  engine = { ac, filter, gain, lfo, lfoGain, base: 0 };
  return engine;
}

// Tipo de filtro, frequência, qualidade, volume base, frequência da textura (LFO).
// Frequências baixas: o som é de tecido e líquido, não de metal ou papel.
const KIND: Record<Kind, { type: BiquadFilterType; f: number; q: number; g: number; lfo: number }> = {
  sand: { type: 'bandpass', f: 900, q: 0.9, g: 0.07, lfo: 9 }, // lixa: grão leve, sem arranhar
  brush: { type: 'lowpass', f: 450, q: 0.3, g: 0.03, lfo: 1.2 }, // pincel molhado: arrasto macio
  wipe: { type: 'lowpass', f: 350, q: 0.3, g: 0.045, lfo: 0.9 }, // algodão: vai e vem macio
  blow: { type: 'lowpass', f: 260, q: 0.2, g: 0.09, lfo: 0.6 }, // sopro: vento suave
};

function blip(freqFrom: number, freqTo: number, dur: number, vol: number, type: OscillatorType = 'sine'): void {
  const e = ensure();
  if (!e) return;
  const c = e.ac;
  const o = c.createOscillator();
  const g = c.createGain();
  const t = c.currentTime;
  o.type = type;
  o.frequency.setValueAtTime(freqFrom, t);
  o.frequency.exponentialRampToValueAtTime(freqTo, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(c.destination);
  o.start(t);
  o.stop(t + dur + 0.02);
}

/** A cliente reclama: tom curto descendente. */
export function ouch(): void {
  blip(520, 180, 0.22, 0.09, 'triangle');
}

/** Estalo do cortador de unha. */
export function snip(): void {
  blip(2400, 900, 0.04, 0.08, 'square');
  setTimeout(() => blip(1800, 700, 0.03, 0.05, 'square'), 45);
}

let uvNodes: { o1: OscillatorNode; o2: OscillatorNode; g: GainNode } | null = null;

/** Zumbido grave da cabine UV. */
export function uvStart(): void {
  const e = ensure();
  if (!e || uvNodes) return;
  const c = e.ac;
  const o1 = c.createOscillator();
  const o2 = c.createOscillator();
  const g = c.createGain();
  o1.frequency.value = 110;
  o2.frequency.value = 221;
  g.gain.value = 0.0001;
  g.gain.exponentialRampToValueAtTime(0.035, c.currentTime + 0.3);
  o1.connect(g);
  o2.connect(g);
  g.connect(c.destination);
  o1.start();
  o2.start();
  uvNodes = { o1, o2, g };
}

export function uvStop(): void {
  if (!engine || !uvNodes) return;
  const { o1, o2, g } = uvNodes;
  const t = engine.ac.currentTime;
  g.gain.setTargetAtTime(0.0001, t, 0.08);
  o1.stop(t + 0.5);
  o2.stop(t + 0.5);
  uvNodes = null;
}

function applyLevel(e: Engine): void {
  const t = e.ac.currentTime;
  const v = 0.25 + 0.75 * intensity; // nunca zera enquanto o gesto continua
  e.gain.gain.setTargetAtTime(e.base * v, t, 0.04);
  e.lfoGain.gain.setTargetAtTime(e.base * v * 0.8, t, 0.04);
}

export function startScrub(kind: Kind): void {
  const e = ensure();
  if (!e) return;
  const k = KIND[kind];
  const t = e.ac.currentTime;
  e.filter.type = k.type;
  e.filter.frequency.setTargetAtTime(k.f, t, 0.02);
  e.filter.Q.setTargetAtTime(k.q, t, 0.02);
  e.lfo.frequency.setTargetAtTime(k.lfo, t, 0.05);
  e.base = k.g;
  applyLevel(e);
}

/** Volume segue a velocidade do dedo: 0 parado, 1 gesto rápido. */
export function setIntensity(v: number): void {
  intensity = Math.max(0, Math.min(1, v));
  if (engine && engine.base > 0) applyLevel(engine);
}

export function stopScrub(): void {
  if (!engine) return;
  const t = engine.ac.currentTime;
  engine.base = 0;
  engine.gain.gain.setTargetAtTime(0, t, 0.06);
  engine.lfoGain.gain.setTargetAtTime(0, t, 0.06);
}

export function tick(): void {
  const e = ensure();
  if (!e) return;
  const o = e.ac.createOscillator();
  const g = e.ac.createGain();
  const t = e.ac.currentTime;
  o.type = 'sine';
  o.frequency.setValueAtTime(600, t);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.03, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.1);
  o.connect(g).connect(e.ac.destination);
  o.start(t);
  o.stop(t + 0.11);
}

export function chime(): void {
  const e = ensure();
  if (!e) return;
  const c = e.ac;
  [523.25, 659.25, 783.99].forEach((f, i) => {
    const o = c.createOscillator();
    const g = c.createGain();
    const t = c.currentTime + i * 0.09;
    o.type = 'sine';
    o.frequency.value = f;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.12, t + 0.03);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.7);
    o.connect(g).connect(c.destination);
    o.start(t);
    o.stop(t + 0.75);
  });
}
