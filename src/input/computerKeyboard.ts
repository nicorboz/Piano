import type { NoteInputListener, NoteInputSource } from './noteInput';

/**
 * Clavier d'ordinateur (développement et tests). Utilise la position physique des touches
 * (event.code) : marche pareil en AZERTY et en QWERTY.
 * Rangée du milieu = touches blanches à partir de `baseC`, rangée du dessus = touches noires.
 */
const CODE_TO_OFFSET: Record<string, number> = {
  KeyA: 0, KeyW: 1, KeyS: 2, KeyE: 3, KeyD: 4, KeyF: 5, KeyT: 6, KeyG: 7, KeyY: 8, KeyH: 9, KeyU: 10, KeyJ: 11,
  KeyK: 12, KeyO: 13, KeyL: 14, KeyP: 15, Semicolon: 16, Quote: 17, BracketRight: 18, Backslash: 19,
};

export class ComputerKeyboardSource implements NoteInputSource {
  constructor(
    private baseC: () => number,
    private now: () => number,
  ) {}

  attach(emit: NoteInputListener): () => void {
    const held = new Map<string, number>();
    const onDown = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      const off = CODE_TO_OFFSET[e.code];
      if (off === undefined) return;
      if ((e.target as HTMLElement | null)?.closest?.('input, textarea')) return;
      e.preventDefault();
      const midi = this.baseC() + off;
      held.set(e.code, midi);
      emit({ type: 'down', midi, time: this.now(), velocity: 0.75, source: 'keyboard' });
    };
    const onUp = (e: KeyboardEvent) => {
      const midi = held.get(e.code);
      if (midi === undefined) return;
      held.delete(e.code);
      emit({ type: 'up', midi, time: this.now(), velocity: 0, source: 'keyboard' });
    };
    const onBlur = () => {
      for (const [code, midi] of held) {
        held.delete(code);
        emit({ type: 'up', midi, time: this.now(), velocity: 0, source: 'keyboard' });
      }
    };
    window.addEventListener('keydown', onDown);
    window.addEventListener('keyup', onUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onDown);
      window.removeEventListener('keyup', onUp);
      window.removeEventListener('blur', onBlur);
      onBlur();
    };
  }
}
