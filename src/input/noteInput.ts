/**
 * Interface commune de toutes les entrées de notes (piano à l'écran, clavier d'ordinateur,
 * enfant simulée en test ; plus tard MIDI ou micro).
 */
export interface NoteInputEvent {
  type: 'down' | 'up';
  midi: number;
  /** Horodatage sur l'horloge audio (s). */
  time: number;
  /** 0–1. Fixe pour le piano tactile. */
  velocity: number;
  source: 'touch' | 'keyboard' | 'simulated';
}

export type NoteInputListener = (e: NoteInputEvent) => void;

export interface NoteInputSource {
  /** Branche la source ; renvoie la fonction de débranchement. */
  attach(emit: NoteInputListener): () => void;
}

/** Bus qui réunit les sources et diffuse leurs événements. */
export class NoteInputBus {
  private listeners = new Set<NoteInputListener>();
  emit = (e: NoteInputEvent): void => {
    for (const l of this.listeners) l(e);
  };
  subscribe(l: NoteInputListener): () => void {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  }
}
