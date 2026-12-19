/** Affiche un morceau mesure par mesure (noms français, durées) pour relecture humaine. */
import { readFileSync } from 'node:fs';
import { noteName, octaveOf } from '../../src/core/music/pitch';
import type { Song } from '../../src/core/music/song';

for (const id of process.argv.slice(2)) {
  const song: Song = JSON.parse(readFileSync(new URL(`../../public/songs/${id}.json`, import.meta.url), 'utf8'));
  const bar = (song.timeSignature[0] * 4) / song.timeSignature[1];
  const fmt = (d: number) => (d === 1 ? '' : d === 0.5 ? '½' : d === 0.25 ? '¼' : d === 1.5 ? '1½' : d === 0.75 ? '¾' : String(+d.toFixed(2)));
  const bars: string[] = [];
  for (const n of [...song.notes].sort((a, b) => a.start - b.start)) {
    const b = Math.floor(n.start / bar + 1e-9);
    bars[b] = (bars[b] ?? '') + `${noteName(n.midi)}${octaveOf(n.midi)}${fmt(n.dur)}/${n.finger} `;
  }
  console.log(`\n== ${song.title} (${song.timeSignature.join('/')}, ${song.bpm} bpm, difficulté ${song.difficulty}) phrases: ${song.phrases.map((p) => `${p.start / bar}-${p.end / bar}`).join(' ')}`);
  bars.forEach((b, i) => console.log(`  ${String(i + 1).padStart(2)} | ${b ?? '(silence)'}`));
}
