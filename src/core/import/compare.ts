import type { RawNote } from './musicxml';

/**
 * Comparaison de deux mélodies, indépendante de la tonalité (intervalles) et de l'unité de temps
 * (durées rapportées à la durée la plus fréquente). Sert à recouper plusieurs partitions d'un même titre :
 * une mélodie confirmée par une autre source indépendante est bien plus sûre qu'une saisie isolée.
 */
export type Token = string;

export function tokens(notes: RawNote[]): Token[] {
  if (notes.length === 0) return [];
  const counts = new Map<number, number>();
  for (const n of notes) {
    const d = Math.round(n.dur * 12);
    counts.set(d, (counts.get(d) ?? 0) + 1);
  }
  const unit = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]![0] || 12;
  const out: Token[] = [];
  for (let i = 1; i < notes.length; i++) {
    const iv = notes[i]!.midi - notes[i - 1]!.midi;
    const ratio = Math.round(((notes[i - 1]!.dur * 12) / unit) * 4) / 4;
    out.push(`${iv}:${ratio}`);
  }
  return out;
}

/**
 * Similarité de la plus courte à l'intérieur de la plus longue (début et fin libres dans la plus longue) :
 * un couplet seul « tient » dans une version avec reprises. 1 = identique.
 */
export function similarity(a: Token[], b: Token[]): number {
  const [s, l] = a.length <= b.length ? [a, b] : [b, a];
  if (s.length === 0) return 0;
  // Distance d'édition semi-globale, ligne par ligne.
  let prev = new Array<number>(l.length + 1).fill(0);
  for (let i = 1; i <= s.length; i++) {
    const cur = new Array<number>(l.length + 1);
    cur[0] = i;
    for (let j = 1; j <= l.length; j++) {
      const sub = s[i - 1] === l[j - 1] ? 0 : intervalOnly(s[i - 1]!) === intervalOnly(l[j - 1]!) ? 0.5 : 1;
      cur[j] = Math.min(prev[j - 1]! + sub, prev[j]! + 1, cur[j - 1]! + 1);
    }
    prev = cur;
  }
  const dist = Math.min(...prev);
  return Math.max(0, 1 - dist / s.length);
}

function intervalOnly(t: Token): string {
  return t.slice(0, t.indexOf(':'));
}

export interface Candidate {
  key: string;
  tokens: Token[];
  /** Préférence à égalité (note, vues…). */
  weight: number;
  length: number;
}

export interface Consensus {
  chosen: string;
  /** Sources indépendantes qui confirment la mélodie choisie. */
  support: string[];
  scores: Record<string, number>;
}

/** Choisit la mélodie la plus confirmée par les autres. */
export function consensus(cands: Candidate[], threshold = 0.85): Consensus | null {
  if (cands.length === 0) return null;
  const sim = (i: number, j: number) => similarity(cands[i]!.tokens, cands[j]!.tokens);
  const support: string[][] = cands.map(() => []);
  for (let i = 0; i < cands.length; i++) {
    for (let j = i + 1; j < cands.length; j++) {
      // On ne compare que des longueurs du même ordre (un couplet contre la chanson entière, pas contre 3 notes).
      const ratio = Math.min(cands[i]!.length, cands[j]!.length) / Math.max(cands[i]!.length, cands[j]!.length);
      if (ratio < 0.4) continue;
      const s = sim(i, j);
      if (s >= threshold) {
        support[i]!.push(cands[j]!.key);
        support[j]!.push(cands[i]!.key);
      }
    }
  }
  let best = 0;
  for (let i = 1; i < cands.length; i++) {
    const a = support[i]!.length;
    const b = support[best]!.length;
    if (a > b || (a === b && (cands[i]!.length > cands[best]!.length || (cands[i]!.length === cands[best]!.length && cands[i]!.weight > cands[best]!.weight)))) best = i;
  }
  const scores: Record<string, number> = {};
  cands.forEach((c, i) => (scores[c.key] = support[i]!.length));
  return { chosen: cands[best]!.key, support: support[best]!, scores };
}
