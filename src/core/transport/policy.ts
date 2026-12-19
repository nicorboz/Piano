import { beatsPerBar, songEnd, type Note, type Phrase, type Song } from '../music/song';
import type { PlayPlan } from './plan';

/** Ce que l'enfant a choisi de jouer : une boucle sur une phrase (ou une plage de phrases), ou tout le morceau. */
export interface Selection {
  /** Indices de phrases [from, to] inclus, ou null pour tout le morceau. */
  phrases: { from: number; to: number } | null;
}

export function selectionRange(song: Song, sel: Selection): { start: number; end: number } {
  if (!sel.phrases) return { start: 0, end: songEnd(song) };
  const a = song.phrases[sel.phrases.from]!;
  const b = song.phrases[sel.phrases.to]!;
  return { start: a.start, end: b.end };
}

/** Plan de lecture pour une sélection, à partir de `startBeat` (par défaut, son début). Décompte et respiration : une mesure. */
export function makePlan(song: Song, sel: Selection, startBeat?: number): PlayPlan {
  const bar = beatsPerBar(song);
  const r = selectionRange(song, sel);
  const start = startBeat === undefined ? r.start : Math.min(Math.max(startBeat, r.start), r.end - 1e-6);
  return {
    startBeat: start,
    loop: sel.phrases ? { start: r.start, end: r.end } : null,
    endBeat: r.end,
    countInBeats: bar,
    breathBeats: bar,
  };
}

/** Phrase qui contient le beat (la dernière si au-delà). */
export function phraseIndexAt(song: Song, beat: number): number {
  let idx = 0;
  song.phrases.forEach((p: Phrase, i) => {
    if (beat >= p.start - 1e-9) idx = i;
  });
  return idx;
}

/**
 * Reprise après une pause : on repart de l'attaque de la dernière note commencée,
 * pour ne jamais reprendre au milieu d'une note tenue.
 */
export function resumeBeat(notes: Note[], beat: number, minBeat: number): number {
  let best = minBeat;
  for (const n of notes) if (n.start <= beat + 1e-9 && n.start > best) best = n.start;
  return best;
}

/** « Encore ! » : début de la boucle, ou début de la phrase en cours si on joue tout le morceau. */
export function encoreBeat(song: Song, sel: Selection, beat: number | null): number {
  if (sel.phrases) return selectionRange(song, sel).start;
  if (beat === null) return 0;
  return song.phrases[phraseIndexAt(song, beat)]!.start;
}
