import { useState } from 'react';
import { WORLDS } from '../songs/catalog';
import { loadVerdicts, saveVerdict, visibleToChild, type IndexEntry, type Verdict } from '../songs/library';
import { CheckIcon } from './icons';
import { Difficulty, WORLD_COLORS } from './Library';

/**
 * Page de relecture pour le parent : écouter chaque morceau, le marquer « juste » ou « à corriger ».
 * Ce qui est marqué « à corriger » disparaît du répertoire de l'enfant.
 */
export function Parents({ songs, onListen, onClose }: { songs: IndexEntry[]; onListen: (id: string) => void; onClose: () => void }) {
  const [verdicts, setVerdicts] = useState(loadVerdicts);
  const set = (id: string, v: Verdict) => setVerdicts(saveVerdict(id, verdicts[id] === v ? null : v));
  const shown = songs.filter((s) => visibleToChild(s, verdicts)).length;

  return (
    <div className="safe-top absolute inset-0 flex flex-col bg-night">
      <div className="flex min-h-0 flex-1 flex-col bg-paper text-ink">
      <header className="safe-x flex h-[96px] shrink-0 items-center justify-between gap-4 pt-3">
        <div>
          <h1 className="font-title text-[36px] font-bold leading-none">Espace parents</h1>
          <p className="mt-1 text-[20px] text-ink/75" data-testid="parents-count">
            {shown} morceau{shown > 1 ? 'x' : ''} visible{shown > 1 ? 's' : ''} sur {songs.length}
          </p>
        </div>
        <button type="button" data-testid="parents-close" className="paper-btn h-[56px] rounded-xl bg-ink px-5 text-[20px] font-bold text-paper" onClick={onClose}>
          Retour
        </button>
      </header>
      <div data-scroll className="safe-x safe-bottom min-h-0 flex-1 overflow-y-auto pb-8" style={{ touchAction: 'pan-y' }}>
        <p className="mb-4 max-w-[900px] text-[20px] leading-snug">
          Chaque mélodie vient de partitions libres (domaine public ou CC0). « Source vérifiée » : plusieurs partitions
          indépendantes donnent la même mélodie. Écoute, puis marque <b>Juste</b> ou <b>À corriger</b> : un morceau « à
          corriger » est retiré du répertoire de l'enfant ; un morceau « à écouter » n'y apparaît qu'une fois marqué juste.
        </p>
        <ul className="flex flex-col gap-2.5">
          {songs.map((s) => {
            const v = verdicts[s.id];
            const visible = visibleToChild(s, verdicts);
            return (
              <li key={s.id} data-testid={`review-${s.id}`} className="flex items-center gap-3 rounded-2xl bg-paper-2 py-2 pl-2 pr-3">
                <span className="h-[64px] w-2.5 shrink-0 rounded-full" style={{ background: WORLD_COLORS[s.world] }} title={WORLDS[s.world]} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-3">
                    <span className="truncate font-title text-[24px] font-bold">{s.title}</span>
                    <Difficulty level={s.difficulty} />
                  </div>
                  <div className="truncate text-[18px] text-ink/75">
                    {s.status} · {s.notes} · {visible ? 'visible par l’enfant' : 'masqué'}
                  </div>
                </div>
                <button type="button" className="paper-btn h-[56px] shrink-0 rounded-xl bg-ink px-4 text-[20px] font-bold text-paper" onClick={() => onListen(s.id)}>
                  Écouter
                </button>
                <button
                  type="button"
                  aria-pressed={v === 'juste'}
                  data-testid={`ok-${s.id}`}
                  className={`paper-btn flex h-[56px] shrink-0 items-center gap-1.5 rounded-xl px-4 text-[20px] font-bold ${v === 'juste' ? 'bg-leaf text-ink outline-4 outline-ink' : 'bg-paper text-ink'}`}
                  onClick={() => set(s.id, 'juste')}
                >
                  {v === 'juste' && <CheckIcon size={22} />}Juste
                </button>
                <button
                  type="button"
                  aria-pressed={v === 'à corriger'}
                  data-testid={`ko-${s.id}`}
                  className={`paper-btn h-[56px] shrink-0 rounded-xl px-4 text-[20px] font-bold ${v === 'à corriger' ? 'bg-coral text-ink outline-4 outline-ink' : 'bg-paper text-ink'}`}
                  onClick={() => set(s.id, 'à corriger')}
                >
                  À corriger
                </button>
              </li>
            );
          })}
        </ul>
      </div>
      </div>
    </div>
  );
}
