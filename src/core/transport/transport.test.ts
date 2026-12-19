import { describe, expect, it } from 'vitest';
import { musicalBeatAt, planEndU, segmentAt, segmentsInRange, type PlayPlan } from './plan';
import { clampSpeed, Transport } from './transport';

function virtualClock(start = 10) {
  let t = start;
  const clock = () => t;
  return { clock, advance: (dt: number) => (t += dt), set: (v: number) => (t = v) };
}

const loopPlan: PlayPlan = { startBeat: 16, loop: { start: 16, end: 32 }, endBeat: 64, countInBeats: 4, breathBeats: 4 };

describe('plan de lecture', () => {
  it('commence par le décompte puis la musique', () => {
    expect(segmentAt(loopPlan, 0)).toMatchObject({ kind: 'gap', role: 'countIn' });
    expect(musicalBeatAt(loopPlan, 3.99)).toBeNull();
    expect(musicalBeatAt(loopPlan, 4)).toBe(16);
    expect(musicalBeatAt(loopPlan, 19.5)).toBe(31.5);
  });

  it('insère une mesure de respiration entre deux passages', () => {
    expect(segmentAt(loopPlan, 20)).toMatchObject({ kind: 'gap', role: 'breath', pass: 1, nextBeat: 16 });
    expect(musicalBeatAt(loopPlan, 24)).toBe(16);
    expect(segmentAt(loopPlan, 24)).toMatchObject({ kind: 'music', pass: 1 });
    // Passage 50 : u = 4 + 16 + 49×20 + 4
    expect(musicalBeatAt(loopPlan, 4 + 16 + 49 * 20 + 4 + 3)).toBe(19);
    expect(segmentAt(loopPlan, 4 + 16 + 49 * 20 + 4)).toMatchObject({ pass: 50 });
  });

  it('découpe une plage en segments contigus', () => {
    const segs = segmentsInRange(loopPlan, 2, 70);
    for (let i = 1; i < segs.length; i++) expect(segs[i]!.uStart).toBe(segs[i - 1]!.uEnd);
    expect(segs[0]!.uStart).toBe(0);
    expect(segs.at(-1)!.uEnd).toBeGreaterThanOrEqual(70);
  });

  it('un départ au milieu de la boucle joue la fin puis reboucle', () => {
    const p: PlayPlan = { ...loopPlan, startBeat: 24 };
    expect(musicalBeatAt(p, 4)).toBe(24);
    expect(segmentAt(p, 12)).toMatchObject({ kind: 'gap', role: 'breath' });
    expect(musicalBeatAt(p, 16)).toBe(16);
  });

  it('sans boucle, se termine à la fin', () => {
    const p: PlayPlan = { startBeat: 0, loop: null, endBeat: 64, countInBeats: 4, breathBeats: 4 };
    expect(planEndU(p)).toBe(68);
    expect(segmentAt(p, 68)).toBeNull();
    expect(musicalBeatAt(p, 67.9)).toBeCloseTo(63.9);
  });
});

describe('Transport', () => {
  it('borne et arrondit la vitesse par pas de 5 %', () => {
    expect(clampSpeed(0.1)).toBe(0.25);
    expect(clampSpeed(2)).toBe(1.2);
    expect(clampSpeed(0.73)).toBe(0.75);
  });

  it('avance au tempo × vitesse', () => {
    const c = virtualClock();
    const tr = new Transport(c.clock, { bpm: 120, speed: 0.5, startDelay: 0.1 });
    tr.start(loopPlan);
    c.advance(0.1);
    expect(tr.now()).toBeCloseTo(0);
    c.advance(2);
    expect(tr.now()).toBeCloseTo(2); // 120 bpm × 50 % = 1 temps/s
  });

  it('change de vitesse sans saut de position', () => {
    const c = virtualClock();
    const tr = new Transport(c.clock, { bpm: 60, startDelay: 0 });
    tr.start(loopPlan);
    c.advance(3);
    const before = tr.now();
    tr.setSpeed(0.5);
    expect(tr.now()).toBeCloseTo(before, 12);
    c.advance(2);
    expect(tr.now()).toBeCloseTo(before + 1, 12);
    tr.setSpeed(1.2);
    c.advance(1);
    expect(tr.now()).toBeCloseTo(before + 2.2, 12);
  });

  it('pause au milieu d’une note puis reprise au même endroit', () => {
    const c = virtualClock();
    const tr = new Transport(c.clock, { bpm: 60, startDelay: 0.1 });
    tr.start(loopPlan);
    c.advance(5.6);
    tr.pause();
    const u = tr.now();
    c.advance(30);
    expect(tr.now()).toBe(u);
    tr.resume();
    expect(tr.anchorU).toBe(u);
    c.advance(0.1);
    expect(tr.now()).toBeCloseTo(u);
    c.advance(1);
    expect(tr.now()).toBeCloseTo(u + 1);
  });

  it('timeAtU est l’inverse de uAt', () => {
    const c = virtualClock();
    const tr = new Transport(c.clock, { bpm: 96, speed: 0.75 });
    tr.start(loopPlan);
    c.advance(4.2);
    for (const u of [0, 3.3, 10, 400]) expect(tr.uAt(tr.timeAtU(u))).toBeCloseTo(u, 9);
  });

  it('signale la fin d’un plan sans boucle', () => {
    const c = virtualClock();
    const tr = new Transport(c.clock, { bpm: 60, startDelay: 0 });
    tr.start({ startBeat: 0, loop: null, endBeat: 8, countInBeats: 4, breathBeats: 0 });
    c.advance(11.9);
    expect(tr.isFinished()).toBe(false);
    c.advance(0.2);
    expect(tr.isFinished()).toBe(true);
  });
});
