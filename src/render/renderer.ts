import { INK, NIGHT, noteColor, type Palette } from '../core/music/colors';
import { MIDDLE_C, noteName, pitchClass } from '../core/music/pitch';
import { beatsPerBar, type Note, type Song } from '../core/music/song';
import { keyRect, type KeyboardGeometry } from '../core/layout/keyboard';
import { segmentsInRange, type PlayPlan, type Segment } from '../core/transport/plan';

export interface FrameInput {
  /** Position sur la ligne de temps du plan. */
  u: number;
  plan: PlayPlan;
  /** Touches enfoncées par l'enfant. */
  pressed: ReadonlySet<number>;
  /** Afficher le décompte (seulement en lecture). */
  showCountdown: boolean;
}

export interface FrameOutput {
  /** Beat musical courant (null pendant un décompte ou une respiration). */
  beat: number | null;
  /** Décompte affiché (4, 3, 2, 1) ou null. */
  countdown: number | null;
  /** Touches allumées par la musique dans cette image. */
  lit: number[];
}

/** Temps visibles au-dessus du clavier : 4 au plus, moins sur petit écran pour garder des notes lisibles. */
const MAX_VISIBLE_BEATS = 4;
const MIN_VISIBLE_BEATS = 2.5;
/** Hauteur visée pour une noire (px) : assez pour le nom et le doigt. */
const MIN_BEAT_PX = 56;
/** Annonce lumineuse d'une touche avant sa note (en temps). */
const GLOW_BEATS = 0.75;
/** Épaisseur de la tranche des touches (px). */
const KEY_DEPTH = 7;

const TITLE_FONT = '"Fraunces", Georgia, serif';
const TEXT_FONT = '"Atkinson Hyperlegible", system-ui, sans-serif';

interface Placed {
  note: Note;
  /** Début et fin sur la ligne de temps u. */
  u0: number;
  u1: number;
}

/**
 * Dessine les notes qui descendent et le clavier, à chaque image, sans React.
 * Il lit la position ; il ne la calcule pas.
 */
export class Renderer {
  private notes: Note[] = [];
  private bar = 4;
  palette: Palette = 'rainbow';
  geometry: KeyboardGeometry | null = null;
  private nctx: CanvasRenderingContext2D;
  private kctx: CanvasRenderingContext2D;
  private dpr = 1;
  private nW = 0;
  private nH = 0;
  private kW = 0;
  private kH = 0;

  constructor(
    private notesCanvas: HTMLCanvasElement,
    private keysCanvas: HTMLCanvasElement,
  ) {
    this.nctx = notesCanvas.getContext('2d', { alpha: false })!;
    this.kctx = keysCanvas.getContext('2d')!;
  }

  setSong(song: Song, notes: Note[]): void {
    this.notes = [...notes].sort((a, b) => a.start - b.start);
    this.bar = beatsPerBar(song);
  }

  /** À appeler quand la taille change. Renvoie la largeur CSS du clavier. */
  resize(): void {
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    const nr = this.notesCanvas.getBoundingClientRect();
    const kr = this.keysCanvas.getBoundingClientRect();
    this.nW = nr.width;
    this.nH = nr.height;
    this.kW = kr.width;
    this.kH = kr.height;
    for (const [c, w, h] of [
      [this.notesCanvas, nr.width, nr.height],
      [this.keysCanvas, kr.width, kr.height],
    ] as const) {
      c.width = Math.max(1, Math.round(w * this.dpr));
      c.height = Math.max(1, Math.round(h * this.dpr));
    }
  }

  get visibleBeats(): number {
    return Math.min(MAX_VISIBLE_BEATS, Math.max(MIN_VISIBLE_BEATS, this.nH / MIN_BEAT_PX));
  }

  get keyboardSize(): { width: number; height: number } {
    return { width: this.kW, height: this.kH - KEY_DEPTH };
  }

