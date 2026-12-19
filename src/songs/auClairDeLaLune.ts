import { parseVoice } from '../core/music/notation';
import { SONG_SCHEMA_VERSION, type Song } from '../core/music/song';

// Référence de justesse fournie par le parent (cahier des charges, section 10) :
//   A : Do Do Do Ré | Mi(blanche) Ré(blanche) | Do Mi Ré Ré | Do(ronde)
//   B : Ré Ré Ré Ré | La(blanche) La(blanche) | Ré Do Si La | Sol(ronde)
//   Structure A A B A ; en B, La, Si et Sol sont sous le Do central.
// Doigtés : phrases A en position de Do (Do=1, Ré=2, Mi=3) ; phrase B en position de Sol (Sol=1 … Ré=5).
// Sera recoupé avec une source publiée à l'étape 4.

const A = 'C4/1 C4/1 C4/1 D4/2 | E4:2/3 D4:2/2 | C4/1 E4/3 D4/2 D4/2 | C4:4/1';
const B = 'D4/5 D4/5 D4/5 D4/5 | A3:2/2 A3:2/2 | D4/5 C4/4 B3/3 A3/2 | G3:4/1';

const voice = [A, A, B, A].join(' | ');

export const auClairDeLaLune: Song = {
  schemaVersion: SONG_SCHEMA_VERSION,
  id: 'au-clair-de-la-lune',
  title: 'Au clair de la lune',
  composer: 'Traditionnel',
  source: {
    description: 'Référence de justesse du cahier des charges (mélodie traditionnelle française, XVIIIe siècle)',
    license: 'Domaine public',
  },
  world: 1,
  difficulty: 1,
  bpm: 96,
  timeSignature: [4, 4],
  keySignature: 0,
  phrases: [
    { id: 'p1', label: '1', start: 0, end: 16 },
    { id: 'p2', label: '2', start: 16, end: 32 },
    { id: 'p3', label: '3', start: 32, end: 48 },
    { id: 'p4', label: '4', start: 48, end: 64 },
  ],
  notes: parseVoice(voice, { hand: 'R', beatsPerBar: 4 }),
};
