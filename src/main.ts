import './style.css';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { Finger, type Layer, type Snap } from './finger';
import { WORLD_W, TEX_W } from './anatomy';
import { Hand, FINGER_NAMES } from './hand';
import type { Finish } from './paint';
import { makeOrder, orderTitle, designBox, orderColors, type Order } from './targets';
import { Client, traitLabel } from './client';
import { scoreHand } from './score';
import * as sfx from './audio';

type Tool = 'clean' | 'swab' | 'push' | 'cutter' | 'file' | 'buff' | 'polish' | 'detail' | 'spread';
type Mode = 'desafio' | 'rapido' | 'livre';
type Step = 'prep' | 'shape' | 'paint';

// Etapas na ordem do salão: preparar, dar formato, pintar.
const STEP_TOOLS: Record<Step, Tool[]> = {
  prep: ['clean', 'swab', 'push'],
  shape: ['cutter', 'file', 'buff'],
  paint: ['polish', 'detail', 'spread'],
};
const stepOf = (t: Tool): Step => ((Object.keys(STEP_TOOLS) as Step[]).find((k) => STEP_TOOLS[k].includes(t)) ?? 'prep');
// No celular o dedo cobre o ponto tocado: a ferramenta age um pouco acima dele (o anel mostra onde).
const TOUCH_OFFSET = 56;
const ZOOM_MAX = 4;

const CHALLENGE_SECONDS = 600; // 10 minutos para as 5 unhas
const QUICK_SECONDS = 90; // modo rápido: 1 unha
const PAY_BASE: Record<Mode, number> = { desafio: 50, rapido: 20, livre: 0 }; // moedas por uma nota 100
const HISTORY_LIMIT = 8;
const UV_MS = 3500;
const BLOW_BOOST = 5;
// Raio de cada ferramenta em pixels da textura (a unha tem ~220 px de largura).
const RADIUS: Record<Tool, number> = {
  clean: 40,
  swab: 11,
  push: 12,
  cutter: 0,
  file: 22,
  buff: 36,
  polish: 30,
  detail: 8,
  spread: 28,
};
const SCRUB: Record<Tool, 'sand' | 'brush' | 'wipe' | null> = {
  clean: 'wipe',
  swab: 'wipe',
  push: 'wipe',
  cutter: null,
  file: 'sand',
  buff: 'wipe',
  polish: 'brush',
  detail: 'brush',
  spread: 'brush',
};
// Camadas que cada ferramenta muda (o desfazer guarda só o necessário).
const LAYERS: Record<Tool, Layer[]> = {
  clean: ['old'],
  swab: ['old'],
  push: ['cuticle'],
  cutter: ['nailMask'],
  file: ['nailMask', 'rough'],
  buff: ['rough'],
  polish: [],
  detail: [],
  spread: [],
};
const HINT: Record<Tool, string> = {
  clean: 'Algodão com acetona: tira o esmalte velho',
  swab: 'Cotonete: limpa tinta e sangue da pele',
  push: 'Cutícula: empurre com calma. Força demais machuca!',
  cutter: 'Cortar: arraste uma linha na ponta. Rente demais machuca',
  file: 'Lixa: dê o formato pedido com paciência',
  buff: 'Buffer: dá brilho à unha natural',
  polish: 'Esmalte: comece perto da cutícula e puxe até a ponta',
  detail: 'Pincel fino: detalhes e acabamento',
  spread: 'Espalhar: arraste o esmalte ainda molhado',
};
const PALETTE = [
  '#e0457b', '#ff8fa3', '#fbf4f1', '#b3122e', '#5b0f22', '#f5c542',
  '#c9b6ff', '#7fd3d1', '#1f1f24', '#2c5f8a', '#d8a0a0', '#c99f88',
];

function el<T extends HTMLElement = HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error(`Elemento #${id} não encontrado`);
  return node as T;
}

// Estado ------------------------------------------------------------------

function loadCoins(): number {
  try {
    return Number(localStorage.getItem('nailpaint.coins') ?? 0) || 0;
  } catch {
    return 0;
  }
}

function saveCoins(): void {
  try {
    localStorage.setItem('nailpaint.coins', String(state.coins));
  } catch {
    /* armazenamento indisponível: segue só na sessão */
  }
}

