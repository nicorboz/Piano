/**
 * Lecture d'une partition MusicXML (texte déjà décompressé) → mélodie brute, en noires.
 * Fonctionne avec n'importe quel DOM (DOMParser du navigateur ou @xmldom/xmldom dans les scripts).
 *
 * Ce qui est géré : divisions, mesure, armure, tempo, anacrouse, reprises (avec 1re/2e fois),
 * D.C. / D.S. al Fine / al Coda, liaisons de prolongation, accords (on garde la note du haut),
 * choix de la portée et de la voix de la mélodie. Les petites notes (grace) sont ignorées.
 */

/** Sous-ensemble minimal du DOM, commun au navigateur et à xmldom. */
export interface XElement {
  nodeName: string;
  nodeType: number;
  textContent: string | null;
  childNodes: ArrayLike<XElement>;
  getAttribute(name: string): string | null;
}

export interface RawNote {
  midi: number;
  /** Début en noires depuis le début (reprises dépliées, anacrouse complétée). */
  start: number;
  dur: number;
}

export interface RawMelody {
  title: string;
  composer: string;
  partName: string;
  /** Chiffrage [numérateur, dénominateur]. */
  timeSignature: [number, number];
  keyFifths: number;
  mode: 'major' | 'minor';
  tempo: number | null;
  /** Durée de l'anacrouse en noires (0 si aucune) : elle a été complétée par un silence au début. */
  pickup: number;
  notes: RawNote[];
  /** Nombre de mesures après dépliage. */
  bars: number;
  warnings: string[];
}

const STEP: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

function kids(el: XElement, name?: string): XElement[] {
  const out: XElement[] = [];
  const cn = el.childNodes;
  for (let i = 0; i < cn.length; i++) {
    const c = cn[i]!;
    if (c.nodeType === 1 && (!name || c.nodeName === name)) out.push(c);
  }
  return out;
}
function kid(el: XElement, name: string): XElement | undefined {
  return kids(el, name)[0];
}
function text(el: XElement | undefined, name?: string): string | null {
  const e = name && el ? kid(el, name) : el;
  return e?.textContent?.trim() ?? null;
}
function num(el: XElement | undefined, name: string): number | null {
  const t = text(el, name);
  return t === null || t === '' ? null : Number(t);
}
function descendants(el: XElement, name: string, out: XElement[] = []): XElement[] {
  for (const c of kids(el)) {
    if (c.nodeName === name) out.push(c);
    descendants(c, name, out);
  }
  return out;
}

interface MeasureData {
  /** Notes de la voix choisie, positions relatives au début de la mesure (noires). */
  notes: { midi: number; pos: number; dur: number; tieStart: boolean; tieStop: boolean; chord: boolean }[];
  length: number;
  nominal: number;
  forwardRepeat: boolean;
  backwardRepeat: number; // 0 = aucune, sinon nombre de passages
  endings: number[] | null;
  segno: boolean;
  coda: boolean;
  fine: boolean;
  dacapo: boolean;
  dalsegno: boolean;
  tocoda: boolean;
  hasLyrics: boolean;
}

interface PartParse {
  name: string;
  measures: MeasureData[];
  time: [number, number];
  fifths: number;
  mode: 'major' | 'minor';
  tempo: number | null;
  lyrics: number;
  noteCount: number;
}

