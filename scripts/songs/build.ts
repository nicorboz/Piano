/**
 * Chaîne d'import des morceaux depuis PDMX (sous-ensemble no_license_conflict).
 *
 *   PDMX_DIR=/chemin/pdmx npx tsx scripts/songs/build.ts frere-jacques alouette …
 *
 * PDMX_DIR contient : hits.json (sortie de pdmx_search.py) et files/mxl/… (fichiers .mxl extraits).
 * Pour chaque morceau : lit toutes les partitions candidates, recoupe les mélodies entre elles,
 * garde la plus confirmée, l'arrange en version facile, la contrôle, puis écrit :
 *   public/songs/<id>.json        le morceau
 *   songs/sources/<id>.json       la provenance (fichier choisi, sources qui le confirment, licences)
 *   songs/sources/<id>.mxl        la partition source retenue (domaine public / CC0)
 *   public/songs/index.json       l'index de tous les morceaux construits
 * puis régénère MORCEAUX.md.
 */
import { DOMParser } from '@xmldom/xmldom';
import { unzipSync, strFromU8 } from 'fflate';
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { arrangeEasy } from '../../src/core/import/arrange';
import { consensus, similarity, tokens, type Candidate } from '../../src/core/import/compare';
import { mxlRootPath, parseMusicXml, type RawMelody } from '../../src/core/import/musicxml';
import { checkSong } from '../../src/core/music/validate';
import type { Song } from '../../src/core/music/song';
import { CATALOG } from '../../src/songs/catalog';
import { auClairDeLaLune } from '../../src/songs/auClairDeLaLune';

const ROOT = new URL('../../', import.meta.url).pathname;
const PDMX = process.env.PDMX_DIR;
if (!PDMX) throw new Error('PDMX_DIR manquant');

interface Hit {
  mxl: string;
  title: string;
  license: string;
  license_url: string;
  rating: string;
  n_ratings: string;
  notes: string;
  metadata: string;
}
const hits: Record<string, Hit[]> = JSON.parse(readFileSync(join(PDMX, 'hits.json'), 'utf8'));

/**
 * Relecture note à note (scripts/songs/dump.ts) comparée à la mélodie connue.
 * ok=false : mélodie fausse ou mauvais extrait, le morceau est écarté. Absent : « à écouter ».
 */
const REVIEW: Record<string, { ok: boolean; note: string }> = JSON.parse(
  readFileSync(new URL('./review.json', import.meta.url), 'utf8'),
);

export type Status = 'source vérifiée' | 'à écouter' | 'écarté';
export interface IndexEntry {
  id: string;
  title: string;
  composer: string;
  world: number;
  difficulty: number;
  status: Status;
  bars: number;
  notes: string;
}

function readMxl(path: string): RawMelody {
  const files = unzipSync(readFileSync(path));
  const parser = new DOMParser();
  const container = files['META-INF/container.xml'];
  let rootName = container ? mxlRootPath(parser.parseFromString(strFromU8(container), 'text/xml') as never) : null;
  if (!rootName || !files[rootName]) rootName = Object.keys(files).find((k) => k.endsWith('.xml') && !k.startsWith('META-INF')) ?? null;
  if (!rootName) throw new Error('Pas de MusicXML dans l’archive');
  const doc = parser.parseFromString(strFromU8(files[rootName]!), 'text/xml');
  return parseMusicXml(doc as never);
}

