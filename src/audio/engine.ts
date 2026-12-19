import type { ScheduleSink } from '../core/scheduler/scheduler';

/** Échantillons disponibles : un tous les 3 demi-tons, de La1 (33) à Do7 (96). */
export const SAMPLE_NOTES = Array.from({ length: 22 }, (_, i) => 33 + i * 3);

interface Voice {
  src: AudioBufferSourceNode;
  gain: GainNode;
  level: number;
  start: number;
}

interface Click {
  osc: OscillatorNode;
  gain: GainNode;
  start: number;
}

/** Tolérance de démarrage des sons « maintenant » (s). */
const NOW_PAD = 0.005;
const RELEASE_TAU = 0.07;

/**
 * Moteur audio : échantillonneur de piano sur Web Audio.
 * Il exécute ce que le planificateur demande (ScheduleSink) et joue les touches en direct.
 * Le contexte peut être un OfflineAudioContext (tests de synchronisation).
 */
export class AudioEngine implements ScheduleSink {
  ctx: BaseAudioContext;
  private buffers = new Map<number, { buffer: AudioBuffer; offset: number }>();
  private out!: GainNode;
  private reverbSend!: GainNode;
  private voices = new Map<string, Voice>();
  private clicks = new Map<string, Click>();
  private liveCounter = 0;
  /** Volume du métronome et du décompte. */
  clickVolume = 0.35;

  constructor(ctx?: BaseAudioContext) {
    this.ctx = ctx ?? AudioEngine.createContext();
    this.buildGraph();
  }

  static createContext(): AudioContext {
    // iOS : catégorie « lecture » → le son passe même quand l'interrupteur silencieux est activé (Safari 16.4+).
    const nav = navigator as Navigator & { audioSession?: { type: string } };
    try {
      if (nav.audioSession) nav.audioSession.type = 'playback';
    } catch {
      /* non pris en charge */
    }
    return new AudioContext({ latencyHint: 'interactive' });
  }

  private buildGraph(): void {
    const ctx = this.ctx;
    // Limiteur doux sans latence (un DynamicsCompressor ajouterait ~6 ms d'anticipation et décalerait le son).
    const comp = ctx.createWaveShaper();
    comp.curve = softClipCurve();
    const master = ctx.createGain();
    master.gain.value = 0.9;
    comp.connect(master).connect(ctx.destination);

    this.out = ctx.createGain();
    this.out.gain.value = 0.7;
    this.out.connect(comp);

    // Petite réverbération de salle, générée (aucun fichier).
    const conv = ctx.createConvolver();
    conv.buffer = makeRoomImpulse(ctx, 1.6);
    this.reverbSend = ctx.createGain();
    this.reverbSend.gain.value = 0.18;
    this.out.connect(this.reverbSend).connect(conv).connect(comp);
  }

  /** Recrée un contexte neuf (après une interruption iOS qui ne se résout pas). Les échantillons sont conservés. */
  recreate(): void {
    if (this.ctx instanceof AudioContext) void this.ctx.close().catch(() => undefined);
    this.voices.clear();
    this.clicks.clear();
    this.ctx = AudioEngine.createContext();
    this.buildGraph();
  }

  get loaded(): boolean {
    return this.buffers.size === SAMPLE_NOTES.length;
  }

  /** Latence entre l'horloge audio et le haut-parleur (s). */
  outputLatency(): number {
    const c = this.ctx as AudioContext;
    const v = (c.outputLatency || 0) + (c.baseLatency || 0);
    return Number.isFinite(v) ? Math.min(v, 0.25) : 0;
  }

  async load(baseUrl: string, onProgress?: (done: number, total: number) => void): Promise<void> {
    let done = 0;
    await Promise.all(
      SAMPLE_NOTES.map(async (m) => {
        const res = await fetch(`${baseUrl}${m}.mp3`);
        if (!res.ok) throw new Error(`Échantillon ${m} introuvable`);
        const data = await res.arrayBuffer();
        const buffer = await this.ctx.decodeAudioData(data);
        this.buffers.set(m, { buffer, offset: findOnset(buffer) });
        onProgress?.(++done, SAMPLE_NOTES.length);
      }),
    );
  }

  /** Partage les échantillons déjà décodés avec un autre moteur (ex. rendu hors ligne). */
  shareBuffersWith(other: AudioEngine): void {
    for (const [k, v] of this.buffers) other.buffers.set(k, v);
  }

  private nearest(midi: number): number {
    let best = SAMPLE_NOTES[0]!;
    for (const s of SAMPLE_NOTES) if (Math.abs(s - midi) < Math.abs(best - midi)) best = s;
    return best;
  }

