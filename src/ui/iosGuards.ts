/**
 * iPad / iPhone : bloque le zoom (pincement, double-tap), le menu d'appui long et la sélection.
 * Le CSS (touch-action, user-select, -webkit-touch-callout) fait l'essentiel ; ceci couvre ce que Safari laisse passer.
 */
export function installIosGuards(): void {
  const prevent = (e: Event) => e.preventDefault();
  // Pincement (événements propriétaires de Safari).
  document.addEventListener('gesturestart', prevent, { passive: false });
  document.addEventListener('gesturechange', prevent, { passive: false });
  document.addEventListener('gestureend', prevent, { passive: false });
  document.addEventListener('dblclick', prevent, { passive: false });
  document.addEventListener('contextmenu', prevent);
  document.addEventListener('selectstart', prevent);
  // Double-tap rapide : on annule le second toucher s'il arrive trop vite, sauf sur les commandes.
  let last = 0;
  document.addEventListener(
    'touchend',
    (e) => {
      const now = e.timeStamp;
      const onControl = (e.target as HTMLElement | null)?.closest?.('button, [role="slider"], input');
      if (now - last < 300 && !onControl) e.preventDefault();
      last = now;
    },
    { passive: false },
  );
  // Pas de défilement élastique de la page.
  document.addEventListener(
    'touchmove',
    (e) => {
      if (e.touches.length > 1) e.preventDefault();
      const scrollable = (e.target as HTMLElement | null)?.closest?.('[data-scroll]');
      if (!scrollable) e.preventDefault();
    },
    { passive: false },
  );
}