function build(id: string): { entry: IndexEntry; log: string } {
  const cat = CATALOG.find((c) => c.id === id);
  if (!cat) throw new Error(`Inconnu au catalogue : ${id}`);
  const list = (hits[id] ?? [])
    .map((h) => ({ h, weight: Number(h.rating || 0) * Math.log(2 + Number(h.n_ratings || 0)) }))
    .sort((a, b) => b.weight - a.weight)
    .slice(0, 40);
  const parsed: { h: Hit; raw: RawMelody; weight: number }[] = [];
  const errors: string[] = [];
  for (const { h, weight } of list) {
    const p = join(PDMX, 'files', h.mxl.replace(/^\.\//, ''));
    if (!existsSync(p)) continue;
    try {
      const raw = readMxl(p);
      const n = raw.notes.length;
      const span = n ? Math.max(...raw.notes.map((x) => x.midi)) - Math.min(...raw.notes.map((x) => x.midi)) : 99;
      if (n < 12 || n > 700 || span > 36) continue;
      parsed.push({ h, raw, weight });
    } catch (e) {
      errors.push(String((e as Error).message));
    }
  }
  const base = { id, title: cat.title, composer: cat.composer, world: cat.world };
  if (parsed.length === 0) {
    return {
      entry: { ...base, difficulty: 0, status: 'écarté', bars: 0, notes: 'Aucune source libre exploitable trouvée' },
      log: `${id} : aucune source exploitable (${(hits[id] ?? []).length} candidates)`,
    };
  }
  const cands: Candidate[] = parsed.map((p) => ({ key: p.h.mxl, tokens: tokens(p.raw.notes), weight: p.weight, length: p.raw.notes.length }));
  const cons = consensus(cands)!;
  const chosen = parsed.find((p) => p.h.mxl === cons.chosen)!;
  const sources = [chosen.h, ...cons.support.map((k) => parsed.find((p) => p.h.mxl === k)!.h)];
  const licence = (h: Hit) => (h.license === 'cc-zero' ? 'CC0 1.0' : 'Domaine public (Public Domain Mark 1.0)');

  let song: Song;
  let extra = '';
  if (id === 'au-clair-de-la-lune') {
    // Version de référence fournie par le parent ; la source PDMX sert au recoupement.
    song = auClairDeLaLune;
    const sim = Math.max(...cands.map((c) => similarity(tokens(song.notes), c.tokens)));
    extra = ` ; recoupement avec la référence : ${(sim * 100).toFixed(0)} %`;
  } else {
    const r = arrangeEasy(chosen.raw, {
      id,
      title: cat.title,
      composer: cat.composer,
      world: cat.world,
      defaultBpm: cat.bpm,
      source: {
        description: `PDMX (MuseScore), « ${chosen.h.title} »${cons.support.length ? `, confirmé par ${cons.support.length} autre(s) partition(s) indépendante(s)` : ''}`,
        url: chosen.h.license_url,
        license: licence(chosen.h),
      },
    });
    song = r.song;
    extra = ` ; transposé de ${r.report.transposition > 0 ? '+' : ''}${r.report.transposition} ; ${r.report.distinctNotes} notes différentes ; difficulté ${song.difficulty}${r.report.warnings.length ? ' ; ' + r.report.warnings.join(' ; ') : ''}`;
  }
  const check = checkSong(song, { easy: true });
  const review = REVIEW[id];
  const confirmed = id === 'au-clair-de-la-lune' ? extra.includes('100 %') : cons.support.length >= 1;
  const status: Status =
    !check.ok || review?.ok === false ? 'écarté' : confirmed && review?.ok ? 'source vérifiée' : 'à écouter';
  const bars = song.notes.length ? Math.round(Math.max(...song.notes.map((n) => n.start + n.dur)) / ((song.timeSignature[0] * 4) / song.timeSignature[1])) : 0;
  const notes = [
    cons.support.length ? `confirmé par ${cons.support.length} source(s)` : 'source unique',
    review ? `relu : ${review.note}` : 'pas encore relu',
    ...check.errors,
    ...check.warnings,
  ].join(' ; ');

  mkdirSync(join(ROOT, 'public/songs'), { recursive: true });
  mkdirSync(join(ROOT, 'songs/sources'), { recursive: true });
  if (status !== 'écarté') writeFileSync(join(ROOT, 'public/songs', `${id}.json`), JSON.stringify(song));
  writeFileSync(
    join(ROOT, 'songs/sources', `${id}.json`),
    JSON.stringify(
      {
        id,
        status,
        chosen: { file: chosen.h.mxl, title: chosen.h.title, license: chosen.h.license, license_url: chosen.h.license_url, pdmx_metadata: chosen.h.metadata },
        confirmedBy: sources.slice(1).map((h) => ({ file: h.mxl, title: h.title, license: h.license })),
        candidatesRead: parsed.length,
        check,
      },
      null,
      1,
    ),
  );
  copyFileSync(join(PDMX, 'files', chosen.h.mxl.replace(/^\.\//, '')), join(ROOT, 'songs/sources', `${id}.mxl`));
  return {
    entry: { ...base, difficulty: song.difficulty, status, bars, notes },
    log: `${id} : ${status} — ${parsed.length} lues, soutien ${cons.support.length}, « ${chosen.h.title} »${extra}${check.errors.length ? ' — ERREURS : ' + check.errors.join(' ; ') : ''}`,
  };
}

// ---------------------------------------------------------------------------

const ids = process.argv.slice(2);
const indexPath = join(ROOT, 'public/songs/index.json');
const index: IndexEntry[] = existsSync(indexPath) ? JSON.parse(readFileSync(indexPath, 'utf8')) : [];
for (const id of ids) {
  const { entry, log } = build(id);
  console.log(log);
  const i = index.findIndex((e) => e.id === id);
  if (i >= 0) index[i] = entry;
  else index.push(entry);
}
index.sort((a, b) => CATALOG.findIndex((c) => c.id === a.id) - CATALOG.findIndex((c) => c.id === b.id));
writeFileSync(indexPath, JSON.stringify(index, null, 1));

// MORCEAUX.md : statut de chaque titre du catalogue.
const lines = [
  '# Morceaux',
  '',
  'Statuts : « source vérifiée » (partition libre, mélodie confirmée par au moins une autre partition indépendante, contrôles automatiques passés,',
  'relue note à note contre la mélodie connue : `scripts/songs/review.json`), « à écouter » (source unique ou pas encore relue : visible par l’enfant',
  'seulement après « Juste » dans l’espace parents), « écarté » (mélodie fausse, contrôles échoués ou aucune source libre). Généré par `scripts/songs/build.ts`.',
  '',
  '| Monde | Morceau | Statut | Difficulté | Mesures | Remarques |',
  '|---|---|---|---|---|---|',
];
for (const c of CATALOG) {
  const e = index.find((x) => x.id === c.id);
  lines.push(`| ${c.world} | ${c.title} | ${e?.status ?? 'pas encore traité'} | ${e?.difficulty || ''} | ${e?.bars || ''} | ${e?.notes ?? ''} |`);
}
writeFileSync(join(ROOT, 'MORCEAUX.md'), lines.join('\n') + '\n');
void readdirSync;

// CREDITS.md : section « Morceaux » régénérée depuis la provenance (songs/sources/*.json).
{
  const credits = join(ROOT, 'CREDITS.md');
  const head = readFileSync(credits, 'utf8').split('\n## Morceaux')[0]!;
  const rows = [
    '## Morceaux',
    '',
    'Mélodies issues de PDMX (Long et al., 2024, Zenodo 15571083), sous-ensemble `no_license_conflict`, partitions MuseScore publiées',
    'en domaine public ou CC0. Chaque fichier source retenu est conservé dans `songs/sources/<id>.mxl` avec sa provenance (`<id>.json`).',
    'Les mélodies ont été transposées et simplifiées (une main, doigtés ajoutés) pour l’app.',
    '',
    '| Morceau | Partition source | Licence | Statut |',
    '|---|---|---|---|',
  ];
  for (const e of index.filter((x) => x.status !== 'écarté')) {
    const prov = JSON.parse(readFileSync(join(ROOT, 'songs/sources', `${e.id}.json`), 'utf8')) as {
      chosen: { title: string; license: string; license_url: string };
    };
    const lic = prov.chosen.license === 'cc-zero' ? 'CC0 1.0' : 'Domaine public';
    const src = e.id === 'au-clair-de-la-lune' ? `Référence du cahier des charges, recoupée avec « ${prov.chosen.title} »` : `« ${prov.chosen.title.replace(/\|/g, '/')} »`;
    rows.push(`| ${e.title} | ${src} | [${lic}](${prov.chosen.license_url}) | ${e.status} |`);
  }
  writeFileSync(credits, head.trimEnd() + '\n\n' + rows.join('\n') + '\n');
}