  /** Notes placées sur la ligne de temps dans [ua, ub). */
  private placed(plan: PlayPlan, ua: number, ub: number): { notes: Placed[]; segs: Segment[] } {
    const segs = segmentsInRange(plan, ua, ub);
    const out: Placed[] = [];
    for (const s of segs) {
      if (s.kind !== 'music') continue;
      for (const n of this.notes) {
        if (n.start < s.mStart - 1e-9 || n.start >= s.mEnd - 1e-9) continue;
        const u0 = s.uStart + (n.start - s.mStart);
        const u1 = s.uStart + (Math.min(n.start + n.dur, s.mEnd) - s.mStart);
        if (u1 <= ua || u0 >= ub) continue;
        out.push({ note: n, u0, u1 });
      }
    }
    return { notes: out, segs };
  }

  frame(f: FrameInput): FrameOutput {
    const g = this.geometry;
    const { notes: visible, segs } = this.placed(f.plan, f.u - 8, f.u + this.visibleBeats + 0.5);
    const lit = new Map<number, Placed>();
    const glow = new Map<number, { p: Placed; a: number }>();
    for (const p of visible) {
      if (p.u0 <= f.u && f.u < p.u1) lit.set(p.note.midi, p);
      else if (p.u0 > f.u && p.u0 - f.u <= GLOW_BEATS) {
        const a = 1 - (p.u0 - f.u) / GLOW_BEATS;
        if ((glow.get(p.note.midi)?.a ?? 0) < a) glow.set(p.note.midi, { p, a });
      }
    }

    let beat: number | null = null;
    let countdown: number | null = null;
    const cur = segs.find((s) => s.uStart <= f.u && f.u < s.uEnd);
    if (cur?.kind === 'music') beat = cur.mStart + (f.u - cur.uStart);
    else if (f.showCountdown && cur?.kind === 'gap' && f.u >= 0) countdown = Math.max(1, Math.ceil(cur.uEnd - f.u - 1e-9));
    else if (f.showCountdown && f.u < 0) countdown = Math.round(f.plan.countInBeats) || null;

    this.drawNotes(f, visible, segs, countdown);
    if (g) this.drawKeys(g, f.pressed, lit, glow);
    return { beat, countdown, lit: [...lit.keys()] };
  }

  private drawNotes(f: FrameInput, visible: Placed[], segs: Segment[], countdown: number | null): void {
    const c = this.nctx;
    const W = this.nW;
    const H = this.nH;
    const g = this.geometry;
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    c.fillStyle = NIGHT;
    c.fillRect(0, 0, W, H);
    if (!g) return;
    const ppb = H / this.visibleBeats;
    const yOf = (u: number) => H - (u - f.u) * ppb;

    // Couloirs : un trait discret entre les touches blanches, plus marqué entre Si et Do.
    for (const k of g.keys) {
      if (k.black) continue;
      const strong = pitchClass(k.midi) === 0;
      c.fillStyle = strong ? 'rgba(255,255,255,0.07)' : 'rgba(255,255,255,0.025)';
      c.fillRect(Math.round(k.x), 0, 1, H);
    }
    // Couloir du Do central, très légèrement éclairé.
    const mc = keyRect(g, MIDDLE_C);
    if (mc) {
      c.fillStyle = 'rgba(255,216,74,0.035)';
      c.fillRect(mc.x, 0, mc.w, H);
    }

    // Barres de mesure.
    for (const s of segs) {
      if (s.kind !== 'music') continue;
      const first = Math.ceil(s.mStart / this.bar) * this.bar;
      for (let m = first; m < s.mEnd; m += this.bar) {
        const y = yOf(s.uStart + (m - s.mStart));
        if (y < 0 || y > H) continue;
        c.fillStyle = 'rgba(255,255,255,0.12)';
        c.fillRect(0, Math.round(y), W, 1);
      }
    }

    // Décompte, derrière les notes pour ne jamais les cacher.
    if (countdown !== null) {
      c.save();
      c.font = `600 ${Math.round(Math.min(170, H * 0.5))}px ${TITLE_FONT}`;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillStyle = 'rgba(246,239,224,0.5)';
      c.fillText(String(countdown), W / 2, H * 0.45);
      c.restore();
    }

    // Notes.
    for (const p of visible) {
      const r = keyRect(g, p.note.midi);
      if (!r) continue;
      const pad = r.black ? 2 : Math.max(3, r.w * 0.08);
      const x = r.x + pad;
      const w = r.w - pad * 2;
      const yTop = yOf(p.u1) + 2; // petit écart entre deux notes identiques
      const yBot = Math.min(yOf(p.u0), H + 40);
      if (yBot < 0 || yTop > H) continue;
      this.drawNote(c, p.note, x, yTop, w, yBot - yTop, p.u0 <= f.u);
    }

    // Ligne d'arrivée.
    c.fillStyle = 'rgba(246,239,224,0.22)';
    c.fillRect(0, H - 2, W, 2);

  }

