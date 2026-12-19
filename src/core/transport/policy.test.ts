import { describe, expect, it } from 'vitest';
import { auClairDeLaLune as song } from '../../songs/auClairDeLaLune';
import { encoreBeat, makePlan, phraseIndexAt, resumeBeat } from './policy';

describe('règles de lecture', () => {
  it('une phrase en boucle, avec décompte et respiration d’une mesure', () => {
    const p = makePlan(song, { phrases: { from: 2, to: 2 } });
    expect(p).toMatchObject({ startBeat: 32, loop: { start: 32, end: 48 }, countInBeats: 4, breathBeats: 4 });
  });
  it('tout le morceau, sans boucle', () => {
    const p = makePlan(song, { phrases: null });
    expect(p).toMatchObject({ startBeat: 0, loop: null, endBeat: 64 });
  });
  it('boucle personnalisée sur plusieurs phrases', () => {
    expect(makePlan(song, { phrases: { from: 0, to: 1 } }).loop).toEqual({ start: 0, end: 32 });
  });
  it('reprise : jamais au milieu d’une note tenue', () => {
    // Mi blanche de 4 à 6 : pause à 5,3 → reprise à 4.
    expect(resumeBeat(song.notes, 5.3, 0)).toBe(4);
    expect(resumeBeat(song.notes, 2.0, 0)).toBe(2);
    expect(resumeBeat(song.notes, 33, 32)).toBe(33);
  });
  it('Encore ! revient au début du passage', () => {
    expect(encoreBeat(song, { phrases: { from: 1, to: 1 } }, 25)).toBe(16);
    expect(encoreBeat(song, { phrases: null }, 37)).toBe(32);
    expect(phraseIndexAt(song, 63.9)).toBe(3);
  });
});
