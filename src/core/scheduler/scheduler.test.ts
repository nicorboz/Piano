import { describe, expect, it } from 'vitest';
import { auClairDeLaLune } from '../../songs/auClairDeLaLune';
import { segmentAt, type PlayPlan } from '../transport/plan';
import { Transport } from '../transport/transport';
import { Scheduler, type ScheduleSink } from './scheduler';

/** Moteur audio factice qui enregistre tout. */
class RecordingSink implements ScheduleSink {
  ons = new Map<string, { midi: number; when: number; scheduledAt: number }>();
  offs = new Map<string, number>();
  cancelled = new Set<string>();
  clicks = new Map<string, { when: number; accent: boolean }>();
  constructor(private clock: () => number) {}
  noteOn(id: string, midi: number, when: number) {
    if (this.ons.has(id) && !this.cancelled.has(id)) throw new Error(`Note planifiée deux fois : ${id}`);
    this.cancelled.delete(id);
    this.ons.set(id, { midi, when, scheduledAt: this.clock() });
  }
  noteOff(id: string, when: number) {
    this.offs.set(id, when);
  }
  cancel(id: string) {
    if (this.ons.has(id)) this.cancelled.add(id);
    if (this.clicks.has(id)) this.clicks.delete(id);
  }
  click(id: string, when: number, accent: boolean) {
    this.clicks.set(id, { when, accent });
  }
  played() {
    return [...this.ons.entries()].filter(([id]) => !this.cancelled.has(id));
  }
}

/** Historique d'ancrages pour reconstruire u(t) indépendamment du Transport. */
class Reference {
  anchors: { t: number; u: number; bps: number }[] = [];
  add(t: number, u: number, bps: number) {
    this.anchors.push({ t, u, bps });
  }
  uAt(t: number) {
    let a = this.anchors[0]!;
    for (const x of this.anchors) if (x.t <= t) a = x;
    return a.u + (t - a.t) * a.bps;
  }
}

function setup(_plan: PlayPlan, speed = 1) {
  let t = 5;
  const clock = () => t;
  const song = auClairDeLaLune;
  const tr = new Transport(clock, { bpm: song.bpm, speed, startDelay: 0.1 });
  const sink = new RecordingSink(clock);
  const sch = new Scheduler(tr, sink, { beatsPerBar: 4, notes: song.notes });
  return { tr, sink, sch, clock, advance: (dt: number) => (t += dt), song };
}

/** Vérifie que chaque note entendue tombe exactement sur son temps musical. */
function expectNotesOnBeat(sink: RecordingSink, ref: Reference, plan: PlayPlan, notes: { start: number; midi: number }[]) {
  for (const [id, on] of sink.played()) {
    const idx = Number(id.split(':')[1]);
    const note = notes[idx]!;
    const u = ref.uAt(on.when);
    const seg = segmentAt(plan, u + 1e-7);
    expect(seg?.kind).toBe('music');
    if (seg?.kind !== 'music') continue;
    const beat = seg.mStart + (u - seg.uStart);
    expect(Math.abs(beat - note.start)).toBeLessThan(1e-6);
    expect(on.midi).toBe(note.midi);
    // Jamais planifiée en retard.
    expect(on.when).toBeGreaterThanOrEqual(on.scheduledAt - 1e-9);
  }
}

