import type { Note } from '../music/song';
import { segmentsInRange } from '../transport/plan';
import type { Transport, TransportEvent } from '../transport/transport';

/** Ce que le planificateur demande au moteur audio. Toutes les heures sont en secondes d'horloge audio. */
export interface ScheduleSink {
  noteOn(id: string, midi: number, when: number, velocity: number): void;
  /** Fixe (ou remplace) l'instant de relâchement d'une note. */
  noteOff(id: string, when: number): void;
  /** Annule une note pas encore commencée. */
  cancel(id: string): void;
  click(id: string, when: number, accent: boolean): void;
}

export interface SchedulerOptions {
  /** Fenêtre d'anticipation (s). */
  lookahead?: number;
  beatsPerBar: number;
  /** Notes à jouer (déjà filtrées par main si besoin). */
  notes: Note[];
  velocity?: number;
}

interface Occurrence {
  id: string;
  uStart: number;
  uEnd: number;
  /** Heure de début planifiée (s). */
  when: number;
  kind: 'note' | 'click';
}

/**
 * Planificateur à anticipation.
 * Il est réveillé régulièrement (le réveil peut être imprécis : il ne décide d'aucun instant).
 * À chaque réveil, il convertit en secondes, via le Transport, les événements de la fenêtre
 * [déjà planifié, maintenant + anticipation) et les transmet au moteur audio.
 * Chaque occurrence a un identifiant unique (passage + index) : jamais deux fois la même note.
 */
export class Scheduler {
  private readonly transport: Transport;
  private readonly sink: ScheduleSink;
  private readonly lookahead: number;
  private readonly beatsPerBar: number;
  private notes: Note[];
  private velocity: number;
  metronome = false;
  /** Position u jusqu'à laquelle tout a été planifié (exclue). */
  private scheduledTo = 0;
  private live = new Map<string, Occurrence>();
  private unsubscribe: () => void;

  constructor(transport: Transport, sink: ScheduleSink, opts: SchedulerOptions) {
    this.transport = transport;
    this.sink = sink;
    this.lookahead = opts.lookahead ?? 0.12;
    this.beatsPerBar = opts.beatsPerBar;
    this.notes = [...opts.notes].sort((a, b) => a.start - b.start);
    this.velocity = opts.velocity ?? 0.8;
    this.unsubscribe = transport.on((e) => this.onTransport(e));
  }

  dispose(): void {
    this.unsubscribe();
    this.releaseAll(this.transport.clock());
  }

  setNotes(notes: Note[]): void {
    this.notes = [...notes].sort((a, b) => a.start - b.start);
  }

  private onTransport(e: TransportEvent): void {
    const now = this.transport.clock();
    switch (e.type) {
      case 'start':
        // Nouveau plan ou reprise : on repart de la position courante.
        this.releaseAll(now);
        // Au lancement : 0. En reprise : la position de pause.
        this.scheduledTo = this.transport.anchorU;
        this.tick();
        break;
      case 'pause':
      case 'stop':
        this.releaseAll(now);
        break;
      case 'speed':
        this.reschedule(now);
        break;
    }
  }

  /** Après un changement de vitesse : annule le futur, recale les fins de notes qui sonnent, replanifie. */
  private reschedule(now: number): void {
    if (!this.transport.playing) return;
    const uNow = Math.max(0, this.transport.uAt(now));
    for (const occ of [...this.live.values()]) {
      if (occ.uStart >= uNow) {
        this.sink.cancel(occ.id);
        this.live.delete(occ.id);
      } else if (occ.kind === 'note') {
        this.sink.noteOff(occ.id, this.transport.timeAtU(occ.uEnd));
      }
    }
    this.scheduledTo = uNow;
    this.tick();
  }

  /** Relâche ce qui sonne, annule ce qui n'a pas commencé. */
  private releaseAll(now: number): void {
    for (const occ of this.live.values()) {
      if (occ.when <= now) {
        if (occ.kind === 'note') this.sink.noteOff(occ.id, now);
      } else {
        this.sink.cancel(occ.id);
      }
    }
    this.live.clear();
  }

  /** Réveil : planifie ce qui tombe dans la fenêtre d'anticipation. */
  tick(): void {
    const tr = this.transport;
    const plan = tr.plan;
    if (!tr.playing || !plan) return;
    const now = tr.clock();
    const horizon = tr.uAt(now + this.lookahead);
    const from = this.scheduledTo;
    if (horizon <= from) return;

    for (const seg of segmentsInRange(plan, from, horizon)) {
      const lo = Math.max(from, seg.uStart);
      const hi = Math.min(horizon, seg.uEnd);
      if (seg.kind === 'music') {
        // Notes dont le début tombe dans [lo, hi).
        const mLo = seg.mStart + (lo - seg.uStart);
        const mHi = seg.mStart + (hi - seg.uStart);
        for (let i = 0; i < this.notes.length; i++) {
          const n = this.notes[i]!;
          if (n.start < mLo - 1e-9 || n.start >= mHi - 1e-9) continue;
          if (n.start < seg.mStart - 1e-9 || n.start >= seg.mEnd - 1e-9) continue;
          const uStart = seg.uStart + (n.start - seg.mStart);
          // Une note tenue au-delà de la fin de boucle est coupée à la fin du segment.
          const uEnd = seg.uStart + (Math.min(n.start + n.dur, seg.mEnd) - seg.mStart);
          const id = `n${seg.pass}:${i}`;
          if (this.live.has(id)) continue;
          const when = tr.timeAtU(uStart);
          this.live.set(id, { id, uStart, uEnd, when, kind: 'note' });
          this.sink.noteOn(id, n.midi, when, this.velocity);
          this.sink.noteOff(id, tr.timeAtU(uEnd));
        }
        if (this.metronome) this.clicks(seg.uStart, seg.mStart, lo, hi, seg.pass, true);
      } else {
        // Décompte et respiration : clic sur chaque temps, toujours.
        this.clicks(seg.uStart, 0, lo, hi, seg.pass, false, seg.role);
      }
    }
    this.scheduledTo = horizon;
    this.gc(now);
  }

  private clicks(segU: number, segM: number, lo: number, hi: number, pass: number, musical: boolean, role = 'music'): void {
    const tr = this.transport;
    // Temps entiers de la grille : musicale (beats de la partition) ou relative au trou.
    const offset = musical ? segM - segU : -segU;
    const first = Math.ceil(lo + offset - 1e-9);
    for (let b = first; b - offset < hi - 1e-9; b++) {
      const u = b - offset;
      const id = `c${role}${pass}:${b}`;
      if (this.live.has(id)) continue;
      const accent = ((b % this.beatsPerBar) + this.beatsPerBar) % this.beatsPerBar === 0;
      const when = tr.timeAtU(u);
      this.live.set(id, { id, uStart: u, uEnd: u, when, kind: 'click' });
      this.sink.click(id, when, accent);
    }
  }

  /** Oublie les occurrences terminées. */
  private gc(now: number): void {
    const uNow = this.transport.uAt(now);
    for (const [id, occ] of this.live) {
      if (occ.uEnd < uNow - 0.5) this.live.delete(id);
    }
  }
}
