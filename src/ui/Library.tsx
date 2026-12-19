import { useRef, useState } from 'react';
import type { IndexEntry } from '../songs/library';
import { WORLDS } from '../songs/catalog';
import { NoteIcon } from './icons';

export const WORLD_COLORS: Record<number, string> = {
  1: '#7fdb5a',
  2: '#76a4ff',
  3: '#ff6f61',
  4: '#ffd84a',
  5: '#c99bff',
};

/** Répertoire de l'enfant : les morceaux validés, rangés par monde (en attendant la carte de l'étape 3). */
export function Library({
  songs,
  onPick,
  onParents,
}: {
  songs: IndexEntry[];
  onPick: (id: string) => void;
  onParents: () => void;
}) {
  const worlds = [1, 2, 3, 4, 5].map((w) => ({ w, list: songs.filter((s) => s.world === w) })).filter((x) => x.list.length);
  return (
    <div className="safe-top absolute inset-0 flex flex-col bg-night">
      <header className="safe-x flex h-[96px] shrink-0 items-center justify-between gap-4 pt-3">
        <h1 className="font-title text-[44px] font-bold leading-none text-paper">Mes morceaux</h1>
        <ParentsButton onOpen={onParents} />
      </header>
      <div data-scroll className="safe-x safe-bottom min-h-0 flex-1 overflow-y-auto pb-8" style={{ touchAction: 'pan-y' }}>
        {worlds.length === 0 && <p className="mt-10 text-[24px] text-paper/80">Aucun morceau pour l'instant.</p>}
        {worlds.map(({ w, list }) => (
          <section key={w} className="mt-4">
            <h2 className="mb-3 flex items-center gap-3 font-title text-[28px] font-bold text-paper">
              <span className="inline-block size-5 rotate-12 rounded-md" style={{ background: WORLD_COLORS[w] }} />
              {WORLDS[w]}
            </h2>
            <div className="grid grid-cols-[repeat(auto-fill,minmax(250px,1fr))] gap-4">
              {list.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  data-testid={`song-${s.id}`}
                  onClick={() => onPick(s.id)}
                  className="paper-btn flex min-h-[132px] flex-col overflow-hidden rounded-2xl bg-paper text-left text-ink"
                >
                  <span className="h-3 w-full shrink-0" style={{ background: WORLD_COLORS[w] }} />
                  <span className="flex flex-1 flex-col justify-between gap-2 px-4 pb-3 pt-2.5">
                    <span className="font-title text-[25px] font-bold leading-[1.1]">{s.title}</span>
                    <span className="flex items-center justify-between gap-2 text-[20px] text-ink/75">
                      <span className="truncate">{s.composer === 'Traditionnel' ? 'Chanson' : s.composer}</span>
                      <Difficulty level={s.difficulty} />
                    </span>
                  </span>
                </button>
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}

export function Difficulty({ level }: { level: number }) {
  return (
    <span className="flex shrink-0 items-center" aria-label={`niveau ${level} sur 4`} role="img">
      {[1, 2, 3, 4].map((i) => (
        <NoteIcon key={i} size={22} filled={i <= level} className={i <= level ? 'text-ink' : 'text-ink/30'} />
      ))}
    </span>
  );
}

/** Accès parent : appui long (1,5 s) pour éviter les ouvertures par erreur. */
function ParentsButton({ onOpen }: { onOpen: () => void }) {
  const [holding, setHolding] = useState(false);
  const timer = useRef(0);
  const start = () => {
    setHolding(true);
    timer.current = window.setTimeout(() => {
      setHolding(false);
      onOpen();
    }, 1500);
  };
  const cancel = () => {
    clearTimeout(timer.current);
    setHolding(false);
  };
  return (
    <button
      type="button"
      data-testid="parents"
      aria-label="Espace parents (appui long)"
      className="relative h-[56px] shrink-0 overflow-hidden rounded-xl bg-night-2 px-4 text-[20px] font-bold text-paper/80"
      onPointerDown={start}
      onPointerUp={cancel}
      onPointerLeave={cancel}
      onPointerCancel={cancel}
    >
      <span
        className="absolute inset-y-0 left-0 bg-night-3"
        style={{ width: holding ? '100%' : '0%', transition: holding ? 'width 1500ms linear' : 'none' }}
      />
      <span className="relative">Parents · appui long</span>
    </button>
  );
}
