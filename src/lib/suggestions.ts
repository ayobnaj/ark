/**
 * @file src/lib/suggestions.ts
 * Lightweight entry points for the separate offline Game and DLC suggestion catalogs.
 * Lazily imports `src/data/famousGames.ts` and `src/data/famousDlcs.ts` so both stay out
 * of the initial JS bundle and load only when needed.
 */
import type { DlcType } from '../types';

export interface FamousGameEntry {
  title: string;
  developer: string;
  releaseYear: number;
  aliases?: string[];
}

export interface FamousDlcEntry {
  title: string;
  parentGame: string;
  developer: string;
  releaseYear: number;
  type: DlcType;
  aliases?: string[];
}

export interface FamousFranchiseEntry {
  name: string;
  games: FamousGameEntry[];
  yearFrom: number;
  yearTo: number;
}

const CUSTOM_SUGGESTIONS_KEY = 'ga-custom-suggestions-v1';
const CUSTOM_DLC_SUGGESTIONS_KEY = 'ga-custom-dlc-suggestions-v1';

const VALID_DLC_TYPES = new Set<DlcType>(['DLC', 'Expansion', 'Season Pass', 'Edition']);

let cachedGamesCatalog: FamousGameEntry[] | null = null;
let loadingGamesPromise: Promise<FamousGameEntry[]> | null = null;

let cachedDlcsCatalog: FamousDlcEntry[] | null = null;
let loadingDlcsPromise: Promise<FamousDlcEntry[]> | null = null;

export function getCachedFamousGames(): FamousGameEntry[] {
  return cachedGamesCatalog ?? [];
}

export async function loadFamousGames(): Promise<FamousGameEntry[]> {
  if (cachedGamesCatalog) return cachedGamesCatalog;
  if (!loadingGamesPromise) {
    loadingGamesPromise = import('../data/famousGames')
      .then((mod) => {
        cachedGamesCatalog = mod.FAMOUS_GAMES;
        return cachedGamesCatalog;
      })
      .catch(() => {
        loadingGamesPromise = null;
        return [];
      });
  }
  return loadingGamesPromise;
}

export function getCachedFamousDlcs(): FamousDlcEntry[] {
  return cachedDlcsCatalog ?? [];
}

export async function loadFamousDlcs(): Promise<FamousDlcEntry[]> {
  if (cachedDlcsCatalog) return cachedDlcsCatalog;
  if (!loadingDlcsPromise) {
    loadingDlcsPromise = import('../data/famousDlcs')
      .then((mod) => {
        cachedDlcsCatalog = mod.FAMOUS_DLCS;
        return cachedDlcsCatalog;
      })
      .catch(() => {
        loadingDlcsPromise = null;
        return [];
      });
  }
  return loadingDlcsPromise;
}

export function loadCustomSuggestions(): FamousGameEntry[] {
  try {
    const raw = localStorage.getItem(CUSTOM_SUGGESTIONS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is FamousGameEntry =>
          item &&
          typeof item.title === 'string' &&
          item.title.trim().length > 0 &&
          typeof item.developer === 'string' &&
          typeof item.releaseYear === 'number' &&
          Number.isFinite(item.releaseYear)
      )
      .map((item) => {
        const aliases = Array.isArray(item.aliases)
          ? item.aliases
              .filter((a): a is string => typeof a === 'string' && a.trim().length > 0)
              .map((a) => a.trim())
          : undefined;
        return {
          title: item.title.trim(),
          developer: item.developer.trim(),
          releaseYear: Math.round(item.releaseYear),
          ...(aliases && aliases.length > 0 ? { aliases } : {}),
        };
      });
  } catch {
    return [];
  }
}

