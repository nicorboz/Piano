// Hauteurs : numéros MIDI (60 = Do central, Do4 en notation scientifique).

export const MIDDLE_C = 60;

/** Noms français des 12 demi-tons, avec dièses. */
const NAMES = ['Do', 'Do♯', 'Ré', 'Ré♯', 'Mi', 'Fa', 'Fa♯', 'Sol', 'Sol♯', 'La', 'La♯', 'Si'] as const;

/** Rang de la note naturelle (0 = Do … 6 = Si) pour chaque demi-ton. Les dièses prennent la naturelle du dessous. */
const LETTER_INDEX = [0, 0, 1, 1, 2, 3, 3, 4, 4, 5, 5, 6] as const;

const BLACK = [false, true, false, true, false, false, true, false, true, false, true, false] as const;

export function pitchClass(midi: number): number {
  return ((midi % 12) + 12) % 12;
}

export function noteName(midi: number): string {
  return NAMES[pitchClass(midi)]!;
}

/** Octave scientifique : 60 → 4. */
export function octaveOf(midi: number): number {
  return Math.floor(midi / 12) - 1;
}

export function isBlack(midi: number): boolean {
  return BLACK[pitchClass(midi)]!;
}

/** 0 = Do, 1 = Ré, … 6 = Si (les dièses comptent comme la naturelle du dessous). */
export function letterIndex(midi: number): number {
  return LETTER_INDEX[pitchClass(midi)]!;
}

/** Nombre de touches blanches strictement avant `midi` depuis MIDI 0. Sert au placement sur le clavier. */
export function whiteIndex(midi: number): number {
  const oct = Math.floor(midi / 12);
  const pc = pitchClass(midi);
  const whitesBefore = [0, 1, 1, 2, 2, 3, 4, 4, 5, 5, 6, 6][pc]!;
  return oct * 7 + whitesBefore;
}

export function midiToFrequency(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

/** Parse « C4 », « F#3 », « Bb2 » → MIDI. Utilisé pour écrire les morceaux et les tests. */
export function parseNote(s: string): number {
  const m = /^([A-Ga-g])([#b♯♭]?)(-?\d)$/.exec(s.trim());
  if (!m) throw new Error(`Note illisible : « ${s} »`);
  const base = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[m[1]!.toUpperCase() as 'C']!;
  const acc = m[2] === '#' || m[2] === '♯' ? 1 : m[2] === 'b' || m[2] === '♭' ? -1 : 0;
  return (Number(m[3]) + 1) * 12 + base + acc;
}