function parsePart(part: XElement, name: string, staff: string, voice: string | null): PartParse {
  let divisions = 1;
  let time: [number, number] | null = null;
  let fifths: number | null = null;
  let mode: 'major' | 'minor' = 'major';
  let tempo: number | null = null;
  let lyrics = 0;
  let noteCount = 0;
  const measures: MeasureData[] = [];
  let curTime: [number, number] = [4, 4];
  let endingActive: number[] | null = null;

  for (const m of kids(part, 'measure')) {
    const md: MeasureData = {
      notes: [],
      length: 0,
      nominal: (curTime[0] * 4) / curTime[1],
      forwardRepeat: false,
      backwardRepeat: 0,
      endings: endingActive,
      segno: false,
      coda: false,
      fine: false,
      dacapo: false,
      dalsegno: false,
      tocoda: false,
      hasLyrics: false,
    };
    let pos = 0;
    let maxPos = 0;
    for (const el of kids(m)) {
      switch (el.nodeName) {
        case 'attributes': {
          const d = num(el, 'divisions');
          if (d) divisions = d;
          const t = kid(el, 'time');
          if (t) {
            const beats = num(t, 'beats');
            const bt = num(t, 'beat-type');
            if (beats && bt) {
              curTime = [beats, bt];
              if (!time) time = curTime;
              md.nominal = (beats * 4) / bt;
            }
          }
          const k = kid(el, 'key');
          if (k && fifths === null) {
            fifths = num(k, 'fifths') ?? 0;
            if (text(k, 'mode') === 'minor') mode = 'minor';
          }
          break;
        }
        case 'direction':
        case 'sound': {
          const sounds = el.nodeName === 'sound' ? [el] : descendants(el, 'sound');
          for (const s of sounds) {
            const tp = s.getAttribute('tempo');
            if (tp && tempo === null) tempo = Number(tp);
            if (s.getAttribute('segno')) md.segno = true;
            if (s.getAttribute('coda')) md.coda = true;
            if (s.getAttribute('fine')) md.fine = true;
            if (s.getAttribute('dacapo') === 'yes') md.dacapo = true;
            if (s.getAttribute('dalsegno')) md.dalsegno = true;
            if (s.getAttribute('tocoda')) md.tocoda = true;
          }
          if (el.nodeName === 'direction') {
            if (descendants(el, 'segno').length) md.segno = true;
            if (descendants(el, 'coda').length) md.coda = true;
            const pm = descendants(el, 'per-minute')[0];
            const bu = text(descendants(el, 'beat-unit')[0]);
            if (pm && tempo === null) {
              const v = Number(text(pm));
              const factor = bu === 'half' ? 2 : bu === 'eighth' ? 0.5 : 1;
              if (v > 0) tempo = v * factor * (descendants(el, 'beat-unit-dot').length ? 1.5 : 1);
            }
          }
          break;
        }
        case 'barline': {
          const rep = kid(el, 'repeat');
          if (rep) {
            if (rep.getAttribute('direction') === 'forward') md.forwardRepeat = true;
            else md.backwardRepeat = Number(rep.getAttribute('times') ?? 2) || 2;
          }
          const en = kid(el, 'ending');
          if (en) {
            const type = en.getAttribute('type');
            const nums = (en.getAttribute('number') ?? '1')
              .split(/[,\s]+/)
              .map(Number)
              .filter((x) => x > 0);
            if (type === 'start') {
              endingActive = nums;
              md.endings = nums;
            } else {
              md.endings = md.endings ?? nums;
              endingActive = null;
            }
          }
          for (const s of kids(el, 'sound')) {
            if (s.getAttribute('fine')) md.fine = true;
            if (s.getAttribute('dacapo') === 'yes') md.dacapo = true;
            if (s.getAttribute('dalsegno')) md.dalsegno = true;
          }
          break;
        }
        case 'backup':
          pos -= (num(el, 'duration') ?? 0) / divisions;
          break;
        case 'forward':
          pos += (num(el, 'duration') ?? 0) / divisions;
          maxPos = Math.max(maxPos, pos);
          break;
        case 'note': {
          if (kid(el, 'grace') || kid(el, 'cue')) break;
          const dur = (num(el, 'duration') ?? 0) / divisions;
          const isChord = !!kid(el, 'chord');
          const nStaff = text(el, 'staff') ?? '1';
          const nVoice = text(el, 'voice') ?? '1';
          const start = isChord ? pos - dur : pos;
          const mine = nStaff === staff && (voice === null || nVoice === voice);
          if (mine && kid(el, 'lyric')) {
            lyrics++;
            md.hasLyrics = true;
          }
          const pitch = kid(el, 'pitch');
          if (mine && pitch && !kid(el, 'rest')) {
            const step = text(pitch, 'step') ?? 'C';
            const midi = (Number(text(pitch, 'octave') ?? 4) + 1) * 12 + (STEP[step] ?? 0) + Number(text(pitch, 'alter') ?? 0);
            const ties = kids(el, 'tie').map((t) => t.getAttribute('type'));
            md.notes.push({
              midi: Math.round(midi),
              pos: start,
              dur,
              tieStart: ties.includes('start'),
              tieStop: ties.includes('stop'),
              chord: isChord,
            });
            noteCount++;
          }
          if (!isChord) {
            pos += dur;
            maxPos = Math.max(maxPos, pos);
          }
          break;
        }
      }
    }
    md.length = maxPos > 0 ? maxPos : md.nominal;
    measures.push(md);
  }
  return { name, measures, time: time ?? [4, 4], fifths: fifths ?? 0, mode, tempo, lyrics, noteCount };
}

