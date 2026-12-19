// Accès réservé aux tests automatisés (?test dans l'adresse). Rien n'est exposé sinon.
import { AudioEngine } from './audio/engine';
import { sortedNotes } from './core/music/song';
import { Scheduler } from './core/scheduler/scheduler';
import { segmentAt } from './core/transport/plan';
import { makePlan } from './core/transport/policy';
import { Transport } from './core/transport/transport';
import { auClairDeLaLune } from './songs/auClairDeLaLune';

export const pianoLib = { AudioEngine, Transport, Scheduler, makePlan, segmentAt, sortedNotes, song: auClairDeLaLune };
