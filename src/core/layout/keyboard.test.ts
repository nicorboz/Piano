import { describe, expect, it } from 'vitest';
import { parseNote, pitchClass } from '../music/pitch';
import { chooseRange, followWindow, hitTest, layoutKeyboard, whiteCount } from './keyboard';

describe('clavier', () => {
  it('Au clair de la lune sur iPad : au moins 13 blanches, toutes > 60 px, contient Sol3–Mi4, commence sur Do ou Fa', () => {
    const r = chooseRange(parseNote('G3'), parseNote('E4'), 13, 19);
    expect(whiteCount(r)).toBeGreaterThanOrEqual(13);
    expect(r.lo).toBeLessThanOrEqual(parseNote('G3'));
    expect(r.hi).toBeGreaterThanOrEqual(parseNote('E4'));
    expect([0, 5]).toContain(pitchClass(r.lo));
    const g = layoutKeyboard(r, 1180, 320);
    expect(g.whiteW).toBeGreaterThanOrEqual(60);
  });

  it('deux octaves tiennent sur iPad avec des touches d’au moins 60 px', () => {
    const r = chooseRange(parseNote('C4'), parseNote('C6'), 13, 19);
    expect(layoutKeyboard(r, 1180, 320).whiteW).toBeGreaterThanOrEqual(60);
  });

  it('touche noire prioritaire en haut, blanche en bas', () => {
    const g = layoutKeyboard({ lo: 60, hi: 71 }, 700, 300);
    const csX = g.keys.find((k) => k.midi === 61)!;
    expect(hitTest(g, csX.x + csX.w / 2, 10)).toBe(61);
    expect(hitTest(g, csX.x + csX.w / 2, 290)).toBeOneOf([60, 62]);
    expect(hitTest(g, 5, 290)).toBe(60);
    expect(hitTest(g, 699, 290)).toBe(71);
    expect(hitTest(g, 701, 10)).toBeNull();
  });

  it('chaque note a exactement une touche', () => {
    const g = layoutKeyboard({ lo: 55, hi: 76 }, 1180, 320);
    for (let m = 55; m <= 76; m++) expect(g.keys.filter((k) => k.midi === m).length).toBe(1);
  });

  it('la fenêtre iPhone suit les notes à venir', () => {
    const full = { lo: parseNote('C3'), hi: parseNote('C6') };
    const lo0 = parseNote('C4');
    expect(followWindow(lo0, [parseNote('E4'), parseNote('G4')], 11, full)).toBe(lo0);
    const moved = followWindow(lo0, [parseNote('A5'), parseNote('C6')], 11, full);
    expect(moved).toBeGreaterThan(lo0);
    const down = followWindow(lo0, [parseNote('G3')], 11, full);
    expect(down).toBe(parseNote('G3'));
  });
});
