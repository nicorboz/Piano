import { isBlack, pitchClass, whiteIndex } from '../music/pitch';
import { SONG_SCHEMA_VERSION, type Note, type Phrase, type Song } from '../music/song';
import type { RawMelody, RawNote } from './musicxml';

// ---------------------------------------------------------------------------
// Tonalité : estimation d'après les notes (profils de Krumhansl), plus fiable que l'armure saisie.
// ---------------------------------------------------------------------------

const MAJOR = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const MINOR = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];

function correlate(a: number[], b: number[]): number {
  const ma = a.reduce((s, x) => s + x, 0) / a.length;
  const mb = b.reduce((s, x) => s + x, 0) / b.length;
  let num = 0;
  let da = 0;
  let db = 0;
  for (let i = 0; i < a.length; i++) {
    num += (a[i]! - ma) * (b[i]! - mb);
    da += (a[i]! - ma) ** 2;
    db += (b[i]! - mb) ** 2;
  }
  return num / Math.sqrt(da * db || 1);
}

export interface KeyEstimate {
  tonic: number;
  mode: 'major' | 'minor';
}

export function estimateKey(notes: RawNote[], hint?: { fifths: number; mode: 'major' | 'minor' }): KeyEstimate {
  const hist = new Array(12).fill(0) as number[];
  for (const n of notes) hist[pitchClass(n.midi)]! += n.dur;
  // La dernière note pèse beaucoup : les mélodies finissent presque toujours sur la tonique.
  const last = notes.at(-1);
  if (last) hist[pitchClass(last.midi)]! += Math.max(1, last.dur) * 2;
  let best: KeyEstimate & { r: number } = { tonic: 0, mode: 'major', r: -Infinity };
  for (let t = 0; t < 12; t++) {
    for (const [mode, prof] of [
      ['major', MAJOR],
      ['minor', MINOR],
    ] as const) {
      const rotated = prof.map((_, i) => prof[(i - t + 12) % 12]!);
      let r = correlate(hist, rotated);
      // Léger avantage à l'armure écrite quand elle est cohérente.
      if (hint) {
        const hTonic = (((hint.fifths * 7) % 12) + 12 + (hint.mode === 'minor' ? 9 : 0)) % 12;
        if (hTonic === t && hint.mode === mode) r += 0.03;
      }
      if (r > best.r) best = { tonic: t, mode, r };
    }
  }
  return { tonic: best.tonic, mode: best.mode };
}

// ---------------------------------------------------------------------------
// Transposition : Do majeur (ou La mineur), autour du Do central, pour la main droite.
// ---------------------------------------------------------------------------

export function chooseTransposition(notes: RawNote[], key: KeyEstimate): number {
  const target = key.mode === 'major' ? 0 : 9;
  const base = (((target - key.tonic) % 12) + 12) % 12;
  const min = Math.min(...notes.map((n) => n.midi));
  const max = Math.max(...notes.map((n) => n.midi));
  let best = base;
  let bestScore = Infinity;
  for (const shift of [base - 36, base - 24, base - 12, base, base + 12, base + 24]) {
    const lo = min + shift;
    const hi = max + shift;
    // Idéal : la mélodie commence vers le Do central (main droite), sans descendre sous Fa3.
    const center = (lo + hi) / 2;
    let score = Math.abs(center - 67);
    if (lo < 53) score += (53 - lo) * 3;
    if (hi > 84) score += (hi - 84) * 3;
    if (score < bestScore) {
      bestScore = score;
      best = shift;
    }
  }
  return best;
}

// ---------------------------------------------------------------------------
// Rythme : grille d'un douzième de noire (croches, doubles, triolets).
// ---------------------------------------------------------------------------

export function quantize(x: number): number {
  return Math.round(x * 12) / 12;
}

// ---------------------------------------------------------------------------
// Phrases : 2 à 4 mesures, coupées aux respirations (note longue ou silence en fin de mesure).
// ---------------------------------------------------------------------------

