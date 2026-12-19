/**
 * Plan de lecture : comment la ligne de temps « jouée » (u, en temps depuis le lancement)
 * se projette sur la partition (beat musical).
 *
 * La ligne de temps est découpée en segments :
 *   - « gap » : décompte au lancement, ou mesure de respiration entre deux boucles. Rien n'est joué.
 *   - « music » : une portion de partition [mStart, mEnd) jouée à partir de uStart.
 *
 * Exemple avec boucle [s, e), décompte C, respiration B, départ p :
 *   [0, C) gap   |  [C, C+(e-p)) music p→e  |  gap B  |  music s→e  |  gap B  |  music s→e …
 *
 * Tout est en temps (beats). La vitesse n'intervient pas ici : elle ne change que la conversion en secondes.
 */

export interface PlayPlan {
  /** Beat musical de départ. */
  startBeat: number;
  /** Boucle [start, end) ou null pour jouer jusqu'à `endBeat`. */
  loop: { start: number; end: number } | null;
  /** Fin de lecture sans boucle (en beats musicaux). */
  endBeat: number;
  /** Décompte avant le premier temps. */
  countInBeats: number;
  /** Respiration entre deux passages de la boucle. */
  breathBeats: number;
}

export type Segment =
  | {
      kind: 'gap';
      /** 'countIn' au lancement, 'breath' entre deux boucles. */
      role: 'countIn' | 'breath';
      uStart: number;
      uEnd: number;
      /** Passage qui suit ce trou (0 = premier passage). */
      pass: number;
      /** Beat musical qui sera joué juste après. */
      nextBeat: number;
    }
  | {
      kind: 'music';
      uStart: number;
      uEnd: number;
      mStart: number;
      mEnd: number;
      /** Numéro du passage (0 = premier). */
      pass: number;
    };

export function validatePlan(p: PlayPlan): void {
  if (p.countInBeats < 0 || p.breathBeats < 0) throw new Error('Décompte ou respiration négatifs');
  if (p.loop) {
    if (!(p.loop.end > p.loop.start)) throw new Error('Boucle vide');
    if (p.startBeat < p.loop.start || p.startBeat >= p.loop.end) throw new Error('Départ hors de la boucle');
  } else if (!(p.endBeat > p.startBeat)) {
    throw new Error('Rien à jouer');
  }
}

/** Fin de la ligne de temps (Infinity si boucle). */
export function planEndU(p: PlayPlan): number {
  return p.loop ? Infinity : p.countInBeats + (p.endBeat - p.startBeat);
}

/** Segments qui recoupent [u1, u2), dans l'ordre. */
export function segmentsInRange(p: PlayPlan, u1: number, u2: number): Segment[] {
  const out: Segment[] = [];
  if (u2 <= u1) return out;
  const C = p.countInBeats;
  const push = (s: Segment) => {
    if (s.uEnd > u1 && s.uStart < u2 && s.uEnd > s.uStart) out.push(s);
  };

  // Rien avant 0 : u négatif = petite avance avant le décompte.
  push({ kind: 'gap', role: 'countIn', uStart: 0, uEnd: C, pass: 0, nextBeat: p.startBeat });

  if (!p.loop) {
    push({ kind: 'music', uStart: C, uEnd: C + (p.endBeat - p.startBeat), mStart: p.startBeat, mEnd: p.endBeat, pass: 0 });
    return out;
  }

  const { start: s, end: e } = p.loop;
  const first = e - p.startBeat;
  push({ kind: 'music', uStart: C, uEnd: C + first, mStart: p.startBeat, mEnd: e, pass: 0 });

  const B = p.breathBeats;
  const L = e - s;
  const P = B + L;
  const base = C + first;
  // Premier cycle k pouvant recouper u1.
  let k = Math.max(0, Math.floor((u1 - base) / P) - 1);
  for (; ; k++) {
    const uk = base + k * P;
    if (uk >= u2) break;
    push({ kind: 'gap', role: 'breath', uStart: uk, uEnd: uk + B, pass: k + 1, nextBeat: s });
    push({ kind: 'music', uStart: uk + B, uEnd: uk + P, mStart: s, mEnd: e, pass: k + 1 });
  }
  return out;
}

/** Segment contenant u (ou null avant 0 / après la fin). */
export function segmentAt(p: PlayPlan, u: number): Segment | null {
  if (u < 0) return null;
  const segs = segmentsInRange(p, u, u + 1e-9);
  return segs[0] ?? null;
}

/** Beat musical affiché à la position u, ou null pendant un décompte / une respiration. */
export function musicalBeatAt(p: PlayPlan, u: number): number | null {
  const seg = segmentAt(p, u);
  if (!seg || seg.kind !== 'music') return null;
  return seg.mStart + (u - seg.uStart);
}
