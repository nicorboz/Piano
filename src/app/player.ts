import { AudioEngine } from '../audio/engine';
import { chooseRange, followWindow, layoutKeyboard, whiteCount, type KeyRange } from '../core/layout/keyboard';
import type { Palette } from '../core/music/colors';
import { songRange, songEnd, type Note, type Song } from '../core/music/song';
import { Scheduler } from '../core/scheduler/scheduler';
import { musicalBeatAt } from '../core/transport/plan';
import { encoreBeat, makePlan, phraseIndexAt, resumeBeat, type Selection } from '../core/transport/policy';
import { Transport } from '../core/transport/transport';
import { ComputerKeyboardSource } from '../input/computerKeyboard';
import { NoteInputBus, type NoteInputEvent } from '../input/noteInput';
import { TouchKeyboardSource } from '../input/touchKeyboard';
import { Renderer } from '../render/renderer';
import { setUi, useUi } from '../ui/store';

const SAMPLES_URL = `${import.meta.env.BASE_URL}samples/piano/`;
/** Largeur minimale d'une touche blanche (cahier des charges : 60 px sur iPad). */
const MIN_KEY = 60;
/** Au-delà, les touches deviennent trop larges : on ajoute des touches autour. */
const MAX_KEY = 92;

/** Minuterie dans un Worker : elle continue quand l'onglet est en arrière-plan, et ne décide d'aucun instant musical. */
function makeTicker(fn: () => void): { start: () => void; stop: () => void } {
  try {
    const src = 'let id;onmessage=e=>{clearInterval(id);if(e.data>0)id=setInterval(()=>postMessage(0),e.data)}';
    const w = new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })));
    w.onmessage = fn;
    return { start: () => w.postMessage(25), stop: () => w.postMessage(0) };
  } catch {
    let id = 0;
    return { start: () => (id = window.setInterval(fn, 25)), stop: () => clearInterval(id) };
  }
}

/**
 * Chef d'orchestre de l'écran de jeu : relie l'audio, le Transport, le planificateur,
 * les entrées et le rendu. Pas de React ici ; l'interface lit l'état via le store.
 */
export class Player {
  readonly song: Song;
  private notes: Note[];
  engine: AudioEngine | null = null;
  transport: Transport | null = null;
  private scheduler: Scheduler | null = null;
  private renderer: Renderer | null = null;
  private bus = new NoteInputBus();
  private selection: Selection = { phrases: { from: 0, to: 0 } };
  private pressedCount = new Map<number, number>();
  private pressed = new Set<number>();
  private liveVoices = new Map<number, string[]>();
  private fullRange: KeyRange;
  private range: KeyRange;
  private followMode = false;
  private raf = 0;
  private ticker = makeTicker(() => this.scheduler?.tick());
  private cleanups: (() => void)[] = [];
  private marker: () => HTMLElement | null = () => null;
  /** Dernière image dessinée : instant affiché et touches allumées (vérifications de synchronisation). */
  lastFrame: { displayTime: number; lit: number[] } = { displayTime: 0, lit: [] };
  /** Journal des notes jouées par l'enfant (utilisé par les tests ; servira à l'évaluation). */
  readonly inputLog: NoteInputEvent[] = [];

  constructor(song: Song) {
    this.song = song;
    this.notes = [...song.notes].sort((a, b) => a.start - b.start);
    const r = songRange(song);
    this.fullRange = chooseRange(r.min, r.max, 13, 19);
    this.range = this.fullRange;
    const ui = useUi.getState();
    this.selection = { phrases: ui.loop };
  }

  private clock = (): number => this.engine?.ctx.currentTime ?? 0;

  // ---------- Démarrage audio (geste de l'utilisateur obligatoire) ----------

  async unlockAndLoad(): Promise<void> {
    if (this.engine) {
      await this.wakeAudio();
      return;
    }
    setUi({ phase: 'loading', loadProgress: 0 });
    const engine = new AudioEngine();
    this.engine = engine;
    const ctx = engine.ctx as AudioContext;
    // iOS : reprendre le contexte dans le geste, et jouer un son muet pour déverrouiller la sortie.
    void ctx.resume();
    const b = ctx.createBuffer(1, 1, ctx.sampleRate);
    const s = ctx.createBufferSource();
    s.buffer = b;
    s.connect(ctx.destination);
    s.start();
    try {
      await engine.load(SAMPLES_URL, (d, t) => setUi({ loadProgress: d / t }));
    } catch (e) {
      setUi({ phase: 'error', errorMessage: 'Le son du piano ne se charge pas. Vérifie la connexion puis recharge la page.' });
      throw e;
    }
    this.transport = new Transport(this.clock, { bpm: this.song.bpm, speed: useUi.getState().speed });
    this.scheduler = new Scheduler(this.transport, engine, { beatsPerBar: 4, notes: this.notes });
    this.scheduler.metronome = useUi.getState().metronome;
    this.watchContext();
    setUi({ phase: 'ready' });
  }

