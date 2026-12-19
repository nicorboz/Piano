// Icônes originales, dessinées pour l'app : formes pleines, style papier découpé.

type P = { size?: number; className?: string };

export function PlayIcon({ size = 36, className }: P) {
  return (
    <svg width={size} height={size} viewBox="0 0 36 36" className={className} aria-hidden="true">
      <path d="M11 6.5c0-1.6 1.7-2.5 3-1.7l16 10.6c1.2.8 1.2 2.6 0 3.4l-16 10.6c-1.3.8-3-.1-3-1.7z" fill="currentColor" />
    </svg>
  );
}

export function PauseIcon({ size = 36, className }: P) {
  return (
    <svg width={size} height={size} viewBox="0 0 36 36" className={className} aria-hidden="true">
      <rect x="8" y="6" width="7.5" height="24" rx="2.5" fill="currentColor" />
      <rect x="20.5" y="6" width="7.5" height="24" rx="2.5" fill="currentColor" />
    </svg>
  );
}

export function EncoreIcon({ size = 32, className }: P) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" className={className} aria-hidden="true">
      <path
        d="M16 5a11 11 0 1 1-10.4 7.4"
        fill="none"
        stroke="currentColor"
        strokeWidth="4"
        strokeLinecap="round"
      />
      <path d="M3 4.5l9.5 1.8-6.3 7.2z" fill="currentColor" />
    </svg>
  );
}

export function TurtleIcon({ size = 40, className }: P) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" className={className} aria-hidden="true">
      {/* pattes */}
      <rect x="11" y="29" width="6" height="8" rx="3" fill="#5c9e3c" />
      <rect x="28" y="29" width="6" height="8" rx="3" fill="#5c9e3c" />
      {/* tête */}
      <circle cx="40" cy="27" r="5" fill="#7fdb5a" />
      <circle cx="41.5" cy="25.5" r="1.2" fill="#0e1730" />
      {/* carapace */}
      <path d="M5 31c0-10 7.6-17 17.5-17S40 21 40 31z" fill="#ffd84a" />
      <path d="M13 31c0-6 4.3-11 9.5-11S32 25 32 31z" fill="#ffa040" />
      <rect x="4" y="29.5" width="37" height="4" rx="2" fill="#5c9e3c" />
    </svg>
  );
}

export function RabbitIcon({ size = 40, className }: P) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" className={className} aria-hidden="true">
      {/* oreilles */}
      <ellipse cx="18" cy="12" rx="4.2" ry="10" fill="#f6efe0" stroke="#0e1730" strokeWidth="1.6" transform="rotate(-12 18 12)" />
      <ellipse cx="29" cy="11" rx="4.2" ry="10" fill="#f6efe0" stroke="#0e1730" strokeWidth="1.6" transform="rotate(10 29 11)" />
      <ellipse cx="18" cy="12.5" rx="1.8" ry="6.5" fill="#ff9aa8" transform="rotate(-12 18 12)" />
      <ellipse cx="29" cy="11.5" rx="1.8" ry="6.5" fill="#ff9aa8" transform="rotate(10 29 11)" />
      {/* tête */}
      <circle cx="24" cy="30" r="12" fill="#f6efe0" stroke="#0e1730" strokeWidth="1.6" />
      <circle cx="19.5" cy="28" r="1.8" fill="#0e1730" />
      <circle cx="28.5" cy="28" r="1.8" fill="#0e1730" />
      <path d="M22 33.5h4l-2 2.3z" fill="#ff6f61" />
    </svg>
  );
}

export function BirdIcon({ size = 40, className }: P) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" className={className} aria-hidden="true">
      {/* traits de vitesse */}
      <rect x="2" y="17" width="9" height="3" rx="1.5" fill="#76a4ff" />
      <rect x="4" y="25" width="7" height="3" rx="1.5" fill="#76a4ff" />
      {/* corps */}
      <path d="M12 26c0-8 7-13 15-13 6 0 10 3 12 7l7 1-7 4c-2 6-8 10-15 10-7 0-12-4-12-9z" fill="#ff6f61" />
      {/* aile */}
      <path d="M18 24c5-1 10 1 12 6-6 2-12 0-12-6z" fill="#ffa040" />
      <circle cx="35" cy="19.5" r="1.8" fill="#0e1730" />
    </svg>
  );
}

