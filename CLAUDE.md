# Piano — app d'apprentissage du piano (enfant de 8 ans, iPad paysage)

Cahier des charges complet : fourni par le parent dans la conversation (étapes 1 à 6). Textes de l'app en français, tutoiement.

## Commandes
- `npm run dev` — serveur de dev (http://localhost:5173)
- `npm test` — Vitest (cœur pur : Transport, planificateur, clavier, morceaux, couleurs)
- `npm run e2e` — Playwright (build + preview sur :4173, fenêtre 1180×820)
- `npm run e2e:long` — synchro en temps réel pendant 5 minutes (critère d'acceptation étape 1)
- `npm run build` — tsc + build ; `GITHUB_PAGES=1` pour la base `/Piano/`
- Playwright est épinglé en 1.63.0 pour correspondre au Chromium préinstallé du conteneur.

## Architecture
- `src/core/` : TypeScript pur, sans DOM ni React, entièrement testé.
  - `music/` : hauteurs (MIDI, noms français), schéma Zod des morceaux, notation texte `parseVoice`, couleurs.
  - `transport/plan.ts` : ligne de temps u (en temps) découpée en segments `gap` (décompte, respiration) et `music`.
  - `transport/transport.ts` : u(t) = u0 + (t − t0)·bpm·vitesse/60 ; changement de vitesse = ré-ancrage.
  - `transport/policy.ts` : plan pour une sélection, reprise après pause, « Encore ! ».
  - `scheduler/` : ordonnancement avec anticipation (120 ms) ; ids uniques `n{passage}:{index}`.
  - `layout/keyboard.ts` : étendue du clavier, géométrie, détection du doigt, fenêtre qui suit (iPhone).
- `src/audio/engine.ts` : échantillonneur Web Audio (implémente `ScheduleSink`), déblocage iOS, recréation du contexte.
- `src/input/` : `NoteInput` commun ; piano tactile (multi-touch, glissé, paume) ; clavier d'ordinateur (event.code).
- `src/render/renderer.ts` : Canvas 2D, notes qui tombent + clavier, une image par rAF, aucun rendu React.
- `src/app/player.ts` : relie tout ; met à jour le store Zustand (`src/ui/store.ts`) seulement sur événement.
- `src/ui/` : écrans React + Tailwind v4.
- `src/songs/` : morceaux (étape 1 : écrits en TS via `parseVoice` ; étape 4 : JSON importés et validés).

## Règles
- Une seule horloge : `AudioContext.currentTime`. Le Worker/timer ne fait que réveiller le planificateur.
- L'affichage lit `transport.uAt(instant entendu)` (getOutputTimestamp, sinon currentTime − latence de sortie).
- Positions musicales en temps (beats), jamais en secondes dans les données.
- Pas de DynamicsCompressor : son anticipation (~6 ms) décale le son. Limiteur = WaveShaper.
- Pas de bouton factice. Cibles ≥ 56 px (72 px pour les commandes principales). Texte enfant ≥ 20 px.
- La couleur n'est jamais seule : nom de note + doigt sur chaque note ; contour plein (main droite) / pointillé (main gauche).
- Ne jamais inventer une mélodie : sources libres vérifiées (voir CREDITS.md / MORCEAUX.md à l'étape 4).
- Accès de test : `?test` dans l'URL expose `window.__piano` et `window.__pianoLib`. Rien sinon.

## Décisions
- Hébergement : GitHub Pages via `.github/workflows/deploy.yml` (push sur main).
- Un seul profil pour l'instant ; prévoir un identifiant de profil dans le modèle de données (étape 2).
- Vitesse : pas de time-stretch nécessaire, chaque note est un échantillon déclenché → hauteur inchangée.
- Échantillons : Salamander Grand Piano V3 (couche v11), La1–Do7 tous les 3 demi-tons, MP3 112 kb/s, 7 s.
- Reprise après pause : décompte d'une mesure, depuis l'attaque de la dernière note commencée.
