import { DOMParser } from '@xmldom/xmldom';
import { describe, expect, it } from 'vitest';
import { auClairDeLaLune } from '../../songs/auClairDeLaLune';
import { checkSong } from '../music/validate';
import { arrangeEasy, maxStretch } from './arrange';
import { consensus, similarity, tokens } from './compare';
import { parseMusicXml, playbackOrder } from './musicxml';

const note = (step: string, octave: number, dur: number, extra = '') =>
  `<note>${extra.includes('<rest/>') ? '<rest/>' : `<pitch><step>${step}</step><octave>${octave}</octave></pitch>`}<duration>${dur}</duration><voice>1</voice>${extra.replace('<rest/>', '')}</note>`;

function xml(measures: string[]): string {
  return `<?xml version="1.0"?><score-partwise><work><work-title>Essai</work-title></work>
  <part-list><score-part id="P1"><part-name>Chant</part-name></score-part></part-list>
  <part id="P1">${measures.map((m, i) => `<measure number="${i + 1}">${m}</measure>`).join('')}</part></score-partwise>`;
}
const attrs = '<attributes><divisions>2</divisions><key><fifths>0</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time></attributes>';
const parse = (s: string) => parseMusicXml(new DOMParser().parseFromString(s, 'text/xml') as never);

describe('MusicXML', () => {
  it('lit hauteurs, durées et liaisons de prolongation', () => {
    const m = parse(
      xml([
        attrs + note('C', 4, 2) + note('D', 4, 2) + note('E', 4, 4, '<tie type="start"/>'),
        note('E', 4, 4, '<tie type="stop"/>') + note('D', 4, 4),
      ]),
    );
    expect(m.notes.map((n) => [n.midi, n.start, n.dur])).toEqual([
      [60, 0, 1],
      [62, 1, 1],
      [64, 2, 4],
      [62, 6, 2],
    ]);
    expect(m.timeSignature).toEqual([4, 4]);
  });

  it('accord : garde la note du haut', () => {
    const m = parse(xml([attrs + note('C', 4, 8) ]).replace('</note>', '</note>' + `<note><chord/><pitch><step>G</step><octave>4</octave></pitch><duration>8</duration><voice>1</voice></note>`));
    expect(m.notes.map((n) => n.midi)).toEqual([67]);
  });

  it('reprise : la mesure est jouée deux fois', () => {
    const m = parse(
      xml([
        attrs + '<barline location="left"><repeat direction="forward"/></barline>' + note('C', 4, 8),
        note('D', 4, 8) + '<barline location="right"><repeat direction="backward"/></barline>',
        note('E', 4, 8),
      ]),
    );
    expect(m.notes.map((n) => n.midi)).toEqual([60, 62, 60, 62, 64]);
  });

  it('ordre de lecture avec 1re et 2e fois', () => {
    const base = { forwardRepeat: false, backwardRepeat: 0, endings: null as number[] | null, segno: false, coda: false, fine: false, dacapo: false, dalsegno: false, tocoda: false };
    const order = playbackOrder([
      { ...base, forwardRepeat: true },
      { ...base, endings: [1], backwardRepeat: 2 },
      { ...base, endings: [2] },
    ]);
    expect(order).toEqual([0, 1, 0, 2]);
  });
});

describe('recoupement des mélodies', () => {
  const raw = auClairDeLaLune.notes.map((n) => ({ midi: n.midi, start: n.start, dur: n.dur }));
  it('une transposition ne change pas la mélodie', () => {
    const up = raw.map((n) => ({ ...n, midi: n.midi + 5 }));
    expect(similarity(tokens(raw), tokens(up))).toBe(1);
  });
  it('une autre mélodie est rejetée', () => {
    const other = raw.map((n, i) => ({ ...n, midi: 60 + ((i * 7) % 12) }));
    expect(similarity(tokens(raw), tokens(other))).toBeLessThan(0.6);
  });
  it('le consensus choisit la mélodie confirmée, pas la plus populaire', () => {
    const wrong = raw.map((n, i) => ({ ...n, midi: 60 + ((i * 5) % 9) }));
    const c = consensus([
      { key: 'faux', tokens: tokens(wrong), weight: 100, length: wrong.length },
      { key: 'a', tokens: tokens(raw), weight: 1, length: raw.length },
      { key: 'b', tokens: tokens(raw.map((n) => ({ ...n, midi: n.midi - 3 }))), weight: 1, length: raw.length },
    ])!;
    expect(c.chosen).not.toBe('faux');
    expect(c.support).toHaveLength(1);
  });
});

describe('arrangement facile', () => {
  it('transpose en Do, doigte et découpe en phrases valides', () => {
    // Au clair de la lune en Sol majeur, une quarte plus haut.
    const raw = {
      title: 'Au clair',
      composer: '',
      partName: '',
      timeSignature: [4, 4] as [number, number],
      keyFifths: 1,
      mode: 'major' as const,
      tempo: 100,
      pickup: 0,
      notes: auClairDeLaLune.notes.map((n) => ({ midi: n.midi + 7, start: n.start, dur: n.dur })),
      bars: 16,
      warnings: [],
    };
    const { song, report } = arrangeEasy(raw, {
      id: 'essai',
      title: 'Essai',
      composer: 'Traditionnel',
      world: 1,
      defaultBpm: 96,
      source: { description: 'test', license: 'CC0 1.0' },
    });
    expect(report.transposition % 12 === -7 || report.transposition % 12 === 5).toBe(true);
    expect(song.notes.map((n) => n.midi % 12)).toEqual(auClairDeLaLune.notes.map((n) => n.midi % 12));
    expect(song.notes.every((n) => n.finger >= 1 && n.finger <= 5)).toBe(true);
    const check = checkSong(song, { easy: true });
    expect(check.errors).toEqual([]);
    expect(song.phrases.length).toBeGreaterThanOrEqual(4);
  });

  it('écart des doigts : 1-5 couvre plus que 3-4', () => {
    expect(maxStretch(1, 5)).toBeGreaterThan(maxStretch(3, 4));
  });
});

describe('contrôle des morceaux', () => {
  it('refuse deux notes qui se chevauchent', () => {
    const bad = { ...auClairDeLaLune, notes: [...auClairDeLaLune.notes, { ...auClairDeLaLune.notes[0]!, start: 0.5 }] };
    expect(checkSong(bad).ok).toBe(false);
  });
  it('accepte la référence', () => {
    expect(checkSong(auClairDeLaLune, { easy: true }).ok).toBe(true);
  });
});
