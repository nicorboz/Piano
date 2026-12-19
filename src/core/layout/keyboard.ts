import { isBlack, pitchClass, whiteIndex } from '../music/pitch';

/** Étendue affichée : de `lo` à `hi` inclus, toutes deux des touches blanches. */
export interface KeyRange {
  lo: number;
  hi: number;
}

export function whiteCount(r: KeyRange): number {
  return whiteIndex(r.hi) - whiteIndex(r.lo) + 1;
}

function whiteDown(m: number): number {
  return isBlack(m) ? m - 1 : m;
}
function whiteUp(m: number): number {
  return isBlack(m) ? m + 1 : m;
}
function nextWhite(m: number): number {
  return whiteUp(m + 1);
}
function prevWhite(m: number): number {
  return whiteDown(m - 1);
}

/**
 * Choisit l'étendue du clavier : toutes les notes du morceau, élargie jusqu'à `minWhites`
 * touches blanches (pour ne pas avoir des touches géantes), en commençant si possible sur un Do ou un Fa.
 * Si le morceau demande plus que `maxWhites`, renvoie l'étendue complète : l'appelant utilise alors une fenêtre qui suit.
 */
export function chooseRange(min: number, max: number, minWhites: number, maxWhites: number): KeyRange {
  let lo = whiteDown(min);
  let hi = whiteUp(max);
  if (whiteCount({ lo, hi }) >= maxWhites) return { lo, hi };
  const target = Math.min(minWhites, maxWhites);
  let toggle = false;
  while (whiteCount({ lo, hi }) < target) {
    if (toggle) hi = nextWhite(hi);
    else lo = prevWhite(lo);
    toggle = !toggle;
  }
  // Décale la fenêtre (sans perdre de note) pour qu'elle commence sur un Do, sinon un Fa.
  for (const wanted of [0, 5]) {
    for (let shift = 0; shift <= 3; shift++) {
      for (const dir of [-1, 1]) {
        let l = lo;
        let h = hi;
        for (let i = 0; i < shift; i++) {
          l = dir < 0 ? prevWhite(l) : nextWhite(l);
          h = dir < 0 ? prevWhite(h) : nextWhite(h);
        }
        if (l <= min && h >= max && pitchClass(l) === wanted && l >= 21 && h <= 108) return { lo: l, hi: h };
      }
    }
  }
  return { lo, hi };
}

export interface KeyRect {
  midi: number;
  black: boolean;
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Décalage horizontal des touches noires (en fraction de touche blanche), comme sur un vrai piano. */
const BLACK_OFFSET: Record<number, number> = { 1: -0.08, 3: 0.08, 6: -0.1, 8: 0, 10: 0.1 };

export interface KeyboardGeometry {
  range: KeyRange;
  width: number;
  height: number;
  whiteW: number;
  blackW: number;
  blackH: number;
  keys: KeyRect[];
  /** Touches noires d'abord : ordre de test pour le toucher. */
  hitOrder: KeyRect[];
}

export function layoutKeyboard(range: KeyRange, width: number, height: number): KeyboardGeometry {
  const n = whiteCount(range);
  const whiteW = width / n;
  const blackW = whiteW * 0.6;
  const blackH = height * 0.62;
  const base = whiteIndex(range.lo);
  const keys: KeyRect[] = [];
  for (let m = range.lo; m <= range.hi; m++) {
    if (!isBlack(m)) {
      keys.push({ midi: m, black: false, x: (whiteIndex(m) - base) * whiteW, y: 0, w: whiteW, h: height });
    }
  }
  for (let m = range.lo + 1; m < range.hi; m++) {
    if (isBlack(m)) {
      const boundary = (whiteIndex(m + 1) - base) * whiteW;
      const cx = boundary + (BLACK_OFFSET[pitchClass(m)] ?? 0) * whiteW;
      keys.push({ midi: m, black: true, x: cx - blackW / 2, y: 0, w: blackW, h: blackH });
    }
  }
  const hitOrder = [...keys.filter((k) => k.black), ...keys.filter((k) => !k.black)];
  return { range, width, height, whiteW, blackW, blackH, keys, hitOrder };
}

/** Touche sous le point (x, y), ou null. */
export function hitTest(g: KeyboardGeometry, x: number, y: number): number | null {
  if (x < 0 || x >= g.width || y < 0 || y >= g.height) return null;
  for (const k of g.hitOrder) {
    if (x >= k.x && x < k.x + k.w && y >= k.y && y < k.y + k.h) return k.midi;
  }
  return null;
}

export function keyRect(g: KeyboardGeometry, midi: number): KeyRect | undefined {
  return g.keys.find((k) => k.midi === midi);
}

/**
 * Fenêtre qui suit le morceau (iPhone) : renvoie la touche blanche de gauche
 * pour que les notes à venir tiennent dans `visibleWhites`, en bougeant le moins possible.
 */
export function followWindow(currentLo: number, upcoming: number[], visibleWhites: number, full: KeyRange): number {
  if (upcoming.length === 0) return currentLo;
  const lo = whiteDown(Math.min(...upcoming));
  const hi = whiteUp(Math.max(...upcoming));
  let start = currentLo;
  const endOf = (s: number) => {
    let h = s;
    for (let i = 1; i < visibleWhites; i++) h = nextWhite(h);
    return h;
  };
  // Décale juste assez pour inclure les notes à venir (priorité à la plus proche : la première).
  while (endOf(start) < hi && start < lo) start = nextWhite(start);
  while (start > lo) start = prevWhite(start);
  // Reste dans l'étendue complète.
  while (start < full.lo) start = nextWhite(start);
  while (endOf(start) > full.hi && start > full.lo) start = prevWhite(start);
  return start;
}
