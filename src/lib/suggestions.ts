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