const state = {
  tool: 'clean' as Tool,
  grit: 180 as 80 | 180 | 240,
  color: PALETTE[0],
  finish: 'cremoso' as Finish,
  mode: 'desafio' as Mode,
  order: null as Order | null,
  active: -1, // -1 = vista da mão inteira
  guide: true,
  roundEnd: 0,
  roundActive: false,
  curing: false,
  blowing: false,
  coins: loadCoins(),
  quickFinger: 2, // a unha do modo rápido
  lastTool: { prep: 'clean', shape: 'cutter', paint: 'polish' } as Record<Step, Tool>,
};

// Zoom e deslocamento da câmera no dedo (pinça com dois dedos, roda do mouse ou botões).
const view = { zoom: 1, panX: 0, panY: 0 };

const history: Snap[] = [];

// A cliente da rodada (não existe no modo livre) e o que ela já viu você terminar.
let client: Client | null = null;
const painted = new Set<number>();
const doneFingers = new Set<number>();
const timed = (): boolean => state.mode !== 'livre';

function hexRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

// Cena 3D -----------------------------------------------------------------

const stage = el('stage');
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.toneMappingExposure = 1.0;
stage.prepend(renderer.domElement);
const dom = renderer.domElement;

const scene = new THREE.Scene();
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.85;

const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 80);

const key = new THREE.DirectionalLight(0xfff4ee, 1.6);
key.position.set(-1.2, 2.2, 3);
scene.add(key);
const rim = new THREE.DirectionalLight(0xffd7e6, 0.5);
rim.position.set(2, -1, 1.5);
scene.add(rim);
const uvLight = new THREE.PointLight(0x9a5cff, 0, 30);
scene.add(uvLight);

const hand = new Hand();
// Mão deitada, dedos se afastando da câmera: a vista de quem faz a unha.
const rig = new THREE.Group();
rig.add(hand.group);
rig.rotation.x = -0.5;
scene.add(rig);