export function segmentPhrases(notes: Note[], barLen: number, totalBars: number, pickup: number): Phrase[] {
  const endsWell = (bar: number): number => {
    // Qualité d'une coupure après la mesure `bar` (1-indexée).
    const lineT = bar * barLen - pickup;
    const sounding = notes.filter((n) => n.start < lineT - 1e-6 && n.start + n.dur > lineT - barLen / 2 - 1e-6);
    const last = notes.filter((n) => n.start < lineT - 1e-6).at(-1);
    let q = 0;
    if (last && last.dur >= barLen / 2 - 1e-6) q += 2;
    if (last && last.start + last.dur < lineT - 1e-6) q += 1.5; // silence avant la barre
    if (sounding.length === 0) q += 0.5;
    return q;
  };
  if (totalBars <= 4) return [{ id: 'p1', label: '1', start: 0, end: totalBars * barLen }];
  // Programmation dynamique sur les fins de phrase.
  const best: { score: number; prev: number }[] = Array.from({ length: totalBars + 1 }, () => ({ score: -Infinity, prev: -1 }));
  best[0] = { score: 0, prev: -1 };
  for (let b = 2; b <= totalBars; b++) {
    for (const len of [2, 3, 4]) {
      const a = b - len;
      if (a < 0 || best[a]!.score === -Infinity) continue;
      const bonus = len === 4 ? 1.5 : len === 2 ? 0.6 : 0;
      const s = best[a]!.score + bonus + (b === totalBars ? 2 : endsWell(b));
      if (s > best[b]!.score) best[b] = { score: s, prev: a };
    }
  }
  if (best[totalBars]!.score === -Infinity) {
    // Morceau de 1 mesure de trop (ex. 5) : une phrase de 5 mesures plutôt que rien.
    return [{ id: 'p1', label: '1', start: 0, end: totalBars * barLen }];
  }
  const cuts: number[] = [];
  for (let b = totalBars; b > 0; b = best[b]!.prev) cuts.unshift(b);
  const phrases: Phrase[] = [];
  let start = 0;
  cuts.forEach((b, i) => {
    // L'anacrouse appartient à la phrase qui suit.
    const end = b === totalBars ? totalBars * barLen : b * barLen - pickup;
    phrases.push({ id: `p${i + 1}`, label: String(i + 1), start, end });
    start = end;
  });
  return phrases;
}

// ---------------------------------------------------------------------------
// Doigtés main droite pour une petite main (programmation dynamique).
// ---------------------------------------------------------------------------

/** Écart confortable (demi-tons) entre deux doigts pour une main d'enfant de 8 ans. */
const STRETCH: Record<string, number> = {
  '1-2': 4, '1-3': 5, '1-4': 7, '1-5': 8,
  '2-3': 2, '2-4': 4, '2-5': 5,
  '3-4': 2, '3-5': 4,
  '4-5': 2,
};
export function maxStretch(f: number, g: number): number {
  const a = Math.min(f, g);
  const b = Math.max(f, g);
  return STRETCH[`${a}-${b}`] ?? 0;
}

function transitionCost(a: number, f: number, b: number, g: number, gapBeats: number): number {
  const d = b - a;
  if (d === 0) return f === g ? 0 : 1.5;
  if (f === g) return 12;
  const wd = whiteIndex(b) - whiteIndex(a);
  const up = d > 0;
  let cost = 0;
  const natural = up ? g > f : g < f;
  if (natural) {
    if (Math.abs(d) > maxStretch(f, g)) {
      // Déplacement de la main : acceptable s'il y a le temps (note longue ou silence avant).
      cost += gapBeats >= 1 ? 3 : 7;
    }
    cost += Math.abs(Math.abs(wd) - Math.abs(g - f)) * 1.2;
  } else {
    // Passage du pouce (montée) ou d'un doigt par-dessus le pouce (descente).
    const ok = up ? g === 1 && f >= 2 && f <= 4 : f === 1 && g >= 2 && g <= 4;
    cost += ok ? 4 + (Math.abs(d) > 5 ? 3 : 0) : 25;
  }
  if (isBlack(b) && (g === 1 || g === 5)) cost += 2;
  return cost;
}

export function fingerMelody(notes: Note[]): number[] {
  const n = notes.length;
  if (n === 0) return [];
  const F = [1, 2, 3, 4, 5];
  const cost: number[][] = [F.map((g) => (isBlack(notes[0]!.midi) && g === 1 ? 2 : 0))];
  const back: number[][] = [F.map(() => -1)];
  for (let i = 1; i < n; i++) {
    const a = notes[i - 1]!;
    const b = notes[i]!;
    const gap = b.start - a.start;
    cost.push([]);
    back.push([]);
    for (const g of F) {
      let best = Infinity;
      let arg = 0;
      for (const f of F) {
        const c = cost[i - 1]![f - 1]! + transitionCost(a.midi, f, b.midi, g, gap);
        if (c < best) {
          best = c;
          arg = f;
        }
      }
      cost[i]![g - 1] = best;
      back[i]![g - 1] = arg;
    }
  }
  const out = new Array<number>(n);
  let g = cost[n - 1]!.indexOf(Math.min(...cost[n - 1]!)) + 1;
  for (let i = n - 1; i >= 0; i--) {
    out[i] = g;
    g = back[i]![g - 1]!;
  }
  return out;
}

