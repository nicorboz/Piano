import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { Player } from '../app/player';
import { MAX_SPEED, MIN_SPEED } from '../core/transport/transport';
import { BirdIcon, EncoreIcon, GridIcon, LoopIcon, MenuIcon, PauseIcon, PlayIcon, RabbitIcon, TurtleIcon } from './icons';
import { useUi } from './store';

export function PlayScreen({ player, onBack }: { player: Player; onBack: () => void }) {
  const notesRef = useRef<HTMLCanvasElement>(null);
  const keysRef = useRef<HTMLCanvasElement>(null);
  const markerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    player.mount(notesRef.current!, keysRef.current!, () => markerRef.current);
    return () => player.unmount();
  }, [player]);

  const compact = useCompact();

  return (
    <div className="safe-top absolute inset-0 flex flex-col bg-night">
      <ControlBar player={player} compact={compact} onBack={onBack} frise={<Frise player={player} markerRef={markerRef} compact />} />
      {!compact && <Frise player={player} markerRef={markerRef} compact={false} />}
      <canvas ref={notesRef} className="block w-full min-h-0 flex-1 touch-none" aria-hidden="true" />
      {/* Bande de feutre, comme sur un vrai piano. */}
      <div className="h-2.5 shrink-0 bg-felt shadow-[0_2px_0_rgb(0_0_0/0.5)]" />
      <div className="safe-bottom shrink-0 bg-[#05070d]" style={{ height: '40%' }}>
        <canvas
          ref={keysRef}
          data-testid="keyboard"
          className="block h-full w-full touch-none"
          aria-label="Clavier de piano"
          role="application"
        />
      </div>
      <Drawer player={player} compact={compact} />
    </div>
  );
}