describe('Scheduler', () => {
  it('joue chaque note de la phrase une fois par passage, à l’heure exacte', () => {
    const plan: PlayPlan = { startBeat: 0, loop: { start: 0, end: 16 }, endBeat: 64, countInBeats: 4, breathBeats: 4 };
    const { tr, sink, sch, clock, advance, song } = setup(plan);
    const ref = new Reference();
    tr.start(plan);
    ref.add(tr.timeAtU(0), 0, tr.beatsPerSecond);
    // 3 passages complets ≈ (4 + 16 + 2×20) temps à 96 bpm.
    for (let i = 0; i < 2000; i++) {
      advance(0.025);
      sch.tick();
    }
    const notes = [...song.notes].sort((a, b) => a.start - b.start);
    expectNotesOnBeat(sink, ref, plan, notes);
    const phraseNotes = notes.filter((n) => n.start < 16).length;
    const passes = Math.floor((tr.uAt(clock()) - 4) / 20) + 1;
    expect(sink.played().length).toBeGreaterThanOrEqual(phraseNotes * (passes - 1));
    // Décompte : 4 clics, le premier accentué.
    const countIn = [...sink.clicks.entries()].filter(([id]) => id.startsWith('ccountIn'));
    expect(countIn.length).toBe(4);
    expect(countIn[0]![1].accent).toBe(true);
  });

  it('reste synchronisé après 5 minutes de boucle avec réveils irréguliers et changements de vitesse', () => {
    const plan: PlayPlan = { startBeat: 16, loop: { start: 16, end: 32 }, endBeat: 64, countInBeats: 4, breathBeats: 4 };
    const { tr, sink, sch, clock, advance, song } = setup(plan, 1);
    const ref = new Reference();
    tr.start(plan);
    ref.add(tr.timeAtU(0), 0, tr.beatsPerSecond);
    let seed = 42;
    const rand = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
    const speeds = [0.5, 0.75, 1, 0.25, 1.2, 0.65, 1];
    let nextChange = 7;
    let k = 0;
    const startT = clock();
    while (clock() - startT < 300) {
      advance(0.01 + rand() * 0.04); // réveil imprécis 10–50 ms
      if (clock() - startT > nextChange) {
        tr.setSpeed(speeds[k++ % speeds.length]!);
        ref.add(clock(), tr.uAt(clock()), tr.beatsPerSecond);
        nextChange += 5 + rand() * 20;
      }
      sch.tick();
    }
    const notes = [...song.notes].sort((a, b) => a.start - b.start);
    expectNotesOnBeat(sink, ref, plan, notes);
    // Aucune note oubliée : pour chaque passage terminé, toutes les notes de la boucle sont là.
    const uEnd = tr.uAt(clock());
    const loopNotes = notes.map((n, i) => ({ n, i })).filter(({ n }) => n.start >= 16 && n.start < 32);
    const played = new Set(sink.played().map(([id]) => id));
    const lastFullPass = Math.floor((uEnd - 20 - 4) / 20);
    expect(lastFullPass).toBeGreaterThan(5);
    for (let pass = 0; pass <= lastFullPass; pass++) {
      for (const { i } of loopNotes) expect(played.has(`n${pass}:${i}`)).toBe(true);
    }
    // Les fins de notes suivent la vitesse en vigueur et viennent après le début.
    for (const [id, on] of sink.played()) {
      const off = sink.offs.get(id)!;
      expect(off).toBeGreaterThan(on.when);
    }
  });

  it('pause : relâche les notes et n’en planifie plus ; reprise sans doublon', () => {
    const plan: PlayPlan = { startBeat: 0, loop: null, endBeat: 64, countInBeats: 4, breathBeats: 0 };
    const { tr, sink, sch, clock, advance } = setup(plan);
    tr.start(plan);
    for (let i = 0; i < 200; i++) {
      advance(0.025);
      sch.tick();
    }
    tr.pause();
    const count = sink.played().length;
    const pausedAt = clock();
    for (let i = 0; i < 100; i++) {
      advance(0.025);
      sch.tick();
    }
    expect(sink.played().length).toBe(count);
    // Toutes les notes qui sonnaient sont relâchées au plus tard à la pause.
    for (const [id, on] of sink.played()) {
      if (on.when <= pausedAt) expect(sink.offs.get(id)!).toBeLessThanOrEqual(pausedAt + 1e-9);
    }
    tr.resume();
    for (let i = 0; i < 2000; i++) {
      advance(0.025);
      sch.tick();
    }
    const ids = sink.played().map(([id]) => id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.length).toBe(auClairDeLaLune.notes.length);
  });

  it('deux notes identiques à la suite restent deux attaques distinctes', () => {
    const plan: PlayPlan = { startBeat: 0, loop: null, endBeat: 4, countInBeats: 0, breathBeats: 0 };
    const { tr, sink, sch, advance } = setup(plan);
    tr.start(plan);
    for (let i = 0; i < 200; i++) {
      advance(0.025);
      sch.tick();
    }
    const c4 = sink.played().filter(([, on]) => on.midi === 60);
    expect(c4.length).toBe(3); // Do Do Do Ré
    const times = c4.map(([, on]) => on.when).sort((a, b) => a - b);
    expect(times[1]! - times[0]!).toBeCloseTo(60 / 96, 9);
  });

  it('une note tenue est coupée à la fin de la boucle', () => {
    // Boucle [0, 6) : la blanche Mi (temps 4–6) entre entière, la blanche Ré (6–8) est hors boucle.
    const plan: PlayPlan = { startBeat: 0, loop: { start: 0, end: 5 }, endBeat: 64, countInBeats: 0, breathBeats: 1 };
    const { tr, sink, sch, advance } = setup(plan);
    tr.start(plan);
    for (let i = 0; i < 200; i++) {
      advance(0.025);
      sch.tick();
    }
    const mi = sink.played().find(([id, on]) => on.midi === 64 && id.startsWith('n0:'))!;
    const off = sink.offs.get(mi[0])!;
    expect(off - mi[1].when).toBeCloseTo(60 / 96, 9); // coupée après 1 temps au lieu de 2
  });
});
