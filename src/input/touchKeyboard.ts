import { hitTest, type KeyboardGeometry } from '../core/layout/keyboard';
import type { NoteInputListener, NoteInputSource } from './noteInput';

/** Au-delà de cette taille de contact (px CSS), on considère que c'est la paume. */
const PALM_SIZE = 64;
export const TOUCH_VELOCITY = 0.75;

/**
 * Piano à l'écran : multi-touch réel (un pointeur par doigt), glissé d'une touche à l'autre,
 * rejet des contacts trop larges (paume), vélocité fixe.
 */
export class TouchKeyboardSource implements NoteInputSource {
  constructor(
    private el: HTMLElement,
    private geometry: () => KeyboardGeometry | null,
    private now: () => number,
  ) {}

  attach(emit: NoteInputListener): () => void {
    const active = new Map<number, number>(); // pointerId → midi
    const ignored = new Set<number>();

    const keyAt = (e: PointerEvent): number | null => {
      const g = this.geometry();
      if (!g) return null;
      const r = this.el.getBoundingClientRect();
      return hitTest(g, e.clientX - r.left, e.clientY - r.top);
    };
    const down = (midi: number) => emit({ type: 'down', midi, time: this.now(), velocity: TOUCH_VELOCITY, source: 'touch' });
    const up = (midi: number) => emit({ type: 'up', midi, time: this.now(), velocity: 0, source: 'touch' });

    const isPalm = (e: PointerEvent) => e.pointerType === 'touch' && (e.width > PALM_SIZE || e.height > PALM_SIZE);

    const onDown = (e: PointerEvent) => {
      e.preventDefault();
      if (isPalm(e)) {
        ignored.add(e.pointerId);
        return;
      }
      const midi = keyAt(e);
      if (midi === null) return;
      try {
        this.el.setPointerCapture(e.pointerId);
      } catch {
        /* pointeur déjà relâché */
      }
      active.set(e.pointerId, midi);
      down(midi);
    };
    const onMove = (e: PointerEvent) => {
      if (ignored.has(e.pointerId)) return;
      const prev = active.get(e.pointerId);
      if (prev === undefined) return;
      if (isPalm(e)) {
        // Le contact s'est élargi : c'est une paume posée, on relâche.
        active.delete(e.pointerId);
        ignored.add(e.pointerId);
        up(prev);
        return;
      }
      const midi = keyAt(e);
      if (midi === prev) return;
      up(prev);
      if (midi === null) {
        active.delete(e.pointerId);
      } else {
        active.set(e.pointerId, midi);
        down(midi);
      }
    };
    const onEnd = (e: PointerEvent) => {
      ignored.delete(e.pointerId);
      const prev = active.get(e.pointerId);
      if (prev === undefined) return;
      active.delete(e.pointerId);
      up(prev);
    };
    const block = (e: Event) => e.preventDefault();

    const el = this.el;
    el.addEventListener('pointerdown', onDown);
    el.addEventListener('pointermove', onMove);
    el.addEventListener('pointerup', onEnd);
    el.addEventListener('pointercancel', onEnd);
    el.addEventListener('lostpointercapture', onEnd);
    el.addEventListener('contextmenu', block);
    // iOS : empêcher le défilement / zoom déclenchés par les événements touch hérités.
    el.addEventListener('touchstart', block, { passive: false });
    el.addEventListener('touchmove', block, { passive: false });
    return () => {
      el.removeEventListener('pointerdown', onDown);
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerup', onEnd);
      el.removeEventListener('pointercancel', onEnd);
      el.removeEventListener('lostpointercapture', onEnd);
      el.removeEventListener('contextmenu', block);
      el.removeEventListener('touchstart', block);
      el.removeEventListener('touchmove', block);
      for (const midi of active.values()) up(midi);
      active.clear();
    };
  }
}