  private drawNote(c: CanvasRenderingContext2D, n: Note, x: number, y: number, w: number, h: number, sounding: boolean): void {
    const color = noteColor(n.midi, n.hand, this.palette);
    const rad = Math.min(10, w / 3, h / 2);
    // Ombre de papier : la même forme, décalée et sombre.
    c.fillStyle = 'rgba(0,0,0,0.35)';
    roundRect(c, x + 2, y + 4, w, h, rad);
    c.fill();
    c.fillStyle = color;
    roundRect(c, x, y, w, h, rad);
    c.fill();
    if (sounding) {
      c.fillStyle = 'rgba(255,255,255,0.18)';
      roundRect(c, x, y, w, h, rad);
      c.fill();
    }
    // Contour : main droite plein, main gauche en pointillés.
    c.save();
    c.lineWidth = 2.5;
    c.strokeStyle = 'rgba(255,255,255,0.85)';
    if (n.hand === 'L') c.setLineDash([7, 5]);
    roundRect(c, x + 1.25, y + 1.25, w - 2.5, h - 2.5, Math.max(0, rad - 1));
    c.stroke();
    c.restore();

    // Nom de la note et doigt, collés en bas pour être lus à l'arrivée.
    const visTop = Math.max(y, 0);
    const visBot = Math.min(y + h, this.nH);
    const avail = visBot - visTop;
    if (avail < 26) return;
    const cx = x + w / 2;
    const nameSize = Math.round(Math.min(26, w * 0.36));
    const r = Math.round(Math.min(13, w * 0.17));
    c.textAlign = 'center';
    const stacked = avail >= nameSize + r * 2 + 20;
    const nameY = visBot - 9;
    c.fillStyle = INK;
    c.font = `700 ${nameSize}px ${TEXT_FONT}`;
    c.textBaseline = 'alphabetic';
    let fx: number;
    let fy: number;
    if (stacked) {
      c.fillText(noteName(n.midi), cx, nameY);
      fx = cx;
      fy = nameY - nameSize - r + 1;
    } else {
      // Note courte : nom et doigt côte à côte.
      const nameW = c.measureText(noteName(n.midi)).width;
      const total = nameW + 4 + r * 2;
      c.textAlign = 'left';
      c.fillText(noteName(n.midi), cx - total / 2 + r * 2 + 4, nameY);
      fx = cx - total / 2 + r;
      fy = nameY - nameSize * 0.36;
    }
    c.fillStyle = 'rgba(255,255,255,0.95)';
    c.beginPath();
    c.arc(fx, fy, r, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = INK;
    c.font = `700 ${Math.round(r * 1.4)}px ${TEXT_FONT}`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(String(n.finger), fx, fy + 1);
  }

  private drawKeys(
    g: KeyboardGeometry,
    pressed: ReadonlySet<number>,
    lit: Map<number, Placed>,
    glow: Map<number, { p: Placed; a: number }>,
  ): void {
    const c = this.kctx;
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    c.clearRect(0, 0, this.kW, this.kH);
    // Fond sous les touches (fente du clavier).
    c.fillStyle = '#05070d';
    c.fillRect(0, 0, this.kW, this.kH);

    for (const k of g.keys) {
      if (k.black) continue;
      const down = pressed.has(k.midi) || lit.has(k.midi);
      const dy = down ? 3 : 0;
      const x = k.x + 1;
      const w = k.w - 2;
      const h = k.h;
      // Tranche (épaisseur) de la touche.
      c.fillStyle = '#b9b09d';
      roundRect(c, x, dy + 2, w, h + KEY_DEPTH - dy - 2, 7, true);
      c.fill();
      // Face.
      const grad = c.createLinearGradient(0, dy, 0, dy + h);
      grad.addColorStop(0, pressed.has(k.midi) ? '#ebe5d8' : '#fbf8f1');
      grad.addColorStop(1, pressed.has(k.midi) ? '#ddd5c4' : '#ede7da');
      c.fillStyle = grad;
      roundRect(c, x, dy, w, h, 7, true);
      c.fill();

      const l = lit.get(k.midi);
      const gl = glow.get(k.midi);
      if (l) {
        c.fillStyle = noteColor(k.midi, l.note.hand, this.palette);
        roundRect(c, x + 3, dy + h * 0.18, w - 6, h * 0.82 - 4, 6, true);
        c.fill();
      } else if (gl) {
        const col = noteColor(k.midi, gl.p.note.hand, this.palette);
        const gg = c.createLinearGradient(0, dy, 0, dy + h * 0.7);
        gg.addColorStop(0, withAlpha(col, 0.75 * gl.a));
        gg.addColorStop(1, withAlpha(col, 0));
        c.fillStyle = gg;
        c.fillRect(x, dy, w, h * 0.7);
      }
      // Ombre portée par le cadre en haut.
      const sh = c.createLinearGradient(0, 0, 0, 14);
      sh.addColorStop(0, 'rgba(0,0,0,0.28)');
      sh.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = sh;
      c.fillRect(x, dy, w, 14);

      // Nom de la note en bas de la touche.
      const fs = Math.round(Math.min(22, k.w * 0.3));
      c.font = `700 ${fs}px ${TEXT_FONT}`;
      c.textAlign = 'center';
      c.textBaseline = 'alphabetic';
      c.fillStyle = l ? INK : '#8b836f';
      c.fillText(noteName(k.midi), x + w / 2, dy + h - 14);
      if (k.midi === MIDDLE_C) {
        // Repère du Do central.
        c.fillStyle = l ? INK : '#e0574a';
        c.beginPath();
        c.arc(x + w / 2, dy + h - 14 - fs - 8, 5, 0, Math.PI * 2);
        c.fill();
      }
    }

    for (const k of g.keys) {
      if (!k.black) continue;
      const down = pressed.has(k.midi) || lit.has(k.midi);
      const dy = down ? 2 : 0;
      const l = lit.get(k.midi);
      const gl = glow.get(k.midi);
      // Ombre sur les blanches.
      c.fillStyle = 'rgba(0,0,0,0.35)';
      roundRect(c, k.x + 3, 0, k.w, k.h + 6, 5, true);
      c.fill();
      c.fillStyle = '#07080b';
      roundRect(c, k.x, 0, k.w, k.h + 4 - dy, 5, true);
      c.fill();
      const grad = c.createLinearGradient(0, 0, 0, k.h);
      grad.addColorStop(0, '#2c2f39');
      grad.addColorStop(1, '#15161c');
      c.fillStyle = l ? noteColor(k.midi, l.note.hand, this.palette) : grad;
      roundRect(c, k.x + 2, dy, k.w - 4, k.h - 6, 4, true);
      c.fill();
      if (!l && gl) {
        c.fillStyle = withAlpha(noteColor(k.midi, gl.p.note.hand, this.palette), 0.7 * gl.a);
        roundRect(c, k.x + 2, dy, k.w - 4, k.h - 6, 4, true);
        c.fill();
      }
      // Reflet.
      c.fillStyle = 'rgba(255,255,255,0.10)';
      c.fillRect(k.x + 5, dy + 4, k.w - 10, 3);
    }
  }
}

function roundRect(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number, bottomOnly = false): void {
  c.beginPath();
  if (bottomOnly) c.roundRect(x, y, w, h, [0, 0, r, r]);
  else c.roundRect(x, y, w, h, r);
}

function withAlpha(hex: string, a: number): string {
  const v = hex.replace('#', '');
  const r = parseInt(v.slice(0, 2), 16);
  const g = parseInt(v.slice(2, 4), 16);
  const b = parseInt(v.slice(4, 6), 16);
  return `rgba(${r},${g},${b},${Math.max(0, Math.min(1, a)).toFixed(3)})`;
}
