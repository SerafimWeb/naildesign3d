// A cliente: personalidade, humor que muda com o que você faz, falas ao vivo e gorjeta no fim.
// Lógica pura (sem DOM): main.ts mostra o rosto, o balão e a gorjeta.

export type Trait = 'paciente' | 'exigente' | 'apressada' | 'tagarela';

export interface Persona {
  name: string;
  trait: Trait;
  greeting: string;
}

type Rgb = [number, number, number];

const NAMES = ['Ana', 'Bia', 'Carla', 'Dani', 'Fernanda', 'Gabi', 'Juliana', 'Larissa', 'Mariana', 'Nathália', 'Renata', 'Vivi', 'Dona Cida', 'Tia Lu', 'Paula', 'Camila'];

const TRAIT: Record<Trait, { label: string; tip: number; drainFrom: number; drain: number; quality: number; chat: number }> = {
  // drainFrom: fração do tempo a partir da qual a paciência começa a cair; drain: quanto cai por segundo.
  // quality: peso da nota na gorjeta (exigente paga muito quando ama e quase nada quando não).
  paciente: { label: 'paciente', tip: 1.0, drainFrom: 0.75, drain: 0.25, quality: 1.0, chat: 1 },
  exigente: { label: 'exigente', tip: 1.4, drainFrom: 0.6, drain: 0.35, quality: 1.6, chat: 1 },
  apressada: { label: 'com pressa', tip: 1.1, drainFrom: 0.35, drain: 0.6, quality: 1.0, chat: 1 },
  tagarela: { label: 'tagarela', tip: 1.0, drainFrom: 0.6, drain: 0.3, quality: 1.0, chat: 1.8 },
};

const GREETINGS: Record<Trait, string[]> = {
  paciente: ['Oi! Pode fazer com calma, tá? 😊', 'Oi, amiga! Sem pressa nenhuma.'],
  exigente: ['Quero exatamente como na foto, hein?', 'Capricha, que eu reparo em tudo. 👀'],
  apressada: ['Oi! Tenho um compromisso já já…', 'Dá pra ser rapidinho? Tô atrasada!'],
  tagarela: ['Oiê! Você não sabe o que aconteceu comigo hoje…', 'Amiga, preciso te contar uma fofoca! 💅'],
};

const LINES = {
  rightColor: ['Isso! Essa cor mesmo 😍', 'Ai, que linda essa cor!', 'Perfeita, era essa!'],
  wrongColor: ['Hmm… não era bem essa cor 🤨', 'Essa cor não é a que eu pedi…', 'Tem certeza dessa cor?'],
  injury: ['AI! Cuidado! 😣', 'Ui, doeu!', 'Tá sangrando?!', 'Aiii, devagar!'],
  progress: ['Tá ficando lindo!', 'Amei essa!', 'Nossa, que capricho ✨', 'Tô apaixonada!'],
  slow: ['Vai demorar muito?', 'Tô com um pouquinho de pressa…', 'Falta muito?'],
  late: ['Preciso ir, amiga!', 'Tô atrasada!!', 'Rápido, por favor! ⏰'],
  idle: ['Tô esperando, viu? 👀', 'Oi? Tá aí?', 'Vamos lá?'],
  blow: ['Ahh, que fresquinho 😌', 'Adoro quando assopra!'],
  uv: ['Adoro essa luzinha roxa ✨', 'Já tá secando?'],
  chat: ['Meu cachorro comeu meu chinelo hoje 😂', 'Sabia que vou num casamento sábado?', 'Essa música é ótima!', 'Você faz isso há muito tempo?'],
};

function pick<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

export function makePersona(): Persona {
  const trait = pick(Object.keys(TRAIT) as Trait[]);
  return { name: pick(NAMES), trait, greeting: pick(GREETINGS[trait]) };
}

export function traitLabel(t: Trait): string {
  return TRAIT[t].label;
}

export interface Tip {
  pay: number; // pelo serviço (pela nota)
  tip: number; // gorjeta (nota + humor + personalidade)
  line: string; // o que ela diz ao sair
  face: string;
}

/**
 * Humor da cliente (0 a 100). Começa em 70. Sobe com acerto, cai com machucado, cor errada, demora.
 * say(): o que ela fala agora (ou null). Cada tipo de fala tem intervalo para não virar matraca.
 */
export class Client {
  readonly persona: Persona;
  mood = 70;
  private t = 0; // segundos de rodada
  private lastAction = 0;
  private lastLine = -99;
  private said = new Set<string>();
  private hurtUntil = 0;
  private queue: string[] = [];
  private lastColorVerdict: string | null = null;

  constructor(
    private readonly colors: Rgb[],
    private readonly duration: number, // segundos; 0 = sem tempo (modo livre)
  ) {
    this.persona = makePersona();
    this.queue.push(this.persona.greeting);
  }

