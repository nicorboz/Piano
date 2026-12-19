import { AudioEngine } from '../audio/engine';
import { setUi } from '../ui/store';

const SAMPLES_URL = `${import.meta.env.BASE_URL}samples/piano/`;

let engine: AudioEngine | null = null;
let loading: Promise<AudioEngine> | null = null;

/** Le moteur audio, une fois chargé (partagé par tous les morceaux). */
export function sharedEngine(): AudioEngine | null {
  return engine;
}

/**
 * Crée le contexte audio dans le geste de l'enfant (obligatoire sur iOS), puis charge les sons du piano.
 * Un seul chargement pour toute la séance.
 */
export function unlockAudio(): Promise<AudioEngine> {
  if (engine) return Promise.resolve(engine);
  if (loading) return loading;
  setUi({ phase: 'loading', loadProgress: 0 });
  const e = new AudioEngine();
  const ctx = e.ctx as AudioContext;
  // iOS : reprendre le contexte dans le geste, et jouer un son muet pour déverrouiller la sortie.
  void ctx.resume();
  const b = ctx.createBuffer(1, 1, ctx.sampleRate);
  const s = ctx.createBufferSource();
  s.buffer = b;
  s.connect(ctx.destination);
  s.start();
  loading = e
    .load(SAMPLES_URL, (d, t) => setUi({ loadProgress: d / t }))
    .then(() => {
      engine = e;
      setUi({ phase: 'ready' });
      return e;
    })
    .catch((err: unknown) => {
      loading = null;
      setUi({ phase: 'error', errorMessage: 'Le son du piano ne se charge pas. Vérifie la connexion puis recharge la page.' });
      throw err;
    });
  return loading;
}