/** Transitions qui demandent un déplacement rapide de la main (moins d'un temps pour se replacer). */
export function awkwardTransitions(notes: Note[]): number {
  let bad = 0;
  for (let i = 1; i < notes.length; i++) {
    const a = notes[i - 1]!;
    const b = notes[i]!;
    if (a.midi === b.midi) continue;
    const up = b.midi > a.midi;
    const natural = up ? b.finger > a.finger : b.finger < a.finger;
    const crossing = up ? b.finger === 1 : a.finger === 1;
    const fits = natural && Math.abs(b.midi - a.midi) <= maxStretch(a.finger, b.finger);
    if (!fits && !crossing && b.start - a.start < 1) bad++;
  }
  return bad;
}

// ---------------------------------------------------------------------------
// Assemblage : mélodie brute → morceau « Facile ».
// ---------------------------------------------------------------------------

export interface ArrangeMeta {
  id: string;
  title: string;
  composer: string;
  world: number;
  source: Song['source'];
  /** Tempo à utiliser si la partition n'en donne pas (ou en donne un farfelu). */
  defaultBpm: number;
}

export interface ArrangeReport {
  transposition: number;
  key: KeyEstimate;
  distinctNotes: number;
  range: number;
  awkward: number;
  shortest: number;
  warnings: string[];
}

export function arrangeEasy(raw: RawMelody, meta: ArrangeMeta): { song: Song; report: ArrangeReport } {
  const warnings = [...raw.warnings];
  const key = estimateKey(raw.notes, { fifths: raw.keyFifths, mode: raw.mode });
  const shift = chooseTransposition(raw.notes, key);
  const [num, den] = raw.timeSignature;
  const barLen = (num * 4) / den;

  let notes: Note[] = raw.notes.map((n) => ({
    midi: n.midi + shift,
    start: quantize(n.start),
    dur: Math.max(1 / 12, quantize(n.dur)),
    hand: 'R' as const,
    finger: 1,
  }));
  // Garde-fous après quantification.
  notes = notes.filter((n, i) => i === 0 || n.start > notes[i - 1]!.start - 1e-9);
  for (let i = 1; i < notes.length; i++) {
    const a = notes[i - 1]!;
    const b = notes[i]!;
    if (a.start + a.dur > b.start) a.dur = b.start - a.start;
  }
  notes = notes.filter((n) => n.dur > 0);

  const lastEnd = Math.max(...notes.map((n) => n.start + n.dur));
  const totalBars = Math.max(1, Math.ceil(lastEnd / barLen - 1e-6));
  const fingers = fingerMelody(notes);
  notes.forEach((n, i) => {
    n.finger = fingers[i]!;
    n.fingerToCheck = true;
  });
  const phrases = segmentPhrases(notes, barLen, totalBars, raw.pickup);

  const distinct = new Set(notes.map((n) => n.midi)).size;
  const range = Math.max(...notes.map((n) => n.midi)) - Math.min(...notes.map((n) => n.midi));
  const shortest = Math.min(...notes.map((n) => n.dur));
  const awkward = awkwardTransitions(notes);
  const blacks = notes.filter((n) => isBlack(n.midi)).length;

  // Difficulté 1–4 : nombre de notes différentes, étendue, rythme, déplacements, touches noires.
  let score = 0;
  score += distinct <= 5 ? 0 : distinct <= 7 ? 1 : distinct <= 9 ? 2 : 3;
  score += range <= 7 ? 0 : range <= 12 ? 1 : 2;
  score += shortest >= 1 ? 0 : shortest >= 0.5 ? 1 : 2;
  score += awkward === 0 ? 0 : awkward <= 3 ? 1 : 2;
  score += blacks === 0 ? 0 : 1;
  score += totalBars > 32 ? 1 : 0;
  const difficulty = score <= 2 ? 1 : score <= 4 ? 2 : score <= 6 ? 3 : 4;

  let bpm = raw.tempo && raw.tempo >= 40 && raw.tempo <= 200 ? Math.round(raw.tempo) : meta.defaultBpm;
  if (!raw.tempo) warnings.push('Tempo absent de la partition : tempo par défaut');

  const song: Song = {
    schemaVersion: SONG_SCHEMA_VERSION,
    id: meta.id,
    title: meta.title,
    composer: meta.composer,
    source: meta.source,
    world: meta.world,
    difficulty,
    bpm,
    timeSignature: [num, den],
    keySignature: 0,
    phrases,
    notes,
  };
  return { song, report: { transposition: shift, key, distinctNotes: distinct, range, awkward, shortest, warnings } };
}