export function MenuIcon({ size = 30, className }: P) {
  return (
    <svg width={size} height={size} viewBox="0 0 30 30" className={className} aria-hidden="true">
      <rect x="4" y="6" width="22" height="4" rx="2" fill="currentColor" />
      <rect x="4" y="13" width="22" height="4" rx="2" fill="currentColor" />
      <rect x="4" y="20" width="22" height="4" rx="2" fill="currentColor" />
    </svg>
  );
}

export function LoopIcon({ size = 22, className }: P) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" className={className} aria-hidden="true">
      <path d="M6 9a5 5 0 0 1 5-5h4" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
      <path d="M18 15a5 5 0 0 1-5 5H9" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
      <path d="M14 1l5 3-5 3z" fill="currentColor" />
      <path d="M10 17l-5 3 5 3z" fill="currentColor" />
      <path d="M6 9v3M18 15v-3" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
    </svg>
  );
}

export function RotateIcon({ size = 120, className }: P) {
  return (
    <svg width={size} height={size} viewBox="0 0 120 120" className={className} aria-hidden="true">
      <rect x="38" y="14" width="44" height="72" rx="8" fill="#22305e" stroke="#f6efe0" strokeWidth="4" />
      <rect x="18" y="56" width="84" height="48" rx="8" fill="#ffd84a" />
      <path d="M92 30a30 30 0 0 1 10 26" fill="none" stroke="#ff6f61" strokeWidth="5" strokeLinecap="round" />
      <path d="M94 62l10-8 4 12z" fill="#ff6f61" />
    </svg>
  );
}

export function SpeakerIcon({ size = 56, className, body = '#ffd84a', wave = '#f6efe0' }: P & { body?: string; wave?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 56 56" className={className} aria-hidden="true">
      <path d="M8 21h9l12-10v34L17 35H8z" fill={body} />
      <path d="M36 19a12 12 0 0 1 0 18" fill="none" stroke={wave} strokeWidth="4" strokeLinecap="round" />
      <path d="M42 13a20 20 0 0 1 0 30" fill="none" stroke={wave} strokeWidth="4" strokeLinecap="round" />
    </svg>
  );
}

/** Retour au répertoire : quatre petites cartes. */
export function GridIcon({ size = 30, className }: P) {
  return (
    <svg width={size} height={size} viewBox="0 0 30 30" className={className} aria-hidden="true">
      <rect x="4" y="4" width="9.5" height="9.5" rx="2.5" fill="currentColor" />
      <rect x="16.5" y="4" width="9.5" height="9.5" rx="2.5" fill="currentColor" />
      <rect x="4" y="16.5" width="9.5" height="9.5" rx="2.5" fill="currentColor" />
      <rect x="16.5" y="16.5" width="9.5" height="9.5" rx="2.5" fill="currentColor" />
    </svg>
  );
}

/** Croche, pour la difficulté (une par niveau). */
export function NoteIcon({ size = 22, className, filled = true }: P & { filled?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" className={className} aria-hidden="true">
      <ellipse cx="9" cy="18" rx="5" ry="4" transform="rotate(-20 9 18)" fill={filled ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2" />
      <path d="M13.5 17V3.5c3 1.5 5.5 3 6 6.5" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
    </svg>
  );
}

export function CheckIcon({ size = 26, className }: P) {
  return (
    <svg width={size} height={size} viewBox="0 0 26 26" className={className} aria-hidden="true">
      <path d="M5 13.5l5 5L21 7" fill="none" stroke="currentColor" strokeWidth="3.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