/** Petit écran (téléphone en paysage) : une seule rangée de commandes, icônes seules. */
function useCompact(): boolean {
  const query = '(max-height: 500px)';
  const [compact, setCompact] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const on = () => setCompact(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return compact;
}

function ControlBar({ player, compact, onBack, frise }: { player: Player; compact: boolean; onBack: () => void; frise: ReactNode }) {
  const playing = useUi((s) => s.playing);
  const speed = useUi((s) => s.speed);
  const icon = compact ? 30 : 36;

  return (
    <div className={`safe-x flex shrink-0 items-center ${compact ? 'h-[68px] gap-1.5 pt-2' : 'h-[96px] gap-3 pt-3'}`}>
      <button
        type="button"
        className="paper-btn flex size-[56px] shrink-0 items-center justify-center rounded-2xl bg-night-2 text-paper"
        aria-label="Retour aux morceaux"
        data-testid="back"
        onClick={onBack}
      >
        <GridIcon size={28} />
      </button>
      <button
        type="button"
        className={`paper-btn flex shrink-0 items-center justify-center rounded-full bg-coral text-ink ${compact ? 'size-[56px]' : 'size-[76px]'}`}
        aria-label={playing ? 'Pause' : 'Jouer'}
        data-testid="play"
        onClick={() => player.togglePlay()}
      >
        {playing ? <PauseIcon size={compact ? 30 : 38} /> : <PlayIcon size={compact ? 30 : 38} />}
      </button>
      <button
        type="button"
        className={`paper-btn flex shrink-0 items-center justify-center gap-2.5 rounded-2xl bg-gold text-ink ${
          compact ? 'size-[56px]' : 'h-[72px] px-5'
        }`}
        aria-label="Encore !"
        data-testid="encore"
        onClick={() => player.encore()}
      >
        <EncoreIcon size={30} />
        {!compact && <span className="font-title text-[26px] font-bold">Encore !</span>}
      </button>

      {compact ? frise : <div className="flex-1" />}

      <div className={`flex items-center ${compact ? 'gap-1.5' : 'gap-2'}`} role="group" aria-label="Vitesse">
        <SpeedPreset value={0.5} label="Tortue" current={speed} compact={compact} onPick={(v) => player.setSpeed(v)}>
          <TurtleIcon size={icon} />
        </SpeedPreset>
        <SpeedPreset value={0.75} label="Lapin" current={speed} compact={compact} onPick={(v) => player.setSpeed(v)}>
          <RabbitIcon size={icon} />
        </SpeedPreset>
        <SpeedPreset value={1} label="Vraie vitesse" current={speed} compact={compact} onPick={(v) => player.setSpeed(v)}>
          <BirdIcon size={icon} />
        </SpeedPreset>
        {!compact && <FineSpeed player={player} />}
      </div>

      <button
        type="button"
        className={`paper-btn flex shrink-0 items-center justify-center rounded-2xl bg-night-2 text-paper ${
          compact ? 'size-[56px]' : 'size-[64px]'
        }`}
        aria-label="Réglages"
        data-testid="menu"
        onClick={() => useUi.setState({ drawerOpen: true })}
      >
        <MenuIcon />
      </button>
    </div>
  );
}

/** Réglage fin de la vitesse, par pas de 5 %. */
function FineSpeed({ player, light = false }: { player: Player; light?: boolean }) {
  const speed = useUi((s) => s.speed);
  const btn = `paper-btn flex size-[56px] items-center justify-center rounded-xl text-[30px] font-bold disabled:opacity-40 ${
    light ? 'bg-paper-2 text-ink' : 'bg-night-3'
  }`;
  return (
    <div className={`ml-1 flex h-[72px] items-center rounded-2xl px-1 ${light ? 'bg-paper' : 'bg-night-2'}`}>
      <button
        type="button"
        className={btn}
        aria-label="Moins vite"
        data-testid="slower"
        disabled={speed <= MIN_SPEED + 1e-9}
        onClick={() => player.setSpeed(speed - 0.05)}
      >
        −
      </button>
      <span className="w-[78px] text-center font-title text-[26px] font-bold tabular-nums" data-testid="speed" aria-live="polite">
        {Math.round(speed * 100)} %
      </span>
      <button
        type="button"
        className={btn}
        aria-label="Plus vite"
        data-testid="faster"
        disabled={speed >= MAX_SPEED - 1e-9}
        onClick={() => player.setSpeed(speed + 0.05)}
      >
        +
      </button>
    </div>
  );
}

function SpeedPreset(props: {
  value: number;
  label: string;
  current: number;
  compact: boolean;
  onPick: (v: number) => void;
  children: ReactNode;
}) {
  const active = Math.abs(props.current - props.value) < 1e-6;
  return (
    <button
      type="button"
      aria-label={`${props.label}, ${Math.round(props.value * 100)} %`}
      aria-pressed={active}
      className={`paper-btn flex items-center justify-center gap-1.5 rounded-2xl text-[20px] font-bold ${
        props.compact ? 'size-[56px]' : 'h-[72px] pl-2.5 pr-3.5'
      } ${active ? 'bg-paper text-ink outline-4 outline-gold' : 'bg-night-2 text-paper'}`}
      onClick={() => props.onPick(props.value)}
    >
      {props.children}
      {!props.compact && <span className="leading-none">{props.label}</span>}
    </button>
  );
}

/** Frise du morceau : chaque phrase se touche pour boucler ; glisser d'une phrase à l'autre pour une boucle plus longue. */
function Frise({
  player,
  markerRef,
  compact,
}: {
  player: Player;
  markerRef: React.RefObject<HTMLDivElement | null>;
  compact: boolean;
}) {
  const loop = useUi((s) => s.loop);
  const current = useUi((s) => s.currentPhrase);
  const phrases = player.song.phrases;
  const [drag, setDrag] = useState<{ from: number; to: number } | null>(null);
  const trackRef = useRef<HTMLDivElement>(null);

  const idxAt = (x: number, y: number): number | null => {
    const el = document.elementFromPoint(x, y)?.closest('[data-phrase]');
    return el ? Number(el.getAttribute('data-phrase')) : null;
  };

  const shown = drag ?? loop;
  return (
    <div className={compact ? 'flex h-[56px] min-w-0 flex-1 items-center gap-1.5' : 'safe-x flex h-[72px] shrink-0 items-center gap-3 py-2'}>
      <button
        type="button"
        data-testid="whole"
        className={`paper-btn h-[56px] shrink-0 rounded-xl text-[20px] font-bold ${compact ? 'px-3' : 'px-4'} ${
          loop === null ? 'bg-paper text-ink' : 'bg-night-2 text-paper'
        }`}
        onClick={() => player.playWhole()}
      >
        {compact ? 'Tout' : 'Tout le morceau'}
      </button>
      <div
        ref={trackRef}
        className="relative flex h-[56px] min-w-0 flex-1 gap-1.5 [container-type:inline-size]"
        onPointerDown={(e) => {
          const i = idxAt(e.clientX, e.clientY);
          if (i === null) return;
          (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
          setDrag({ from: i, to: i });
        }}
        onPointerMove={(e) => {
          if (!drag) return;
          const i = idxAt(e.clientX, e.clientY);
          if (i !== null && i !== drag.to) setDrag({ ...drag, to: i });
        }}
        onPointerUp={() => {
          if (!drag) return;
          player.loopPhrases(drag.from, drag.to);
          setDrag(null);
        }}
        onPointerCancel={() => setDrag(null)}
      >
        {phrases.map((p, i) => {
          const inLoop = shown !== null && i >= Math.min(shown.from, shown.to) && i <= Math.max(shown.from, shown.to);
          return (
            <button
              key={p.id}
              type="button"
              data-phrase={i}
              data-testid={`phrase-${i}`}
              aria-label={`Phrase ${p.label}${inLoop ? ', en boucle' : ''}`}
              aria-pressed={inLoop}
              style={{ flexGrow: p.end - p.start, flexBasis: 0 }}
              className={`paper-btn relative flex min-w-[56px] items-center justify-center gap-1.5 rounded-xl font-title text-[24px] font-bold ${
                inLoop ? 'bg-gold text-ink' : current === i ? 'bg-night-3 text-paper' : 'bg-night-2 text-paper/80'
              }`}
            >
              {inLoop && <LoopIcon size={20} />}
              {p.label}
            </button>
          );
        })}
        {/* Position courante. */}
        <div
          ref={markerRef}
          className="pointer-events-none absolute -top-1 -bottom-1 left-0 w-[5px] -translate-x-1/2 rounded-full bg-coral shadow-[0_0_0_2px_#0e1730]"
          aria-hidden="true"
        />
      </div>
    </div>
  );
}

function Drawer({ player, compact }: { player: Player; compact: boolean }) {
  const open = useUi((s) => s.drawerOpen);
  const palette = useUi((s) => s.palette);
  const metronome = useUi((s) => s.metronome);
  if (!open) return null;
  const close = () => useUi.setState({ drawerOpen: false });
  return (
    <div className="absolute inset-0 z-20 flex justify-end bg-black/45" onClick={close}>
      <div
        data-scroll
        className="safe-x flex h-full w-[420px] max-w-full flex-col gap-6 overflow-y-auto bg-paper py-6 text-ink shadow-[-6px_0_0_rgb(0_0_0/0.25)]"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label="Réglages"
      >
        <div className="flex items-center justify-between">
          <h2 className="font-title text-[32px] font-bold">Réglages</h2>
          <button type="button" className="paper-btn h-[56px] rounded-xl bg-ink px-5 text-[20px] font-bold text-paper" onClick={close}>
            Fermer
          </button>
        </div>

        {compact && (
          <section className="flex flex-col gap-3">
            <h3 className="text-[22px] font-bold">Vitesse</h3>
            <FineSpeed player={player} light />
          </section>
        )}

        <section className="flex flex-col gap-3">
          <h3 className="text-[22px] font-bold">Couleurs des notes</h3>
          <div className="flex gap-3">
            <Choice active={palette === 'rainbow'} onClick={() => player.setPalette('rainbow')} testId="palette-rainbow">
              <span className="flex gap-1">
                {['#ff6f61', '#ffa040', '#ffd84a', '#7fdb5a', '#3fcfd8', '#76a4ff', '#c99bff'].map((c) => (
                  <span key={c} className="h-6 w-3 rounded-sm" style={{ background: c }} />
                ))}
              </span>
              Arc-en-ciel
            </Choice>
            <Choice active={palette === 'hands'} onClick={() => player.setPalette('hands')} testId="palette-hands">
              <span className="flex gap-1">
                <span className="h-6 w-6 rounded-sm bg-[#5fb0ff]" />
                <span className="h-6 w-6 rounded-sm bg-[#ffa040]" />
              </span>
              Deux mains
            </Choice>
          </div>
        </section>

        <section className="flex flex-col gap-3">
          <h3 className="text-[22px] font-bold">Métronome</h3>
          <div className="flex gap-3">
            <Choice active={!metronome} onClick={() => player.setMetronome(false)} testId="metronome-off">
              Seulement au départ
            </Choice>
            <Choice active={metronome} onClick={() => player.setMetronome(true)} testId="metronome-on">
              Tout le temps
            </Choice>
          </div>
        </section>
      </div>
    </div>
  );
}

function Choice(props: { active: boolean; onClick: () => void; children: ReactNode; testId: string }) {
  return (
    <button
      type="button"
      aria-pressed={props.active}
      data-testid={props.testId}
      onClick={props.onClick}
      className={`paper-btn flex min-h-[72px] flex-1 flex-col items-center justify-center gap-1.5 rounded-2xl px-3 text-[20px] font-bold ${
        props.active ? 'bg-ink text-paper outline-4 outline-gold' : 'bg-paper-2 text-ink'
      }`}
    >
      {props.children}
    </button>
  );
}