function towelTexture(): THREE.CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = 256;
  cv.height = 256;
  const c = cv.getContext('2d');
  if (!c) throw new Error('Canvas 2D indisponível');
  const g = c.createRadialGradient(128, 110, 10, 128, 128, 200);
  g.addColorStop(0, '#f3d0da');
  g.addColorStop(1, '#a86a80');
  c.fillStyle = g;
  c.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 4000; i++) {
    c.fillStyle = `rgba(255,255,255,${Math.random() * 0.06})`;
    c.fillRect(Math.random() * 256, Math.random() * 256, 1, 1);
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
const towel = new THREE.Mesh(
  new THREE.PlaneGeometry(16, 16),
  new THREE.MeshStandardMaterial({ map: towelTexture(), roughness: 0.95 }),
);
towel.position.set(0, -1.5, -0.06);
rig.add(towel);

const ray = new THREE.Raycaster();
const ndc = new THREE.Vector2();
const camPos = new THREE.Vector3(0, 0, 12);
const camLook = new THREE.Vector3();

function cameraGoal(): { pos: THREE.Vector3; look: THREE.Vector3 } {
  rig.updateMatrixWorld(true);
  const a = camera.aspect;
  if (state.active < 0) {
    // Mão um pouco à esquerda: a coluna de botões fica à direita.
    const look = rig.localToWorld(new THREE.Vector3(0.75, -1.3, 0));
    const dist = Math.max(5.0 / 0.536, 6.2 / (0.536 * a));
    return { pos: look.clone().add(new THREE.Vector3(0, 0, dist)), look };
  }
  const look = hand.nailCenter(state.active).add(new THREE.Vector3(view.panX, view.panY, 0));
  // A unha grande na tela: ~60% da largura (o resto é contexto do dedo).
  const dist = (Math.max(2.6, 0.95 / (0.536 * a)) * hand.fingerScale(state.active)) / view.zoom;
  return { pos: look.clone().add(new THREE.Vector3(0, 0, dist)), look };
}

const overlay = el<HTMLCanvasElement>('overlay');

function resize(): void {
  const w = stage.clientWidth || 320;
  const h = stage.clientHeight || 480;
  renderer.setSize(w, h, false); // o CSS cuida do tamanho na tela; aqui só a resolução
  overlay.width = w;
  overlay.height = h;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
// O palco muda de altura quando os painéis de baixo aparecem/somem (lixa, paleta): acompanha sempre.
new ResizeObserver(() => resize()).observe(stage);
resize();
{
  const g = cameraGoal();
  camPos.copy(g.pos);
  camLook.copy(g.look);
}

// Interface ---------------------------------------------------------------

const paletteEl = el('palette');
for (const hex of PALETTE) {
  const b = document.createElement('button');
  b.className = 'swatch';
  b.style.background = hex;
  b.dataset.hex = hex;
  b.setAttribute('aria-label', `Cor ${hex}`);
  b.addEventListener('click', () => {
    state.color = hex;
    refreshChips();
    sfx.tick();
  });
  paletteEl.appendChild(b);
}

const fingerBar = el('fingerBar');
['✋ Mão', ...FINGER_NAMES].forEach((name, k) => {
  const b = document.createElement('button');
  b.textContent = name;
  b.dataset.finger = String(k - 1);
  b.addEventListener('click', () => {
    focus(k - 1);
    sfx.tick();
  });
  fingerBar.appendChild(b);
});

function selectTool(t: Tool): void {
  state.tool = t;
  state.lastTool[stepOf(t)] = t;
  cutStart = null;
  cutEnd = null;
  refreshChips();
  sfx.tick();
}
document.querySelectorAll<HTMLButtonElement>('.tool[data-tool]').forEach((b) => {
  b.addEventListener('click', () => selectTool(b.dataset.tool as Tool));
});
document.querySelectorAll<HTMLButtonElement>('#steps [data-step]').forEach((b) => {
  b.addEventListener('click', () => selectTool(state.lastTool[b.dataset.step as Step]));
});
document.querySelectorAll<HTMLButtonElement>('[data-grit]').forEach((b) => {
  b.addEventListener('click', () => {
    state.grit = Number(b.dataset.grit) as 80 | 180 | 240;
    refreshChips();
    sfx.tick();
  });
});
document.querySelectorAll<HTMLButtonElement>('[data-finish]').forEach((b) => {
  b.addEventListener('click', () => {
    state.finish = b.dataset.finish as Finish;
    if (state.finish === 'gel') toast('Gel não seca no ar: cure na cabine UV');
    refreshChips();
    sfx.tick();
  });
});

function refreshChips(): void {
  const step = stepOf(state.tool);
  document.querySelectorAll<HTMLElement>('.tool[data-tool]').forEach((b) => {
    b.classList.toggle('on', b.dataset.tool === state.tool);
    b.classList.toggle('hidden', b.dataset.step !== step);
  });
  document.querySelectorAll<HTMLElement>('#steps [data-step]').forEach((b) => b.classList.toggle('on', b.dataset.step === step));
  document.querySelectorAll<HTMLElement>('[data-grit]').forEach((b) => b.classList.toggle('on', Number(b.dataset.grit) === state.grit));
  document.querySelectorAll<HTMLElement>('[data-finish]').forEach((b) => b.classList.toggle('on', b.dataset.finish === state.finish));
  paletteEl.querySelectorAll<HTMLElement>('.swatch').forEach((s) => s.classList.toggle('on', s.dataset.hex === state.color));
  fingerBar.querySelectorAll<HTMLElement>('button').forEach((b) => b.classList.toggle('on', Number(b.dataset.finger) === state.active));
  el('rowGrit').classList.toggle('hidden', state.tool !== 'file');
  el('rowColor').classList.toggle('hidden', state.tool !== 'polish' && state.tool !== 'detail');
  el('topcoat').classList.toggle('on', hand.fingers[0].topcoat);
  el('guide').classList.toggle('on', state.guide);
  el('zoomBox').classList.toggle('hidden', state.active < 0);
  el('toolHint').textContent = state.active < 0 ? 'Toque em um dedo para começar' : HINT[state.tool];
  el('guide').classList.toggle('hidden', !timed());
  el('btnFinish').classList.toggle('hidden', !timed());
  el('timer').classList.toggle('hidden', !timed());
  fingerBar.classList.toggle('hidden', state.mode === 'rapido');
  el('modeChallenge').classList.toggle('on', state.mode === 'desafio');
  el('modeQuick').classList.toggle('on', state.mode === 'rapido');
  el('modeFree').classList.toggle('on', state.mode === 'livre');
  el('coins').textContent = `${state.coins} moedas`;
}

let toastTimer = 0;
function toast(msg: string): void {
  const t = el('toast');
  t.textContent = msg;
  t.classList.add('show');
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => t.classList.remove('show'), 2000);
}

function drawThumb(): void {
  const cv = el<HTMLCanvasElement>('targetPreview');
  const c = cv.getContext('2d');
  if (!c) return;
  c.clearRect(0, 0, cv.width, cv.height);
  const o = state.order;
  if (!o) return;
  const box = designBox(o.length);
  const scale = Math.min(cv.width / box.w, cv.height / box.h);
  const w = box.w * scale;
  const h = box.h * scale;
  const x = (cv.width - w) / 2;
  const y = (cv.height - h) / 2;
  c.drawImage(o.target, box.x, box.y, box.w, box.h, x, y, w, h);
  c.globalCompositeOperation = 'destination-in';
  c.drawImage(o.mask, box.x, box.y, box.w, box.h, x, y, w, h);
  c.globalCompositeOperation = 'source-over';
}

function applyGuide(): void {
  const pts = timed() && state.guide && state.order ? state.order.outline : null;
  for (const f of hand.fingers) f.setGuide(pts);
}

function focus(i: number): void {
  const prev = state.active;
  if (prev >= 0 && prev !== i && painted.has(prev) && !doneFingers.has(prev)) {
    doneFingers.add(prev);
    client?.fingerDone();
  }
  state.active = i;
  view.zoom = 1;
  view.panX = 0;
  view.panY = 0;
  refreshChips();
  if (i >= 0) toast(`${FINGER_NAMES[i]}: ${HINT[state.tool]}`);
}

// Rodadas -----------------------------------------------------------------

function startRound(): void {
  painted.clear();
  doneFingers.clear();
  if (timed()) {
    const quick = state.mode === 'rapido';
    const seconds = quick ? QUICK_SECONDS : CHALLENGE_SECONDS;
    state.order = makeOrder(state.order ?? undefined);
    state.quickFinger = 1 + Math.floor(Math.random() * 4); // indicador a mínimo
    client = new Client(orderColors(state.order), seconds);
    el('briefLabel').textContent = quick
      ? `Rápido: ${FINGER_NAMES[state.quickFinger].toLowerCase()} em ${QUICK_SECONDS} s`
      : 'A cliente pediu (nas 5 unhas)';
    el('targetName').textContent = orderTitle(state.order);
    el('targetDesc').textContent = state.order.preset.desc;
    state.roundEnd = performance.now() + seconds * 1000;
  } else {
    client = null;
    state.order = null;
    el('briefLabel').textContent = 'Modo livre';
    el('targetName').textContent = 'Crie à vontade';
    el('targetDesc').textContent = 'Sem tempo e sem nota. Toque em um dedo para começar.';
  }
  state.roundActive = true;
  hand.reset();
  history.length = 0;
  applyGuide();
  el('resultModal').classList.add('hidden');
  drawThumb();
  showClient();
  state.active = -1;
  if (state.mode === 'rapido') {
    hand.fingers[state.quickFinger].clearOld(); // sem esmalte velho: o tempo vai para formato e pintura
    selectTool('cutter');
    focus(state.quickFinger);
  } else {
    focus(-1);
    toast('Toque em um dedo para começar');
  }
}

// Cliente na tela ---------------------------------------------------------------

let sayTimer = 0;
let lastFace = '';

function showClient(): void {
  el('client').classList.toggle('hidden', !client);
  el('clientSay').classList.remove('show');
  lastFace = '';
  if (!client) return;
  el('clientName').textContent = client.persona.name;
  el('clientTrait').textContent = traitLabel(client.trait);
}

function updateClient(dt: number): void {
  if (!client || !state.roundActive) return;
  client.update(dt);
  const line = client.say();
  if (line) {
    const b = el('clientSay');
    b.textContent = line;
    b.classList.add('show');
    window.clearTimeout(sayTimer);
    sayTimer = window.setTimeout(() => b.classList.remove('show'), 3200);
  }
  const face = client.face();
  if (face !== lastFace) {
    const f = el('clientFace');
    f.textContent = face;
    f.classList.remove('pop');
    void f.offsetWidth; // reinicia a animação
    if (lastFace) f.classList.add('pop');
    lastFace = face;
  }
  el('clientMood').style.width = `${Math.round(client.mood)}%`;
}

function setMode(m: Mode): void {
  state.mode = m;
  startRound();
}

function starsFor(total: number): number {
  if (total >= 90) return 5;
  if (total >= 75) return 4;
  if (total >= 60) return 3;
  if (total >= 40) return 2;
  return 1;
}

function finishRound(): void {
  if (!state.roundActive || !state.order) return;
  state.roundActive = false;
  const s = scoreHand(hand, state.order, state.mode === 'rapido' ? [state.quickFinger] : undefined);
  const stars = starsFor(s.total);
  // Pagamento pela nota + gorjeta pelo humor e pela personalidade dela.
  const bill = (client ?? new Client([], 0)).settle(s.total, stars, s.injuries, PAY_BASE[state.mode]);
  const coins = bill.pay + bill.tip;
  state.coins += coins;
  saveCoins();

  el('resultTitle').textContent =
    s.injuries > 1 ? 'A cliente saiu machucada…' : s.total >= 75 ? 'Cliente encantada!' : s.total >= 50 ? 'Bom trabalho' : 'Dá para melhorar';
  el('resultScore').textContent = `${s.total}/100`;
  el('resultStars').textContent = '★'.repeat(stars) + '☆'.repeat(5 - stars);
  el('resultFace').textContent = bill.face;
  el('resultLine').textContent = `"${bill.line}"` + (client ? ` — ${client.persona.name}` : '');
  el('resultPay').textContent = `+${bill.pay}`;
  el('resultTip').textContent = bill.tip > 0 ? `+${bill.tip}` : '0';
  el('clientSay').classList.remove('show');
  const rows: [string, number, number][] = [
    ['Desenho e cor', s.design, 30],
    ['Formato e comprimento', s.shape, 20],
    ...(s.harmony === null ? [] : [['Harmonia entre as unhas', s.harmony, 15] as [string, number, number]]),
    ['Pele limpa', s.clean, 10],
    ['Cutículas', s.cuticle, 10],
    [s.injuries ? `Cuidado (${s.injuries} machucado${s.injuries > 1 ? 's' : ''})` : 'Cuidado', s.care, 10],
    ['Acabamento', s.finish, 5],
  ];
  el('resultBreakdown').innerHTML = rows.map(([k, v, m]) => `<li>${k}<b>${v}/${m}</b></li>`).join('');
  el('resultCoins').textContent = `Total: +${coins} moedas`;
  el('resultModal').classList.remove('hidden');
  sfx.chime();
  refreshChips();
}

function updateTimer(): void {
  const t = el('timer');
  if (!timed()) return;
  if (!state.roundActive) {
    t.textContent = '--:--';
    return;
  }
  const left = Math.max(0, Math.ceil((state.roundEnd - performance.now()) / 1000));
  t.textContent = `${String(Math.floor(left / 60)).padStart(2, '0')}:${String(left % 60).padStart(2, '0')}`;
  t.classList.toggle('low', left <= 30);
  if (left === 0) finishRound();
}

for (const f of hand.fingers) {
  f.onInjury = (reason) => {
    client?.injured();
    sfx.ouch();
    navigator.vibrate?.([30, 40, 30]);
    toast(reason === 'corte' ? 'Ai! Cortou rente demais. Limpe o sangue.' : 'Ai! Machucou a cutícula. Limpe com o cotonete.');
  };
}

// Toque -------------------------------------------------------------------

let painting = false;
let lastPx: { x: number; y: number } | null = null;
let cutStart: { x: number; y: number; sx: number; sy: number } | null = null;
let cutEnd: { x: number; y: number; sx: number; sy: number } | null = null;
let cursor: { sx: number; sy: number } | null = null; // anel da ferramenta na tela

function activeFinger() {
  return state.active >= 0 ? hand.fingers[state.active] : null;
}

function isBrush(t: Tool): boolean {
  return t === 'polish' || t === 'detail' || t === 'spread';
}

function setRay(e: PointerEvent, offset = false): { sx: number; sy: number } {
  const rect = dom.getBoundingClientRect();
  const sx = e.clientX - rect.left;
  const sy = e.clientY - rect.top - (offset && e.pointerType === 'touch' ? TOUCH_OFFSET : 0);
  ndc.set((sx / rect.width) * 2 - 1, -(sy / rect.height) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  return { sx, sy };
}

function applyTool(x: number, y: number, force: number): void {
  const f = activeFinger();
  if (!f) return;
  const r = RADIUS[state.tool];
  switch (state.tool) {
    case 'clean':
      f.acetoneAt(x, y, r, 0.38);
      break;
    case 'swab':
      f.acetoneAt(x, y, r, 0.45);
      break;
    case 'push':
      f.pushAt(x, y, r, force);
      break;
    case 'file':
      f.fileAt(x, y, r, state.grit);
      break;
    case 'buff':
      f.buffAt(x, y, r);
      break;
    default:
      break;
  }
}

function applyStroke(x0: number, y0: number, x1: number, y1: number): void {
  const f = activeFinger();
  if (!f) return;
  const r = RADIUS[state.tool];
  if (isBrush(state.tool)) {
    f.brush(x0, y0, x1, y1, r);
    return;
  }
  const dist = Math.hypot(x1 - x0, y1 - y0);
  // Força do empurrador: movimento brusco = mais força.
  const force = Math.max(0.7, Math.min(2.4, 0.7 + dist / 12));
  const step = Math.max(1, r * 0.3);
  const n = Math.max(1, Math.ceil(dist / step));
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    applyTool(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, force);
  }
}

function handleMove(e: PointerEvent): void {
  const f = activeFinger();
  if (!f) return;
  const { sx, sy } = setRay(e, true);
  cursor = { sx, sy };
  const p = f.pick(ray, state.tool === 'file' || state.tool === 'cutter');
  if (state.tool === 'cutter') {
    if (p) cutEnd = { ...p, sx, sy };
    return;
  }
  if (!p) {
    lastPx = null;
    return;
  }
  const from = lastPx ?? p;
  sfx.setIntensity(Math.hypot(p.x - from.x, p.y - from.y) / 10);
  applyStroke(from.x, from.y, p.x, p.y);
  lastPx = p;
}

/** Unidades do mundo por pixel da tela, na distância atual da câmera. */
function worldPerPixel(): number {
  const d = camera.position.distanceTo(camLook);
  return (2 * d * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))) / Math.max(1, stage.clientHeight);
}

