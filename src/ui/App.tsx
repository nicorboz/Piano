import { useEffect, useState } from 'react';
import { sharedEngine, unlockAudio } from '../app/audio';
import { Player } from '../app/player';
import { fetchIndex, fetchSong, loadVerdicts, visibleToChild, type IndexEntry } from '../songs/library';
import { RotateIcon, SpeakerIcon } from './icons';
import { Library } from './Library';
import { Parents } from './Parents';
import { PlayScreen } from './PlayScreen';
import { useUi } from './store';

type Screen = { name: 'library' } | { name: 'parents' } | { name: 'play'; player: Player; back: 'library' | 'parents' };

export function App() {
  const [screen, setScreen] = useState<Screen>({ name: 'library' });
  const [index, setIndex] = useState<IndexEntry[] | null>(null);
  const [indexError, setIndexError] = useState(false);
  const [verdictsVersion, setVerdictsVersion] = useState(0);
  const [opening, setOpening] = useState(false);
  const phase = useUi((s) => s.phase);
  const progress = useUi((s) => s.loadProgress);
  const error = useUi((s) => s.errorMessage);
  const suspended = useUi((s) => s.audioSuspended);

  useEffect(() => {
    fetchIndex().then(setIndex, () => setIndexError(true));
  }, []);

  const open = async (id: string, back: 'library' | 'parents') => {
    const engine = sharedEngine();
    if (!engine || opening) return;
    setOpening(true);
    try {
      const song = await fetchSong(id);
      setScreen({ name: 'play', player: new Player(song, engine), back });
    } catch {
      setIndexError(true);
    } finally {
      setOpening(false);
    }
  };

  const start = async () => {
    await unlockAudio().catch(() => undefined);
    // Lien direct vers un morceau (?song=…) : on l'ouvre tout de suite.
    const direct = new URLSearchParams(location.search).get('song');
    if (direct) await open(direct, 'library');
  };

  const leave = () => {
    if (screen.name !== 'play') return;
    screen.player.dispose();
    setScreen(screen.back === 'parents' ? { name: 'parents' } : { name: 'library' });
  };

  const verdicts = loadVerdicts();
  void verdictsVersion;
  const childSongs = (index ?? []).filter((e) => visibleToChild(e, verdicts));

  return (
    <>
      {screen.name === 'library' && (
        <Library songs={childSongs} onPick={(id) => void open(id, 'library')} onParents={() => setScreen({ name: 'parents' })} />
      )}
      {screen.name === 'parents' && (
        <Parents
          songs={index ?? []}
          onListen={(id) => void open(id, 'parents')}
          onClose={() => {
            setVerdictsVersion((v) => v + 1);
            setScreen({ name: 'library' });
          }}
        />
      )}
      {screen.name === 'play' && <PlayScreen key={screen.player.song.id} player={screen.player} onBack={leave} />}

      {phase !== 'ready' && (
        <div className="absolute inset-0 z-30 flex flex-col items-center justify-center gap-8 bg-night/95 px-8 text-center">
          <h1 className="font-title text-[56px] font-bold leading-tight text-paper">Piano</h1>
          {phase === 'intro' && (
            <>
              <button
                type="button"
                data-testid="start"
                className="paper-btn flex min-h-[96px] items-center gap-4 rounded-3xl bg-gold px-10 text-ink"
                onClick={() => void start()}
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

      {phase === 'ready' && indexError && (
        <div className="absolute inset-x-0 bottom-0 z-30 bg-coral p-5 text-center text-[22px] font-bold text-ink">
          Les morceaux ne se chargent pas. Vérifie la connexion puis recharge la page.
        </div>
      )}

      {phase === 'ready' && suspended && (
        <button
          type="button"
          data-testid="wake-audio"
          className="absolute inset-0 z-30 flex flex-col items-center justify-center gap-6 bg-night/92 text-paper"
          onClick={() => void (screen.name === 'play' ? screen.player.wakeAudio() : useUi.setState({ audioSuspended: false }))}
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
