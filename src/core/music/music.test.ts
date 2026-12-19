import { describe, expect, it } from 'vitest';
import { auClairDeLaLune } from '../../songs/auClairDeLaLune';
import { contrast, HAND_COLORS, INK, NIGHT, RAINBOW } from './colors';
import { parseVoice } from './notation';
import { isBlack, noteName, octaveOf, parseNote, whiteIndex } from './pitch';
import { songEnd, songRange, SongSchema, sortedNotes } from './song';

describe('hauteurs', () => {
  it('nomme les notes en français', () => {
    expect(noteName(60)).toBe('Do');
    expect(noteName(62)).toBe('Ré');
    expect(noteName(57)).toBe('La');
    expect(noteName(61)).toBe('Do♯');
    expect(octaveOf(60)).toBe(4);
  });
  it('lit la notation anglo-saxonne', () => {
    expect(parseNote('C4')).toBe(60);
    expect(parseNote('A4')).toBe(69);
    expect(parseNote('G3')).toBe(55);
    expect(parseNote('Bb3')).toBe(58);
    expect(parseNote('F#5')).toBe(78);
  });
  it('classe touches blanches et noires', () => {
    expect([60, 62, 64, 65, 67, 69, 71].every((m) => !isBlack(m))).toBe(true);
    expect([61, 63, 66, 68, 70].every(isBlack)).toBe(true);
    expect(whiteIndex(72) - whiteIndex(60)).toBe(7);
  });
});

describe('notation', () => {
  it('refuse une mesure trop longue ou trop courte', () => {
    expect(() => parseVoice('C4/1 C4/1 C4/1 | C4:4/1', { hand: 'R', beatsPerBar: 4 })).toThrow(/Mesure 1 : 3 temps/);
    expect(() => parseVoice('C4:2/1 C4:3/1', { hand: 'R', beatsPerBar: 4 })).toThrow(/5 temps/);
  });
  it('refuse une note sans doigt', () => {
    expect(() => parseVoice('C4 C4 C4 C4', { hand: 'R', beatsPerBar: 4 })).toThrow(/doigt manquant/);
  });
});

describe('Au clair de la lune (référence de justesse)', () => {
  const song = auClairDeLaLune;
  const names = (from: number, to: number) =>
    sortedNotes(song)
      .filter((n) => n.start >= from && n.start < to)
      .map((n) => `${noteName(n.midi)}${n.dur === 1 ? '' : n.dur}`)
      .join(' ');
  const A = 'Do Do Do Ré Mi2 Ré2 Do Mi Ré Ré Do4';
  const B = 'Ré Ré Ré Ré La2 La2 Ré Do Si La Sol4';

  it('est valide', () => {
    expect(SongSchema.safeParse(song).success).toBe(true);
  });
  it('suit la structure A A B A', () => {
    expect(names(0, 16)).toBe(A);
    expect(names(16, 32)).toBe(A);
    expect(names(32, 48)).toBe(B);
    expect(names(48, 64)).toBe(A);
  });
  it('place La, Si et Sol du B sous le Do central', () => {
    const b = sortedNotes(song).filter((n) => n.start >= 32 && n.start < 48);
    for (const n of b) if (['La', 'Si', 'Sol'].includes(noteName(n.midi))) expect(n.midi).toBeLessThan(60);
  });
  it('dure 16 mesures et reste dans deux octaves', () => {
    expect(songEnd(song)).toBe(64);
    const r = songRange(song);
    expect(r.max - r.min).toBeLessThanOrEqual(24);
  });
  it('chaque phrase fait 2 à 4 mesures', () => {
    for (const p of song.phrases) expect((p.end - p.start) / 4).toBeGreaterThanOrEqual(2);
    for (const p of song.phrases) expect((p.end - p.start) / 4).toBeLessThanOrEqual(4);
  });
});

describe('couleurs', () => {
  it('les 7 couleurs se détachent du bleu nuit (≥ 4,5:1)', () => {
    for (const c of [...RAINBOW, ...Object.values(HAND_COLORS)]) expect(contrast(c, NIGHT)).toBeGreaterThanOrEqual(4.5);
  });
  it('le nom de note reste lisible sur chaque couleur (≥ 4,5:1)', () => {
    for (const c of [...RAINBOW, ...Object.values(HAND_COLORS)]) expect(contrast(c, INK)).toBeGreaterThanOrEqual(4.5);
  });
});