function toScreen(v: THREE.Vector3): [number, number] {
  const p = v.clone().project(camera);
  return [((p.x + 1) / 2) * overlay.width, ((1 - p.y) / 2) * overlay.height];
}

/** Desenha por cima da cena: o anel da ferramenta e a prévia do corte (o que vai sair fica vermelho). */
function drawOverlay(): void {
  const c = overlay.getContext('2d');
  if (!c) return;
  c.clearRect(0, 0, overlay.width, overlay.height);
  const f = activeFinger();
  if (!f) return;
  if (state.tool === 'cutter') {
    if (!cutStart || !cutEnd) return;
    const region = Finger.cutRegion(cutStart.x, cutStart.y, cutEnd.x, cutEnd.y, 240);
    if (!region) return;
    const pts = region.map(([x, y]) => toScreen(f.texToWorld(x, y)));
    c.save();
    c.fillStyle = 'rgba(255,60,100,0.28)';
    c.beginPath();
    pts.forEach(([x, y], i) => (i === 0 ? c.moveTo(x, y) : c.lineTo(x, y)));
    c.closePath();
    c.fill();
    c.setLineDash([7, 5]);
    c.lineWidth = 2;
    c.strokeStyle = 'rgba(255,255,255,0.95)';
    c.shadowColor = 'rgba(0,0,0,0.6)';
    c.shadowBlur = 3;
    c.beginPath();
    c.moveTo(pts[0][0], pts[0][1]);
    c.lineTo(pts[1][0], pts[1][1]);
    c.stroke();
    c.restore();
    return;
  }
  if (!cursor) return;
  const r = (RADIUS[state.tool] * (WORLD_W / TEX_W) * hand.fingerScale(state.active)) / worldPerPixel();
  c.save();
  c.lineWidth = 1.5;
  c.strokeStyle = 'rgba(255,255,255,0.85)';
  c.shadowColor = 'rgba(0,0,0,0.6)';
  c.shadowBlur = 2;
  c.beginPath();
  c.arc(cursor.sx, cursor.sy, Math.max(3, r), 0, Math.PI * 2);
  c.stroke();
  c.restore();
}

