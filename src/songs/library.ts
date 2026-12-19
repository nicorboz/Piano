import { SongSchema, type Song } from '../core/music/song';

/** Entrée de public/songs/index.json (produit par scripts/songs/build.ts). */
export interface IndexEntry {
  id: string;
  title: string;
  composer: string;
  world: number;
  difficulty: number;
  /** « source vérifiée » : mélodie confirmée par plusieurs partitions libres indépendantes et relue note à note. */
  status: 'source vérifiée' | 'à écouter' | 'écarté';
  bars: number;
  notes: string;
}

export type Verdict = 'juste' | 'à corriger';

const BASE = `${import.meta.env.BASE_URL}songs/`;
const VERDICTS_KEY = 'piano.verdicts.v1';

export async function fetchIndex(): Promise<IndexEntry[]> {
  const r = await fetch(`${BASE}index.json`, { cache: 'no-cache' });
  if (!r.ok) throw new Error(`index ${r.status}`);
  return ((await r.json()) as IndexEntry[]).filter((e) => e.status !== 'écarté');
}

export async function fetchSong(id: string): Promise<Song> {
  const r = await fetch(`${BASE}${encodeURIComponent(id)}.json`);
  if (!r.ok) throw new Error(`morceau ${id} ${r.status}`);
  return SongSchema.parse(await r.json());
}

/** Avis du parent, gardés sur l'appareil (profil unique pour l'instant). */
export function loadVerdicts(): Record<string, Verdict> {
  try {
    const v = JSON.parse(localStorage.getItem(VERDICTS_KEY) ?? '{}') as unknown;
    return v && typeof v === 'object' ? (v as Record<string, Verdict>) : {};
  } catch {
    return {};
  }
}

export function saveVerdict(id: string, v: Verdict | null): Record<string, Verdict> {
  const all = loadVerdicts();
  if (v) all[id] = v;
  else delete all[id];
  localStorage.setItem(VERDICTS_KEY, JSON.stringify(all));
  return all;
}

/**
 * Ce que voit l'enfant : un morceau marqué « juste » par le parent, ou un morceau à source vérifiée
 * que le parent n'a pas marqué « à corriger ».
 */
export function visibleToChild(e: IndexEntry, verdicts: Record<string, Verdict>): boolean {
  const v = verdicts[e.id];
  if (v === 'juste') return true;
  if (v === 'à corriger') return false;
  return e.status === 'source vérifiée';
}