/** Ordre de lecture des mesures : reprises, 1re/2e fois, D.C. / D.S. al Fine / al Coda. */
export function playbackOrder(ms: Pick<MeasureData, 'forwardRepeat' | 'backwardRepeat' | 'endings' | 'segno' | 'coda' | 'fine' | 'dacapo' | 'dalsegno' | 'tocoda'>[]): number[] {
  const order: number[] = [];
  let i = 0;
  let start = 0;
  let pass = 1;
  const doneRepeats = new Set<number>();
  let jumped = false; // après D.C. / D.S. : plus de reprises, on s'arrête au Fine, saut à la Coda
  const usedJump = new Set<number>();
  let guard = 0;
  while (i < ms.length && guard++ < 10_000) {
    const m = ms[i]!;
    if (m.forwardRepeat && !jumped && i !== start) {
      start = i;
      pass = 1;
    }
    if (m.endings && !m.endings.includes(jumped ? Math.max(...m.endings) : pass)) {
      // Pas la bonne fois : on saute cette mesure. Après un saut, on prend la dernière fois.
      i++;
      continue;
    }
    if (!m.endings && pass > 1 && doneRepeats.size && !m.backwardRepeat) {
      // Sortie de la zone des « fois » : on remet le compteur.
      const prev = ms[i - 1];
      if (prev?.endings) pass = 1;
    }
    order.push(i);
    if (jumped && m.fine) break;
    if (jumped && m.tocoda) {
      const c = ms.findIndex((x, k) => k > i && x.coda);
      if (c >= 0) {
        i = c;
        continue;
      }
    }
    if (m.backwardRepeat && !jumped && !doneRepeats.has(i)) {
      if (pass < m.backwardRepeat) {
        pass++;
        i = start;
        continue;
      }
      doneRepeats.add(i);
      if (!m.endings) pass = 1;
    }
    if ((m.dacapo || m.dalsegno) && !usedJump.has(i)) {
      usedJump.add(i);
      jumped = true;
      pass = 1;
      if (m.dacapo) i = 0;
      else i = Math.max(0, ms.findIndex((x) => x.segno));
      continue;
    }
    i++;
  }
  return order;
}