dom.style.touchAction = 'none';

// Dedos na tela: um dedo usa a ferramenta; dois dedos dão zoom e arrastam (e desfazem o traço que tinha começado).
const pointers = new Map<number, { x: number; y: number }>();
let gesture: { d0: number; z0: number; mx: number; my: number; px: number; py: number } | null = null;
let gestureLock = false; // depois de uma pinça, só volta a pintar quando todos os dedos saírem

function pinchInfo(): { d: number; mx: number; my: number } {
  const [a, b] = [...pointers.values()];
  return { d: Math.hypot(a.x - b.x, a.y - b.y), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
}

function cancelStroke(): void {
  if (!painting) return;
  painting = false;
  lastPx = null;
  cutStart = null;
  cutEnd = null;
  sfx.stopScrub();
  const s = history.pop();
  if (s) hand.fingers[s.finger].restore(s);
}

function setZoom(z: number): void {
  view.zoom = Math.min(ZOOM_MAX, Math.max(1, z));
  const lim = 0.25 + 0.35 * (view.zoom - 1);
  view.panX = Math.max(-lim, Math.min(lim, view.panX));
  view.panY = Math.max(-lim, Math.min(lim, view.panY));
}

dom.addEventListener('pointerdown', (e) => {
  // Um toque "primário" novo quer dizer que os anteriores acabaram (evita dedo fantasma na lista).
  if (e.isPrimary) {
    pointers.clear();
    gesture = null;
    gestureLock = false;
  }
  if (state.curing) return;
  if (!state.roundActive) {
    toast('Rodada encerrada: toque em Próxima cliente');
    return;
  }
  if (state.active < 0) {
    setRay(e);
    const i = hand.pickFinger(ray);
    if (i >= 0) focus(i);
    return;
  }
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  dom.setPointerCapture(e.pointerId);
  if (pointers.size >= 2) {
    cancelStroke();
    const p = pinchInfo();
    gesture = { d0: p.d, z0: view.zoom, mx: p.mx, my: p.my, px: view.panX, py: view.panY };
    gestureLock = true;
    return;
  }
  if (gestureLock) return;
  const f = activeFinger();
  if (!f) return;
  painting = true;
  lastPx = null;
  history.push(f.snapshot(state.active, LAYERS[state.tool]));
  if (history.length > HISTORY_LIMIT) history.shift();
  if (state.tool === 'cutter') {
    const { sx, sy } = setRay(e, true);
    const p = f.pick(ray, true);
    cutStart = p ? { ...p, sx, sy } : null;
    cutEnd = cutStart;
    return;
  }
  client?.acted();
  if (isBrush(state.tool)) {
    f.beginBrush(state.tool === 'spread' ? null : state.color, state.finish, RADIUS[state.tool]);
    painted.add(state.active);
    if (state.tool !== 'spread') client?.pickedColor(hexRgb(state.color));
  }
  const kind = SCRUB[state.tool];
  if (kind) sfx.startScrub(kind);
  navigator.vibrate?.(6);
  handleMove(e);
});

dom.addEventListener('pointermove', (e) => {
  if (pointers.has(e.pointerId)) pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (gesture && pointers.size >= 2) {
    const p = pinchInfo();
    setZoom(gesture.z0 * (p.d / Math.max(1, gesture.d0)));
    const wpp = worldPerPixel();
    view.panX = gesture.px - (p.mx - gesture.mx) * wpp;
    view.panY = gesture.py + (p.my - gesture.my) * wpp;
    setZoom(view.zoom);
    return;
  }
  if (!painting) {
    // Mouse passando por cima: mostra onde a ferramenta vai agir.
    if (e.pointerType === 'mouse' && state.active >= 0) cursor = setRay(e);
    return;
  }
  const events = e.getCoalescedEvents?.() ?? [e];
  for (const ev of events) handleMove(ev);
});

dom.addEventListener('pointerleave', (e) => {
  if (e.pointerType === 'mouse' && !painting) cursor = null;
});

dom.addEventListener(
  'wheel',
  (e) => {
    if (state.active < 0) return;
    e.preventDefault();
    setZoom(view.zoom * Math.exp(-e.deltaY * 0.0015));
  },
  { passive: false },
);

function endStroke(e: PointerEvent): void {
  pointers.delete(e.pointerId);
  if (pointers.size < 2) gesture = null;
  if (pointers.size === 0) gestureLock = false;
  if (dom.hasPointerCapture(e.pointerId)) dom.releasePointerCapture(e.pointerId);
  if (!painting) return;
  painting = false;
  lastPx = null;
  if (e.pointerType !== 'mouse') cursor = null;
  const f = activeFinger();
  if (f && state.tool === 'cutter' && cutStart && cutEnd) {
    if (f.cutLine(cutStart.x, cutStart.y, cutEnd.x, cutEnd.y)) {
      sfx.snip();
      navigator.vibrate?.(15);
    } else {
      history.pop(); // não cortou nada: não ocupa o desfazer
    }
    cutStart = null;
    cutEnd = null;
  }
  if (f && state.tool === 'file') f.updateAllowed();
  sfx.stopScrub();
}
dom.addEventListener('pointerup', endStroke);
dom.addEventListener('pointercancel', endStroke);

el('zoomIn').addEventListener('click', () => setZoom(view.zoom * 1.4));
el('zoomOut').addEventListener('click', () => setZoom(view.zoom / 1.4));
el('zoomReset').addEventListener('click', () => {
  view.zoom = 1;
  view.panX = 0;
  view.panY = 0;
});

// Botões ------------------------------------------------------------------

el('modeChallenge').addEventListener('click', () => setMode('desafio'));
el('modeFree').addEventListener('click', () => setMode('livre'));
el('modeQuick').addEventListener('click', () => setMode('rapido'));
el('newClient').addEventListener('click', () => startRound());
el('resultNext').addEventListener('click', () => startRound());
el('btnFinish').addEventListener('click', () => finishRound());
el('topcoat').addEventListener('click', () => {
  const on = !hand.fingers[0].topcoat;
  for (const f of hand.fingers) f.setTopcoat(on);
  toast(on ? 'Top coat aplicado nas 5 unhas' : 'Top coat removido');
  refreshChips();
  sfx.tick();
});
el('guide').addEventListener('click', () => {
  state.guide = !state.guide;
  applyGuide();
  refreshChips();
  sfx.tick();
});
el('undo').addEventListener('click', () => {
  const s = history.pop();
  if (!s) {
    toast('Nada para desfazer');
    return;
  }
  hand.fingers[s.finger].restore(s);
  sfx.tick();
});

// Assoprar: segure o botão.
const blowBtn = el('blow');
const blowOn = (e: Event): void => {
  e.preventDefault();
  if (state.blowing) return;
  state.blowing = true;
  client?.blew();
  blowBtn.classList.add('on');
  sfx.startScrub('blow');
};
const blowOff = (): void => {
  if (!state.blowing) return;
  state.blowing = false;
  blowBtn.classList.remove('on');
  sfx.stopScrub();
};
blowBtn.addEventListener('pointerdown', blowOn);
blowBtn.addEventListener('pointerup', blowOff);
blowBtn.addEventListener('pointerleave', blowOff);
blowBtn.addEventListener('pointercancel', blowOff);

// Cabine UV: cura o gel das 5 unhas.
el('uv').addEventListener('click', () => {
  if (state.curing) return;
  state.curing = true;
  client?.uv();
  el('uvGlow').classList.remove('hidden');
  sfx.uvStart();
  window.setTimeout(() => {
    const n = hand.cure();
    state.curing = false;
    el('uvGlow').classList.add('hidden');
    sfx.uvStop();
    toast(n > 0 ? 'Gel curado: duro e brilhante ✓' : 'Nada para curar (só o gel precisa de UV)');
    if (n > 0) sfx.chime();
  }, UV_MS);
});

// Loop --------------------------------------------------------------------

const clock = new THREE.Clock();
function frame(): void {
  const dt = Math.min(0.05, clock.getDelta());
  hand.update(dt, state.blowing ? BLOW_BOOST : 1);

  // Câmera desliza até o dedo escolhido (ou a mão inteira).
  const g = cameraGoal();
  const k = Math.min(1, dt * 6);
  camPos.lerp(g.pos, k);
  camLook.lerp(g.look, k);
  camera.position.copy(camPos);
  camera.lookAt(camLook);

  uvLight.intensity = state.curing ? 18 + Math.sin(clock.elapsedTime * 12) * 4 : 0;
  uvLight.position.copy(camLook).add(new THREE.Vector3(0, 0.6, 1.2));

  updateTimer();
  updateClient(dt);
  renderer.render(scene, camera);
  drawOverlay();
  requestAnimationFrame(frame);
}

startRound();
refreshChips();
requestAnimationFrame(frame);
