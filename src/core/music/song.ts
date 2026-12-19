import { z } from 'zod';

/**
 * Format d'un morceau, version 1.
 * Toutes les positions et durées sont en temps (beats = noires, sauf mesure composée plus tard).
 */
export const SONG_SCHEMA_VERSION = 1;

export const HandSchema = z.enum(['R', 'L']);
export type Hand = z.infer<typeof HandSchema>;

export const NoteSchema = z.object({
  /** Hauteur MIDI. */
  midi: z.number().int().min(21).max(108),
  /** Début, en temps depuis le début du morceau. */
  start: z.number().min(0),
  /** Durée en temps. */
  dur: z.number().positive(),
  hand: HandSchema,
  /** Doigt 1 (pouce) à 5 (auriculaire). */
  finger: z.number().int().min(1).max(5),
  /** Doigt proposé automatiquement, à vérifier par un adulte. */
  fingerToCheck: z.boolean().optional(),
});
export type Note = z.infer<typeof NoteSchema>;

export const PhraseSchema = z.object({
  id: z.string().min(1),
  /** Libellé court affiché dans la frise (« A », « B »…). */
  label: z.string().min(1),
  start: z.number().min(0),
  end: z.number().positive(),
});
export type Phrase = z.infer<typeof PhraseSchema>;

export const SongSchema = z
  .object({
    schemaVersion: z.literal(SONG_SCHEMA_VERSION),
    id: z.string().regex(/^[a-z0-9-]+$/),
    title: z.string().min(1),
    composer: z.string().min(1),
    source: z.object({
      description: z.string().min(1),
      url: z.string().optional(),
      license: z.string().min(1),
    }),
    world: z.number().int().min(1).max(5),
    difficulty: z.number().int().min(1).max(4),
    /** Tempo d'origine, en temps par minute. */
    bpm: z.number().min(20).max(300),
    timeSignature: z.tuple([z.number().int().min(1).max(12), z.number().int()]),
    /** Armure : nombre de dièses (>0) ou de bémols (<0). */
    keySignature: z.number().int().min(-7).max(7),
    phrases: z.array(PhraseSchema).min(1),
    notes: z.array(NoteSchema).min(1),
  })
  .superRefine((song, ctx) => {
    const sorted = [...song.phrases].sort((a, b) => a.start - b.start);
    for (let i = 1; i < sorted.length; i++) {
      if (sorted[i]!.start < sorted[i - 1]!.end - 1e-9) {
        ctx.addIssue({ code: 'custom', message: `Les phrases ${sorted[i - 1]!.id} et ${sorted[i]!.id} se chevauchent` });
      }
    }
    for (const p of song.phrases) {
      if (p.end <= p.start) ctx.addIssue({ code: 'custom', message: `Phrase ${p.id} vide` });
    }
  });
export type Song = z.infer<typeof SongSchema>;

export function beatsPerBar(song: Song): number {
  // Pour 4/4, 3/4, 2/4 : une noire par temps. Les mesures composées seront gérées à l'import (étape 4).
  const [num, den] = song.timeSignature;
  return (num * 4) / den;
}

export function songEnd(song: Song): number {
  let end = 0;
  for (const n of song.notes) end = Math.max(end, n.start + n.dur);
  for (const p of song.phrases) end = Math.max(end, p.end);
  return end;
}

export function songRange(song: Song): { min: number; max: number } {
  let min = Infinity;
  let max = -Infinity;
  for (const n of song.notes) {
    min = Math.min(min, n.midi);
    max = Math.max(max, n.midi);
  }
  return { min, max };
}

export function hands(song: Song): Hand[] {
  const set = new Set(song.notes.map((n) => n.hand));
  return (['R', 'L'] as const).filter((h) => set.has(h));
}

/** Notes triées par début puis hauteur ; chaque note reçoit un index stable. */
export function sortedNotes(song: Song): Note[] {
  return [...song.notes].sort((a, b) => a.start - b.start || a.midi - b.midi);
}
