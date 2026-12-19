import { useState } from 'react';
import { Player } from '../app/player';
import { auClairDeLaLune } from '../songs/auClairDeLaLune';
import { RotateIcon, SpeakerIcon } from './icons';
import { PlayScreen } from './PlayScreen';
import { useUi } from './store';

export function App() {
  const [player] = useState(() => new Player(auClairDeLaLune));
  const phase = useUi((s) => s.phase);
  const progress = useUi((s) => s.loadProgress);
  const error = useUi((s) => s.errorMessage);
  const suspended = useUi((s) => s.audioSuspended);

  return (
    <>
      <PlayScreen player={player} />

      {phase !== 'ready' && (
        <div className="absolute inset-0 z-30 flex flex-col items-center justify-center gap-8 bg-night/92 px-8 text-center">
          <h1 className="font-title text-[56px] font-bold leading-tight text-paper">{player.song.title}</h1>
          {phase === 'intro' && (
            <>
              <button
                type="button"
                data-testid="start"
                className="paper-btn flex min-h-[96px] items-center gap-4 rounded-3xl bg-gold px-10 text-ink"
                onClick={() => void player.unlockAndLoad().catch(() => undefined)}
              >
                <SpeakerIcon size={56} wave="#0e1730" body="#0e1730" />
                <span className="font-title text-[34px] font-bold">Touche pour commencer</span>
              </button>
              <p className="text-[22px] text-paper/80">Monte le son de la tablette.</p>
            </>
          )}
          {phase === 'loading' && (
            <div className="flex w-[420px] max-w-full flex-col items-center gap-4" aria-live="polite">
              <p className="text-[24px]">Le piano s’installe…</p>
              <div className="h-5 w-full overflow-hidden rounded-full bg-night-2">
                <div className="h-full rounded-full bg-gold transition-[width]" style={{ width: `${Math.round(progress * 100)}%` }} />
              </div>
            </div>
          )}
          {phase === 'error' && <p className="max-w-[640px] text-[24px] text-paper">{error}</p>}
        </div>
      )}

      {phase === 'ready' && suspended && (
        <button
          type="button"
          data-testid="wake-audio"
          className="absolute inset-0 z-30 flex flex-col items-center justify-center gap-6 bg-night/92 text-paper"
          onClick={() => void player.wakeAudio()}
        >
          <SpeakerIcon size={96} />
          <span className="font-title text-[40px] font-bold">Touche ici pour remettre le son</span>
        </button>
      )}

      {/* Téléphone ou tablette en portrait : on invite à tourner l'écran. */}
      <div className="portrait-only absolute inset-0 z-40 hidden flex-col items-center justify-center gap-6 bg-night px-8 text-center text-paper">
        <RotateIcon size={140} />
        <p className="font-title text-[34px] font-bold">Tourne ta tablette</p>
        <p className="text-[22px] text-paper/80">Le piano se joue en largeur.</p>
      </div>
    </>
  );
}