  get trait(): Trait {
    return this.persona.trait;
  }

  /** Rosto de acordo com o humor (e careta logo depois de machucar). */
  face(): string {
    if (this.t < this.hurtUntil) return '😣';
    const m = this.mood;
    if (m >= 85) return '😍';
    if (m >= 65) return '😊';
    if (m >= 45) return '🙂';
    if (m >= 30) return '😐';
    if (m >= 15) return '😬';
    return '😤';
  }

  private bump(d: number): void {
    this.mood = Math.max(0, Math.min(100, this.mood + d));
  }

  private push(line: string, urgent = false): void {
    if (urgent) this.queue.unshift(line);
    else this.queue.push(line);
  }

  private once(key: string, line: string): void {
    if (this.said.has(key)) return;
    this.said.add(key);
    this.push(line);
  }

  /** Passa o tempo: paciência, impaciência e conversa. */
  update(dt: number): void {
    this.t += dt;
    const tr = TRAIT[this.trait];
    if (this.duration > 0) {
      const used = this.t / this.duration;
      if (used > tr.drainFrom) this.bump(-tr.drain * dt * (60 / Math.max(60, this.duration)) * 2);
      if (used > 0.5) this.once('slow', pick(LINES.slow));
      if (used > 0.82) this.once('late', pick(LINES.late));
    }
    if (this.t - this.lastAction > 20 && this.t - this.lastLine > 12) {
      this.push(pick(LINES.idle));
      this.bump(-3);
      this.lastAction = this.t;
    }
    if (tr.chat > 1 && Math.random() < dt * 0.02 * tr.chat && this.t - this.lastLine > 15) this.push(pick(LINES.chat));
  }

  /** Próxima fala (uma a cada ~3,5 s no máximo). */
  say(): string | null {
    if (!this.queue.length || this.t - this.lastLine < 3.5) return null;
    this.lastLine = this.t;
    return this.queue.shift() ?? null;
  }

  /** Você mexeu em algo (zera o "tô esperando"). */
  acted(): void {
    this.lastAction = this.t;
  }

  injured(): void {
    this.acted();
    this.hurtUntil = this.t + 1.6;
    this.bump(this.trait === 'exigente' ? -26 : -20);
    this.queue = this.queue.filter((l) => !LINES.progress.includes(l));
    this.push(pick(LINES.injury), true);
    this.lastLine = -99; // fala na hora
  }

  /** Pegou um esmalte: é a cor do pedido? (sem pedido, ela só comenta uma vez) */
  pickedColor(rgb: Rgb): void {
    this.acted();
    if (!this.colors.length) return;
    const d = Math.min(...this.colors.map((c) => Math.hypot(c[0] - rgb[0], c[1] - rgb[1], c[2] - rgb[2])));
    const verdict = d < 0.22 ? 'right' : 'wrong';
    const key = `${verdict}:${rgb.map((v) => v.toFixed(2)).join(',')}`;
    if (key === this.lastColorVerdict) return;
    this.lastColorVerdict = key;
    if (verdict === 'right') {
      this.bump(4);
      this.push(pick(LINES.rightColor));
    } else {
      this.bump(this.trait === 'exigente' ? -8 : -5);
      this.push(pick(LINES.wrongColor));
    }
  }

  /** Terminou uma unha (pintou e trocou de dedo). */
  fingerDone(): void {
    this.acted();
    this.bump(3);
    this.push(pick(LINES.progress));
  }

  blew(): void {
    this.acted();
    this.once('blow', pick(LINES.blow));
  }

  uv(): void {
    this.acted();
    this.once('uv', pick(LINES.uv));
  }

  /** Conta final: pagamento pela nota e gorjeta pelo conjunto. */
  settle(total: number, stars: number, injuries: number, base: number): Tip {
    const tr = TRAIT[this.trait];
    const pay = Math.round((total / 100) * base);
    const quality = Math.max(0, (total - 40) / 60) ** tr.quality;
    const moodF = Math.max(0, Math.min(1.5, this.mood / 70));
    const tip = this.mood < 20 || total < 40 || injuries > 1 ? 0 : Math.round(base * 0.6 * quality * moodF * tr.tip);
    let line: string;
    if (injuries > 1) line = 'Saí daqui machucada… 😣';
    else if (stars >= 5) line = 'PERFEITO! Vou postar agora 📸';
    else if (stars === 4) line = 'Amei! Volto semana que vem 💖';
    else if (stars === 3) line = 'Ficou bom, obrigada.';
    else if (stars === 2) line = 'Hmm… dá pro gasto.';
    else line = 'Nunca mais volto aqui 😤';
    const face = injuries > 1 ? '😣' : stars >= 5 ? '😍' : stars === 4 ? '😊' : stars === 3 ? '🙂' : stars === 2 ? '😐' : '😤';
    return { pay, tip, line, face };
  }
}
