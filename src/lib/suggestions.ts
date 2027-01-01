/**
 * @file src/lib/suggestions.ts
 * Lightweight entry point for the offline game suggestion catalog.
 * Lazily imports `src/data/famousGames.ts` so the 5,000+ title catalog stays out
 * of the initial JS bundle and loads only when Suggestions or the game form opens.
 */
export interface FamousGameEntry {
  title: string;
  developer: string;
  releaseYear: number;
  aliases?: string[];
}

const CUSTOM_SUGGESTIONS_KEY = 'ga-custom-suggestions-v1';

let cachedCatalog: FamousGameEntry[] | null = null;
let loadingPromise: Promise<FamousGameEntry[]> | null = null;

export function getCachedFamousGames(): FamousGameEntry[] {
  return cachedCatalog ?? [];
}

export async function loadFamousGames(): Promise<FamousGameEntry[]> {
  if (cachedCatalog) return cachedCatalog;
  if (!loadingPromise) {
    loadingPromise = import('../data/famousGames')
      .then((mod) => {
        cachedCatalog = mod.FAMOUS_GAMES;
        return cachedCatalog;
      })
      .catch(() => {
        loadingPromise = null;
        return [];
      });
  }
  return loadingPromise;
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
