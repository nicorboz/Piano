import { create } from 'zustand';
import type { Palette } from '../core/music/colors';

/** État de l'interface (jamais mis à jour à chaque image). */
export interface UiState {
  phase: 'intro' | 'loading' | 'ready' | 'error';
  loadProgress: number;
  errorMessage: string | null;
  playing: boolean;
  speed: number;
  /** Phrases en boucle [from, to] ou null = tout le morceau. */
  loop: { from: number; to: number } | null;
  /** Phrase sous la position courante. */
  currentPhrase: number;
  palette: Palette;
  metronome: boolean;
  /** Le son a été coupé par le système (appel, veille) : il faut un toucher pour le rétablir. */
  audioSuspended: boolean;
  drawerOpen: boolean;
}

export const useUi = create<UiState>(() => ({
  phase: 'intro',
  loadProgress: 0,
  errorMessage: null,
  playing: false,
  speed: 1,
  loop: { from: 0, to: 0 },
  currentPhrase: 0,
  palette: 'rainbow',
  metronome: false,
  audioSuspended: false,
  drawerOpen: false,
}));

export const setUi = useUi.setState;