function readMelody(p: PartParse, title: string, composer: string): RawMelody {
  const warnings: string[] = [];
  const order = playbackOrder(p.measures);
  const nominal = (p.time[0] * 4) / p.time[1];
  const first = p.measures[0];
  // Anacrouse : première mesure plus courte que prévu.
  const pickup = first && first.length < nominal - 1e-6 ? first.length : 0;
  const offset = pickup > 0 ? nominal - pickup : 0;
  const notes: RawNote[] = [];
  let t = offset;
  const open = new Map<number, RawNote>(); // liaisons ouvertes par hauteur
  for (const idx of order) {
    const m = p.measures[idx]!;
    // Accords : on garde la note la plus haute à chaque instant.
    const top = new Map<number, (typeof m.notes)[number]>();
    for (const n of m.notes) {
      const k = Math.round(n.pos * 1e6);
      const cur = top.get(k);
      if (!cur || n.midi > cur.midi) top.set(k, n);
    }
    const sorted = [...top.values()].sort((a, b) => a.pos - b.pos);
    for (const n of sorted) {
      const start = t + n.pos;
      const prev = open.get(n.midi);
      if (n.tieStop && prev && Math.abs(prev.start + prev.dur - start) < 1e-6) {
        prev.dur += n.dur;
        if (!n.tieStart) open.delete(n.midi);
        continue;
      }
      const note: RawNote = { midi: n.midi, start, dur: n.dur };
      notes.push(note);
      open.clear();
      if (n.tieStart) open.set(n.midi, note);
    }
    // Mesure incomplète en fin de reprise : on garde sa vraie longueur.
    t += idx === 0 && pickup > 0 ? m.length : Math.max(m.length, 0);
  }
  // Notes qui se chevauchent dans la voix (rare, erreurs de saisie) : on coupe la précédente.
  notes.sort((a, b) => a.start - b.start);
  for (let i = 1; i < notes.length; i++) {
    const a = notes[i - 1]!;
    const b = notes[i]!;
    if (a.start + a.dur > b.start + 1e-6) {
      a.dur = b.start - a.start;
      if (a.dur <= 0) warnings.push('Notes superposées dans la mélodie');
    }
  }
  const melody = notes.filter((n) => n.dur > 1e-6);
  const end = t;
  return {
    title,
    composer,
    partName: p.name,
    timeSignature: p.time,
    keyFifths: p.fifths,
    mode: p.mode,
    tempo: p.tempo,
    pickup,
    notes: melody,
    bars: Math.round((end / nominal) * 1000) / 1000,
    warnings,
  };
}

/**
 * Extrait la mélodie d'un document MusicXML (score-partwise).
 * Choix de la partie : celle qui porte des paroles, sinon la première qui contient des notes.
 */
export function parseMusicXml(doc: { documentElement: XElement }): RawMelody {
  const root = doc.documentElement;
  if (root.nodeName !== 'score-partwise') throw new Error('Format non pris en charge (score-partwise attendu)');
  const title =
    text(descendants(root, 'work-title')[0]) ?? text(descendants(root, 'movement-title')[0]) ?? 'Sans titre';
  const composer =
    descendants(root, 'creator').find((c) => c.getAttribute('type') === 'composer')?.textContent?.trim() ?? '';
  const names = new Map<string, string>();
  for (const sp of descendants(root, 'score-part')) names.set(sp.getAttribute('id') ?? '', text(sp, 'part-name') ?? '');

  const candidates: PartParse[] = [];
  for (const part of kids(root, 'part')) {
    const name = names.get(part.getAttribute('id') ?? '') ?? '';
    // Voix la plus fréquente sur la portée 1.
    const counts = new Map<string, number>();
    for (const n of descendants(part, 'note')) {
      if ((text(n, 'staff') ?? '1') !== '1' || kid(n, 'rest')) continue;
      const v = text(n, 'voice') ?? '1';
      counts.set(v, (counts.get(v) ?? 0) + 1);
    }
    const voice = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
    const pp = parsePart(part, name, '1', voice);
    if (pp.noteCount > 0) candidates.push(pp);
  }
  if (candidates.length === 0) throw new Error('Aucune note dans la partition');
  const melodic = /voi(ce|x)|chant|melod|sopran|lead|vocal|singer/i;
  const best =
    candidates.find((c) => c.lyrics > 0) ?? candidates.find((c) => melodic.test(c.name)) ?? candidates[0]!;
  return readMelody(best, title, composer);
}

/** Lit le fichier racine d'une archive .mxl déjà décompressée. */
export function mxlRootPath(containerXml: { documentElement: XElement }): string | null {
  const rf = descendants(containerXml.documentElement, 'rootfile')[0];
  return rf?.getAttribute('full-path') ?? null;
}
