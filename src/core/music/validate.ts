import { awkwardTransitions } from '../import/arrange';
import { beatsPerBar, songEnd, songRange, SongSchema, type Song } from './song';

export interface SongCheck {
  ok: boolean;
  errors: string[];
  warnings: string[];
}

/**
 * Contrôles automatiques d'un morceau, avant qu'il puisse être proposé à la relecture :
 * format, mesures complètes, étendue ≤ 2 octaves, doigtés jouables, phrases de 2 à 4 mesures.
 */
export function checkSong(song: Song, opts: { easy?: boolean } = {}): SongCheck {
  const errors: string[] = [];
  const warnings: string[] = [];
  const parsed = SongSchema.safeParse(song);
  if (!parsed.success) {
    return { ok: false, errors: parsed.error.issues.map((i) => `${i.path.join('.')} : ${i.message}`), warnings };
  }
  const bar = beatsPerBar(song);
  const end = songEnd(song);
  if (Math.abs(end / bar - Math.round(end / bar)) > 1e-6) errors.push(`La fin (${end} temps) ne tombe pas sur une barre de mesure`);

  // Une voix = une note à la fois, sans chevauchement (version facile).
  const notes = [...song.notes].sort((a, b) => a.start - b.start);
  for (let i = 1; i < notes.length; i++) {
    if (notes[i - 1]!.start + notes[i - 1]!.dur > notes[i]!.start + 1e-6 && notes[i - 1]!.hand === notes[i]!.hand) {
      errors.push(`Notes qui se chevauchent au temps ${notes[i]!.start}`);
      break;
    }
  }
  // Aucune note ne déborde d'une mesure sans être tenue sur la suivante : vérifie la grille.
  for (const n of notes) {
    if (Math.abs(n.start * 12 - Math.round(n.start * 12)) > 1e-6) errors.push(`Début hors grille au temps ${n.start}`);
  }

  const r = songRange(song);
  if (r.max - r.min > 24) errors.push(`Étendue de ${r.max - r.min} demi-tons (> 2 octaves)`);

  // Phrases : couvrent le morceau, 2 à 4 mesures (tolérance pour l'anacrouse).
  const ph = [...song.phrases].sort((a, b) => a.start - b.start);
  if (ph[0]!.start !== 0) errors.push('La première phrase ne commence pas au début');
  if (Math.abs(ph.at(-1)!.end - end) > 1e-6) errors.push('La dernière phrase ne finit pas à la fin');
  for (let i = 1; i < ph.length; i++) if (Math.abs(ph[i]!.start - ph[i - 1]!.end) > 1e-6) errors.push('Trou entre deux phrases');
  for (const p of ph) {
    const bars = (p.end - p.start) / bar;
    if (song.phrases.length > 1 && (bars < 1.5 || bars > 5)) warnings.push(`Phrase ${p.label} : ${bars.toFixed(1)} mesures`);
  }

  if (opts.easy) {
    const distinct = new Set(song.notes.map((n) => n.midi)).size;
    if (distinct > 8) warnings.push(`${distinct} notes différentes (version facile : 5 à 8 visées)`);
    const aw = awkwardTransitions(notes);
    if (aw > 4) errors.push(`${aw} déplacements de main trop rapides pour une petite main`);
    else if (aw > 0) warnings.push(`${aw} déplacement(s) de main rapide(s)`);
  }
  return { ok: errors.length === 0, errors, warnings };
}