  private watchContext(): void {
    const ctx = this.engine!.ctx as AudioContext;
    ctx.onstatechange = () => {
      if (ctx.state !== 'running' && document.visibilityState === 'visible') {
        if (this.transport?.playing) this.pause();
        setUi({ audioSuspended: true });
      }
    };
  }

  /** Rétablit le son (après un appel, une veille ou un changement d'app). À appeler dans un geste. */
  async wakeAudio(): Promise<void> {
    const engine = this.engine;
    if (!engine) return;
    const ctx = engine.ctx as AudioContext;
    if (ctx.state !== 'running') {
      try {
        await Promise.race([ctx.resume(), new Promise((r) => setTimeout(r, 400))]);
      } catch {
        /* on recrée ci-dessous */
      }
    }
    if ((engine.ctx as AudioContext).state !== 'running') {
      // Contexte bloqué (« interrupted ») : on en recrée un. Le Transport est arrêté, donc aucune heure n'est perdue.
      this.transport?.stop();
      engine.recreate();
      void (engine.ctx as AudioContext).resume();
      this.watchContext();
    }
    setUi({ audioSuspended: false });
  }

  // ---------- Montage de l'écran ----------

  mount(notesCanvas: HTMLCanvasElement, keysCanvas: HTMLCanvasElement, marker: () => HTMLElement | null): void {
    this.renderer = new Renderer(notesCanvas, keysCanvas);
    this.renderer.setSong(this.song, this.notes);
    this.renderer.palette = useUi.getState().palette;
    this.marker = marker;
    const onResize = () => this.layout();
    const ro = new ResizeObserver(onResize);
    ro.observe(notesCanvas);
    ro.observe(keysCanvas);
    this.cleanups.push(() => ro.disconnect());
    this.layout();

    const touch = new TouchKeyboardSource(keysCanvas, () => this.renderer?.geometry ?? null, this.clock);
    const kb = new ComputerKeyboardSource(() => 12 * Math.floor(this.fullRange.lo / 12), this.clock);
    this.cleanups.push(touch.attach(this.bus.emit), kb.attach(this.bus.emit), this.bus.subscribe((e) => this.onInput(e)));

    const onVis = () => {
      if (document.visibilityState === 'hidden') {
        if (this.transport?.playing) this.pause();
        this.releaseAllLive();
      } else if (this.engine) {
        const ctx = this.engine.ctx as AudioContext;
        if (ctx.state !== 'running') {
          void ctx.resume().catch(() => undefined);
          setTimeout(() => {
            if ((this.engine?.ctx as AudioContext | undefined)?.state !== 'running') setUi({ audioSuspended: true });
          }, 500);
        }
      }
    };
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('pagehide', onVis);
    this.cleanups.push(() => {
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('pagehide', onVis);
    });

    this.ticker.start();
    const loop = () => {
      this.frame();
      this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
    // Hors du test, pas d'accès global.
    if (new URLSearchParams(location.search).has('test')) (window as unknown as { __piano: Player }).__piano = this;
  }

  unmount(): void {
    cancelAnimationFrame(this.raf);
    this.ticker.stop();
    for (const c of this.cleanups.splice(0)) c();
    this.transport?.stop();
  }

  private layout(): void {
    const r = this.renderer;
    if (!r) return;
    r.resize();
    const { width, height } = r.keyboardSize;
    if (width <= 0) return;
    const maxWhites = Math.max(7, Math.floor(width / MIN_KEY));
    const minWhites = Math.min(maxWhites, Math.ceil(width / MAX_KEY));
    // Téléphone en paysage : une octave et demie visible.
    const phone = window.innerHeight < 500;
    const visible = phone ? Math.min(maxWhites, 11) : maxWhites;
    const s = songRange(this.song);
    this.fullRange = chooseRange(s.min, s.max, phone ? 11 : minWhites, visible);
    this.followMode = whiteCount(this.fullRange) > visible;
    if (this.followMode) {
      const lo = followWindow(this.fullRange.lo, [this.notes[0]!.midi], visible, this.fullRange);
      this.range = rangeFrom(lo, visible);
    } else {
      this.range = this.fullRange;
    }
    r.geometry = layoutKeyboard(this.range, width, height);
  }

  // ---------- Image ----------

  /** Position affichée : l'instant que l'on entend, pas celui que l'on calcule. */
  private displayTime(): number {
    const engine = this.engine;
    if (!engine) return 0;
    const ctx = engine.ctx as AudioContext;
    const ts = ctx.getOutputTimestamp?.();
    if (ts && ts.contextTime && ts.performanceTime) {
      return ts.contextTime + (performance.now() - ts.performanceTime) / 1000;
    }
    return ctx.currentTime - engine.outputLatency();
  }

  private frame(): void {
    const r = this.renderer;
    if (!r) return;
    const tr = this.transport;
    const displayTime = this.displayTime();
    let plan = tr?.plan ?? null;
    if (tr && plan && tr.playing && tr.isFinished(displayTime)) {
      tr.stop();
      setUi({ playing: false });
      plan = null;
    }
    let u: number;
    if (tr && plan) {
      u = tr.uAt(displayTime);
    } else {
      // À l'arrêt : on montre le début du passage choisi, notes prêtes à descendre.
      plan = makePlan(this.song, this.selection);
      u = plan.countInBeats - 0.001;
    }
    if (this.followMode) this.follow(plan, u);
    const out = r.frame({ u, plan, pressed: this.pressed, showCountdown: !!tr?.playing });
    this.lastFrame = { displayTime, lit: tr?.playing ? out.lit : [] };
    if (out.beat !== null) {
      const m = this.marker();
      if (m) m.style.transform = `translateX(${(out.beat / songEnd(this.song)) * 100}cqw)`;
      const ph = phraseIndexAt(this.song, out.beat);
      if (ph !== useUi.getState().currentPhrase) setUi({ currentPhrase: ph });
    }
  }

  private follow(plan: ReturnType<typeof makePlan>, u: number): void {
    const r = this.renderer!;
    const upcoming: number[] = [];
    for (let du = 0; du <= 2; du += 0.25) {
      const b = musicalBeatAt(plan, u + du);
      if (b === null) continue;
      for (const n of this.notes) if (n.start <= b && b < n.start + n.dur) upcoming.push(n.midi);
    }
    const visible = whiteCount(this.range);
    const lo = followWindow(this.range.lo, upcoming, visible, this.fullRange);
    if (lo !== this.range.lo) {
      this.range = rangeFrom(lo, visible);
      const { width, height } = r.keyboardSize;
      r.geometry = layoutKeyboard(this.range, width, height);
    }
  }

  // ---------- Entrées ----------

  private onInput(e: NoteInputEvent): void {
    this.inputLog.push(e);
    if (this.inputLog.length > 2000) this.inputLog.splice(0, 1000);
    const engine = this.engine;
    if (e.type === 'down') {
      this.pressedCount.set(e.midi, (this.pressedCount.get(e.midi) ?? 0) + 1);
      this.pressed.add(e.midi);
      if (engine) {
        const ctx = engine.ctx as AudioContext;
        if (ctx.state !== 'running') void ctx.resume();
        const id = engine.playNow(e.midi, e.velocity);
        const list = this.liveVoices.get(e.midi) ?? [];
        list.push(id);
        this.liveVoices.set(e.midi, list);
      }
    } else {
      const c = (this.pressedCount.get(e.midi) ?? 1) - 1;
      if (c <= 0) {
        this.pressedCount.delete(e.midi);
        this.pressed.delete(e.midi);
      } else this.pressedCount.set(e.midi, c);
      const id = this.liveVoices.get(e.midi)?.shift();
      if (id && engine) engine.releaseNow(id);
    }
  }

  private releaseAllLive(): void {
    for (const ids of this.liveVoices.values()) for (const id of ids) this.engine?.releaseNow(id);
    this.liveVoices.clear();
    this.pressed.clear();
    this.pressedCount.clear();
  }

  // ---------- Commandes ----------

  private startAt(beat?: number): void {
    const tr = this.transport;
    if (!tr) return;
    tr.start(makePlan(this.song, this.selection, beat));
    setUi({ playing: true });
  }

  togglePlay(): void {
    const tr = this.transport;
    if (!tr) return;
    if (tr.playing) this.pause();
    else this.resume();
  }

  pause(): void {
    this.transport?.pause();
    setUi({ playing: false });
  }

  /** Reprise avec un décompte, depuis l'attaque de la dernière note commencée. */
  private resume(): void {
    const tr = this.transport!;
    const plan = tr.plan;
    if (!plan) return this.startAt();
    const beat = musicalBeatAt(plan, tr.uAt(this.clock()));
    const min = plan.loop ? plan.loop.start : 0;
    this.startAt(beat === null ? undefined : resumeBeat(this.notes, beat, min));
  }

  encore(): void {
    const tr = this.transport;
    const beat = tr?.plan ? musicalBeatAt(tr.plan, tr.uAt(this.clock())) : null;
    this.startAt(encoreBeat(this.song, this.selection, beat));
  }

  setSpeed(s: number): void {
    this.transport?.setSpeed(s);
    setUi({ speed: this.transport?.speed ?? s });
  }

  /** Boucle sur une phrase ou une plage de phrases, et lance immédiatement. */
  loopPhrases(from: number, to: number): void {
    const a = Math.min(from, to);
    const b = Math.max(from, to);
    this.selection = { phrases: { from: a, to: b } };
    setUi({ loop: { from: a, to: b } });
    this.startAt();
  }

  playWhole(): void {
    this.selection = { phrases: null };
    setUi({ loop: null });
    this.startAt();
  }

  setPalette(p: Palette): void {
    if (this.renderer) this.renderer.palette = p;
    setUi({ palette: p });
  }

  setMetronome(on: boolean): void {
    if (this.scheduler) this.scheduler.metronome = on;
    setUi({ metronome: on });
  }
}

function rangeFrom(lo: number, whites: number): KeyRange {
  let hi = lo;
  let count = 1;
  while (count < whites) {
    hi++;
    if (![1, 3, 6, 8, 10].includes(((hi % 12) + 12) % 12)) count++;
  }
  return { lo, hi };
}
