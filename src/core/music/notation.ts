import { parseNote } from './pitch';
import type { Hand, Note } from './song';

/**
 * Petite notation texte pour écrire une voix mesure par mesure, utilisée par les scripts et les tests.
 *   « C4/1 C4/1 C4/1 D4/2 | E4:2/3 D4:2/2 »
 *   note[:durée]/doigt   — durée en temps (1 par défaut), « r:2 » = silence de 2 temps.
 * Chaque mesure doit faire exactement `beatsPerBar` temps : sinon, erreur.
 */
export function parseVoice(text: string, opts: { hand: Hand; beatsPerBar: number; startBeat?: number }): Note[] {
  const notes: Note[] = [];
  let t = opts.startBeat ?? 0;
  const bars = text.split('|').map((b) => b.trim()).filter((b) => b.length > 0);
  bars.forEach((bar, barIdx) => {
    let barLen = 0;
    for (const tok of bar.split(/\s+/)) {
      const m = /^([A-Ga-g][#b]?-?\d|r)(?::([\d.]+))?(?:\/([1-5]))?$/.exec(tok);
      if (!m) throw new Error(`Mesure ${barIdx + 1} : jeton illisible « ${tok} »`);
      const dur = m[2] ? Number(m[2]) : 1;
      if (m[1] !== 'r') {
        if (!m[3]) throw new Error(`Mesure ${barIdx + 1} : doigt manquant pour « ${tok} »`);
        notes.push({ midi: parseNote(m[1]!), start: t, dur, hand: opts.hand, finger: Number(m[3]) });
      }
      t += dur;
      barLen += dur;
    }
    if (Math.abs(barLen - opts.beatsPerBar) > 1e-9) {
      throw new Error(`Mesure ${barIdx + 1} : ${barLen} temps au lieu de ${opts.beatsPerBar}`);
    }
  });
  return notes;
}