export function saveCustomSuggestions(entries: FamousGameEntry[]): void {
  try {
    localStorage.setItem(CUSTOM_SUGGESTIONS_KEY, JSON.stringify(entries));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadCustomDlcSuggestions(): FamousDlcEntry[] {
  try {
    const raw = localStorage.getItem(CUSTOM_DLC_SUGGESTIONS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is FamousDlcEntry =>
          item &&
          typeof item.title === 'string' &&
          item.title.trim().length > 0 &&
          typeof item.parentGame === 'string' &&
          item.parentGame.trim().length > 0 &&
          typeof item.developer === 'string' &&
          typeof item.releaseYear === 'number' &&
          Number.isFinite(item.releaseYear)
      )
      .map((item) => {
        const aliases = Array.isArray(item.aliases)
          ? item.aliases
              .filter((a): a is string => typeof a === 'string' && a.trim().length > 0)
              .map((a) => a.trim())
          : undefined;
        const type: DlcType = VALID_DLC_TYPES.has(item.type) ? item.type : 'DLC';
        return {
          title: item.title.trim(),
          parentGame: item.parentGame.trim(),
          developer: item.developer.trim(),
          releaseYear: Math.round(item.releaseYear),
          type,
          ...(aliases && aliases.length > 0 ? { aliases } : {}),
        };
      });
  } catch {
    return [];
  }
}

export function saveCustomDlcSuggestions(entries: FamousDlcEntry[]): void {
  try {
    localStorage.setItem(CUSTOM_DLC_SUGGESTIONS_KEY, JSON.stringify(entries));
  } catch {
    // Ignore storage quota errors
  }
}

function extractBaseFranchiseName(title: string): string {
  let s = title.trim();
  s = s.replace(/\s*\(\d{4}\)\s*$/, '');
  const colonIdx = s.indexOf(':');
  if (colonIdx > 0) s = s.slice(0, colonIdx).trim();
  const dashIdx = s.indexOf(' - ');
  if (dashIdx > 0) s = s.slice(0, dashIdx).trim();
  s = s.replace(/\s+(?:Part|Episode|Chapter|Vol\.?|Volume)\s+(?:[IVXLC]+|\d+)$/i, '');
  s = s.replace(
    /\s+(?:XX|XIX|XVIII|XVII|XVI|XV|XIV|XIII|XII|XI|X|IX|VIII|VII|VI|V|IV|III|II|I|\d{1,4})$/,
    ''
  );
  return s.trim();
}

function normalizeMatchKey(text: string): string {
  return text.trim().toLowerCase().replace(/\s+/g, ' ');
}

/**
 * Derives franchise collections purely from the existing game suggestions catalog.
 * No new game entries are invented or added.
 */
export function buildFranchiseSuggestions(
  catalog: FamousGameEntry[]
): FamousFranchiseEntry[] {
  const initial = new Map<string, { name: string; games: FamousGameEntry[] }>();
  for (const entry of catalog) {
    const base = extractBaseFranchiseName(entry.title);
    if (!base || base.length < 3 || /^\d+$/.test(base)) continue;
    const key = normalizeMatchKey(base);
    let bucket = initial.get(key);
    if (!bucket) {
      bucket = { name: base, games: [] };
      initial.set(key, bucket);
    }
    bucket.games.push(entry);
  }

  const seeds = [...initial.entries()]
    .filter(([, bucket]) => bucket.games.length >= 2)
    .map(([key, bucket]) => ({ key, name: bucket.name }))
    .sort((a, b) => b.name.length - a.name.length);

  const seedKeys = new Set(seeds.map((s) => s.key));
  const seedMap = new Map<string, { name: string; games: FamousGameEntry[] }>();
  for (const s of seeds) {
    const existing = initial.get(s.key);
    if (existing) {
      seedMap.set(s.key, { name: existing.name, games: [...existing.games] });
    }
  }

  // Attach remaining single-entry games that clearly start with an established franchise name
  for (const [key, bucket] of initial.entries()) {
    if (seedKeys.has(key)) continue;
    for (const entry of bucket.games) {
      const lowerTitle = entry.title.trim().toLowerCase();
      for (const s of seeds) {
        if (s.name.length < 5) continue;
        const prefix = `${s.name.toLowerCase()} `;
        if (lowerTitle.startsWith(prefix)) {
          seedMap.get(s.key)?.games.push(entry);
          break;
        }
      }
    }
  }

  const out: FamousFranchiseEntry[] = [];
  for (const bucket of seedMap.values()) {
    const seenTitles = new Set<string>();
    const deduped: FamousGameEntry[] = [];
    for (const g of bucket.games) {
      const tk = normalizeMatchKey(g.title);
      if (!tk || seenTitles.has(tk)) continue;
      seenTitles.add(tk);
      deduped.push(g);
    }
    if (deduped.length < 2) continue;
    deduped.sort(
      (a, b) => a.releaseYear - b.releaseYear || a.title.localeCompare(b.title)
    );
    const years = deduped
      .map((g) => g.releaseYear)
      .filter((y) => Number.isFinite(y) && y > 0);
    const yearFrom = years.length > 0 ? Math.min(...years) : 0;
    const yearTo = years.length > 0 ? Math.max(...years) : 0;
    out.push({
      name: bucket.name,
      games: deduped,
      yearFrom,
      yearTo,
    });
  }

  out.sort((a, b) => b.games.length - a.games.length || a.name.localeCompare(b.name));
  return out;
}
