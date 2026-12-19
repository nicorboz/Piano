import { letterIndex } from './pitch';
import type { Hand } from './song';

/** Fond de l'écran de jeu (bleu nuit). */
export const NIGHT = '#0e1730';
/** Texte posé sur une note colorée. */
export const INK = '#0e1730';

/** Arc-en-ciel : une couleur par nom de note (Do … Si). Les dièses prennent la couleur de la note du dessous. */
export const RAINBOW = ['#ff6f61', '#ffa040', '#ffd84a', '#7fdb5a', '#3fcfd8', '#76a4ff', '#c99bff'] as const;

export const HAND_COLORS: Record<Hand, string> = { R: '#ffa040', L: '#5fb0ff' };

export type Palette = 'rainbow' | 'hands';

export function noteColor(midi: number, hand: Hand, palette: Palette): string {
  return palette === 'rainbow' ? RAINBOW[letterIndex(midi)]! : HAND_COLORS[hand];
}

/** Luminance relative WCAG. */
export function luminance(hex: string): number {
  const v = hex.replace('#', '');
  const ch = [0, 2, 4].map((i) => parseInt(v.slice(i, i + 2), 16) / 255);
  const lin = ch.map((c) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)));
  return 0.2126 * lin[0]! + 0.7152 * lin[1]! + 0.0722 * lin[2]!;
}

export function contrast(a: string, b: string): number {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}
