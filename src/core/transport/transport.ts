import { planEndU, segmentAt, validatePlan, type PlayPlan } from './plan';

/** Horloge en secondes. En production : AudioContext.currentTime. En test : horloge virtuelle. */
export type Clock = () => number;

export type TransportEvent =
  | { type: 'start' }
  | { type: 'pause' }
  | { type: 'speed'; previous: number }
  | { type: 'stop' };

export interface TransportOptions {
  bpm: number;
  speed?: number;
  /** Avance laissée entre l'ordre de lecture et le premier son, pour planifier en avance (s). */
  startDelay?: number;
}

export const MIN_SPEED = 0.25;
export const MAX_SPEED = 1.2;

/** Arrondit au pas de 5 % et borne entre 25 % et 120 %. */
export function clampSpeed(s: number): number {
  const stepped = Math.round(s * 20) / 20;
  return Math.min(MAX_SPEED, Math.max(MIN_SPEED, stepped));
}

/**
 * Transport : unique source de vérité de la position.
 * Position u = temps écoulés sur la ligne de temps du plan, reliée à l'horloge par un ancrage :
 *   u(t) = u0 + (t − t0) × bpm × vitesse / 60   (en lecture)
 *   u(t) = u0                                     (en pause)
 * Un changement de vitesse ré-ancre sur la position courante : ni saut, ni coupure.
 */
export class Transport {
  readonly clock: Clock;
  readonly bpm: number;
  private _speed: number;
  private _plan: PlayPlan | null = null;
  private _playing = false;
  private t0 = 0;
  private u0 = 0;
  private readonly startDelay: number;
  private listeners = new Set<(e: TransportEvent) => void>();

  constructor(clock: Clock, opts: TransportOptions) {
    this.clock = clock;
    this.bpm = opts.bpm;
    this._speed = clampSpeed(opts.speed ?? 1);
    this.startDelay = opts.startDelay ?? 0.1;
  }

  get speed(): number {
    return this._speed;
  }
  get plan(): PlayPlan | null {
    return this._plan;
  }
  get playing(): boolean {
    return this._playing;
  }

  /** Position d'ancrage : là où la lecture (re)commence (0 au lancement, position de pause en reprise). */
  get anchorU(): number {
    return this.u0;
  }

  /** Temps (beats) par seconde à la vitesse courante. */
  get beatsPerSecond(): number {
    return (this.bpm * this._speed) / 60;
  }

  on(fn: (e: TransportEvent) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
  private emit(e: TransportEvent) {
    for (const fn of this.listeners) fn(e);
  }

  /** Position u à l'instant t de l'horloge. */
  uAt(t: number): number {
    if (!this._playing) return this.u0;
    return this.u0 + (t - this.t0) * this.beatsPerSecond;
  }

  /** Instant d'horloge où la position u sera atteinte, à vitesse constante. Valide seulement en lecture. */
  timeAtU(u: number): number {
    return this.t0 + (u - this.u0) / this.beatsPerSecond;
  }

  now(): number {
    return this.uAt(this.clock());
  }

  /** Lance un plan depuis son début (décompte compris). */
  start(plan: PlayPlan): void {
    validatePlan(plan);
    if (this._playing) this.emit({ type: 'stop' });
    this._plan = plan;
    this.u0 = 0;
    this.t0 = this.clock() + this.startDelay;
    this._playing = true;
    this.emit({ type: 'start' });
  }

  pause(): void {
    if (!this._playing) return;
    this.u0 = this.uAt(this.clock());
    this._playing = false;
    this.emit({ type: 'pause' });
  }

  /** Reprend exactement là où la pause a eu lieu. */
  resume(): void {
    if (this._playing || !this._plan) return;
    this.t0 = this.clock() + this.startDelay;
    this._playing = true;
    this.emit({ type: 'start' });
  }

  /** Arrête et oublie le plan. */
  stop(): void {
    const was = this._playing || this._plan !== null;
    this._playing = false;
    this._plan = null;
    this.u0 = 0;
    if (was) this.emit({ type: 'stop' });
  }

  setSpeed(speed: number): void {
    const s = clampSpeed(speed);
    if (s === this._speed) return;
    const previous = this._speed;
    if (this._playing) {
      const t = this.clock();
      // Ré-ancrage. Si on est encore dans l'avance de démarrage (t < t0), on garde t0 tel quel.
      if (t >= this.t0) {
        this.u0 = this.uAt(t);
        this.t0 = t;
      }
    }
    this._speed = s;
    this.emit({ type: 'speed', previous });
  }

  /** Vrai quand un plan sans boucle a été joué jusqu'au bout. */
  isFinished(t = this.clock()): boolean {
    if (!this._plan) return false;
    return this.uAt(t) >= planEndU(this._plan);
  }

  segmentAt(u: number) {
    return this._plan ? segmentAt(this._plan, u) : null;
  }
}