  private startVoice(id: string, midi: number, when: number, velocity: number): void {
    const s = this.buffers.get(this.nearest(midi));
    if (!s) return;
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = s.buffer;
    src.playbackRate.value = Math.pow(2, (midi - this.nearest(midi)) / 12);
    const gain = ctx.createGain();
    const level = Math.pow(velocity, 1.4);
    gain.gain.setValueAtTime(level, 0);
    src.connect(gain).connect(this.out);
    const start = Math.max(when, ctx.currentTime);
    // Si on démarre en retard, on saute la partie déjà écoulée pour rester calé.
    const late = Math.max(0, ctx.currentTime - when);
    src.start(start, s.offset + late * src.playbackRate.value);
    src.onended = () => {
      src.disconnect();
      gain.disconnect();
      if (this.voices.get(id)?.src === src) this.voices.delete(id);
    };
    this.voices.set(id, { src, gain, level, start });
  }

  // ---- ScheduleSink ----

  noteOn(id: string, midi: number, when: number, velocity: number): void {
    const prev = this.voices.get(id);
    if (prev) this.kill(prev, when);
    this.startVoice(id, midi, when, velocity);
  }

  noteOff(id: string, when: number): void {
    const v = this.voices.get(id);
    if (!v) return;
    const g = v.gain.gain;
    const t = Math.max(when, v.start);
    // Remplace toute fin précédente (changement de vitesse) : on repart du début de la note.
    g.cancelScheduledValues(v.start);
    g.setValueAtTime(v.level, v.start);
    g.setValueAtTime(v.level, t);
    g.setTargetAtTime(0, t, RELEASE_TAU);
    try {
      v.src.stop(t + RELEASE_TAU * 8);
    } catch {
      /* déjà arrêtée */
    }
  }

  cancel(id: string): void {
    const v = this.voices.get(id);
    if (v) {
      this.kill(v, this.ctx.currentTime);
      this.voices.delete(id);
    }
    const c = this.clicks.get(id);
    if (c) {
      try {
        c.osc.stop();
      } catch {
        /* rien */
      }
      c.gain.disconnect();
      this.clicks.delete(id);
    }
  }

  click(id: string, when: number, accent: boolean): void {
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.value = accent ? 1760 : 1320;
    const gain = ctx.createGain();
    const t = Math.max(when, ctx.currentTime);
    const peak = this.clickVolume * (accent ? 1 : 0.6);
    gain.gain.setValueAtTime(0, 0);
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(peak, t + 0.002);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.06);
    osc.connect(gain).connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + 0.08);
    osc.onended = () => {
      gain.disconnect();
      this.clicks.delete(id);
    };
    this.clicks.set(id, { osc, gain, start: t });
  }

  private kill(v: Voice, when: number): void {
    const t = Math.max(when, this.ctx.currentTime);
    v.gain.gain.cancelScheduledValues(0);
    v.gain.gain.setValueAtTime(0, t);
    try {
      v.src.stop(t);
    } catch {
      /* rien */
    }
  }

  // ---- Jeu en direct ----

  /** Joue immédiatement (toucher). Renvoie l'identifiant pour relâcher. */
  playNow(midi: number, velocity = 0.75): string {
    const id = `live${++this.liveCounter}`;
    this.startVoice(id, midi, this.ctx.currentTime + NOW_PAD, velocity);
    return id;
  }

  releaseNow(id: string): void {
    this.noteOff(id, this.ctx.currentTime);
  }
}

/** Début réel du son dans un échantillon décodé (MP3 : délai d'encodeur variable selon le navigateur). */
export function findOnset(buffer: AudioBuffer): number {
  const data = buffer.getChannelData(0);
  let peak = 0;
  const scan = Math.min(data.length, Math.floor(buffer.sampleRate * 0.5));
  for (let i = 0; i < scan; i++) peak = Math.max(peak, Math.abs(data[i]!));
  const th = peak * 0.02;
  for (let i = 0; i < scan; i++) {
    if (Math.abs(data[i]!) > th) return Math.max(0, i / buffer.sampleRate - 0.001);
  }
  return 0;
}

function softClipCurve(): Float32Array<ArrayBuffer> {
  const n = 2048;
  const curve = new Float32Array(new ArrayBuffer(n * 4));
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    // Linéaire jusqu'à 0,6, puis arrondi progressif : pas de distorsion audible à volume normal.
    curve[i] = Math.abs(x) < 0.6 ? x : Math.sign(x) * (0.6 + 0.4 * Math.tanh((Math.abs(x) - 0.6) / 0.4));
  }
  return curve;
}

function makeRoomImpulse(ctx: BaseAudioContext, seconds: number): AudioBuffer {
  const rate = ctx.sampleRate;
  const len = Math.floor(rate * seconds);
  const buf = ctx.createBuffer(2, len, rate);
  let seed = 7;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    for (let i = 0; i < len; i++) {
      const t = i / rate;
      d[i] = rand() * Math.pow(1 - t / seconds, 3) * Math.exp(-t * 2.2) * (t < 0.012 ? t / 0.012 : 1);
    }
  }
  return buf;
}
