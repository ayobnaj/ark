/**
 * @file src/lib/metadataComplete.ts
 * Client helper for user-triggered game metadata completion via `/api/metadata/search`.
 * Resolves known aliases from `FAMOUS_GAMES`, ranks results, enriches top Steam matches,
 * and merges only high-confidence missing fields without overwriting user entries.
 */
import { sanitizeUrl } from '../constants';
import { type FamousGameEntry, loadFamousGames } from './suggestions';
import type { GameRecord, ReferenceLink } from '../types';

export interface LookupResult {
  id: string;
  source: string;
  title: string;
  releaseYear: number | null;
  developer: string;
  publisher: string;
  platforms: string[];
  genres: string[];
  language: string;
  storefront: string;
  cover: string;
  background: string;
  summary: string;
  linkLabel: string;
  linkUrl: string;
  steamAppId?: string;
  needsSteamEnrich?: boolean;
}

interface MergedMetadata {
  title: string;
  releaseYear: number | null;
  developer: string;
  publisher: string;
  platforms: string[];
  genres: string[];
  language: string;
  storefront: string;
  cover: string;
  background: string;
  summary: string;
  links: ReferenceLink[];
  sources: string[];
}

interface CompleteSearchResponse {
  resolvedTitle: string;
  results: LookupResult[];
  bestMatch: LookupResult | null;
  merged: MergedMetadata | null;
  warnings: string[];
}

function normalizeTitle(input: string): string {
  return input
    .toLowerCase()
    .replace(/^(the|a|an)\s+/i, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function resolveCanonicalTitle(
  rawQuery: string,
  suggestions: FamousGameEntry[]
): { query: string; knownYear?: number; knownDeveloper?: string } {
  const trimmed = rawQuery.trim();
  const q = trimmed.toLowerCase();
  if (!q) return { query: '' };

  for (const entry of suggestions) {
    if (entry.title.toLowerCase() === q) {
      return {
        query: entry.title,
        knownYear: entry.releaseYear,
        knownDeveloper: entry.developer,
      };
    }
    if (entry.aliases?.some((a) => a.toLowerCase() === q)) {
      return {
        query: entry.title,
        knownYear: entry.releaseYear,
        knownDeveloper: entry.developer,
      };
    }
  }
  return { query: trimmed };
}

function normalizePlatformName(raw: string): string {
  const t = raw.trim();
  const lower = t.toLowerCase();
  if (lower === 'microsoft windows' || lower === 'windows' || lower === 'pc') return 'PC';
  if (lower === 'macos' || lower === 'os x' || lower === 'osx' || lower === 'mac') return 'Mac';
  if (lower === 'playstation 5' || lower === 'ps5') return 'PlayStation 5';
  if (lower === 'playstation 4' || lower === 'ps4') return 'PlayStation 4';
  if (lower === 'playstation 3' || lower === 'ps3') return 'PlayStation 3';
  if (lower === 'playstation 2' || lower === 'ps2') return 'PlayStation 2';
  if (lower === 'playstation' || lower === 'ps1' || lower === 'psx') return 'PlayStation';
  if (lower === 'nintendo switch' || lower === 'switch') return 'Nintendo Switch';
  if (lower === 'xbox series x/s' || lower === 'xbox series x and series s') {
    return 'Xbox Series X/S';
  }
  if (lower === 'xbox one') return 'Xbox One';
  if (lower === 'xbox 360') return 'Xbox 360';
  return t;
}

function dedupeStrings(values: string[], normalize?: (s: string) => string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of values) {
    const val = normalize ? normalize(raw) : raw.trim();
    if (!val) continue;
    const key = val.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(val);
  }
  return out;
}

function richnessScore(item: LookupResult): number {
  let score = 0;
  if (item.cover) score += 8;
  if (item.background) score += 5;
  if (item.summary && item.summary.length > 40) score += 6;
  if (item.publisher) score += 4;
  if (item.developer) score += 4;
  if (item.releaseYear != null) score += 4;
  if (item.genres.length > 0) score += 4;
  if (item.platforms.length > 0) score += 3;
  if (item.language) score += 2;
  return score;
}

function titleMatchScore(item: LookupResult, targetTitle: string, knownYear?: number): number {
  const targetLower = targetTitle.trim().toLowerCase();
  const itemLower = item.title.trim().toLowerCase();
  const targetNorm = normalizeTitle(targetTitle);
  const itemNorm = normalizeTitle(item.title);

  let score = 0;
  if (itemLower === targetLower) {
    score = 100;
  } else if (itemNorm && itemNorm === targetNorm) {
    score = 92;
  } else if (itemNorm.startsWith(targetNorm) || targetNorm.startsWith(itemNorm)) {
    const diff = Math.abs(itemNorm.length - targetNorm.length);
    score = Math.max(45, 78 - diff * 1.2);
  } else if (targetNorm.length >= 4 && itemNorm.includes(targetNorm)) {
    score = 52;
  } else {
    const targetTokens = new Set(targetNorm.split(' ').filter((w) => w.length > 1));
    const itemTokens = itemNorm.split(' ').filter((w) => w.length > 1);
    if (targetTokens.size > 0 && itemTokens.length > 0) {
      let overlap = 0;
      for (const tok of itemTokens) {
        if (targetTokens.has(tok)) overlap++;
      }
      const ratio = overlap / Math.max(targetTokens.size, itemTokens.length);
      score = Math.round(ratio * 65);
    }
  }

  // Penalize obvious soundtracks / demos / artbooks unless user asked for them
  if (
    !/(soundtrack|ost|demo|artbook|bundle|dlc|season pass)/i.test(targetTitle) &&
    /(soundtrack|\bost\b|\bdemo\b|artbook|digital art|season pass|starter pack)/i.test(item.title)
  ) {
    score -= 35;
  }

  if (knownYear != null && item.releaseYear != null) {
    const diff = Math.abs(item.releaseYear - knownYear);
    if (diff === 0) score += 16;
    else if (diff === 1) score += 8;
    else if (diff >= 5) score -= 18;
  }

  return score;
}

const SOURCE_PRIORITY: Record<string, number> = {
  IGDB: 6,
  RAWG: 5,
  Steam: 5,
  GOG: 4,
  MobyGames: 4,
  TheGamesDB: 3,
  PCGamingWiki: 3,
  Wikidata: 2,
  FreeToGame: 2,
  SteamGridDB: 1,
};

function mergeResults(
  ranked: Array<{ item: LookupResult; matchScore: number }>
): MergedMetadata | null {
  if (ranked.length === 0) return null;
  const topScore = ranked[0].matchScore;
  if (topScore < 50) return null;

  const usable = ranked
    .filter((r) => r.matchScore >= Math.max(60, topScore - 18))
    .map((r) => r.item);

  const byPriority = [...usable].sort(
    (a, b) => (SOURCE_PRIORITY[b.source] || 0) - (SOURCE_PRIORITY[a.source] || 0)
  );

  const pickFirst = (getter: (r: LookupResult) => string): string => {
    for (const r of byPriority) {
      const val = getter(r).trim();
      if (val) return val;
    }
    return '';
  };

  // Prefer high-resolution vertical covers (Steam library_600x900 / GOG / IGDB / RAWG)
  const coverCandidates = byPriority.map((r) => r.cover).filter(Boolean);
  const bestCover =
    coverCandidates.find((u) => u.includes('library_600x900')) ||
    coverCandidates.find((u) => u.includes('igdb.com') || u.includes('gog')) ||
    coverCandidates[0] ||
    '';

  const bgCandidates = byPriority.map((r) => r.background).filter(Boolean);
  const bestBg =
    bgCandidates.find((u) => u.includes('background_raw') || u.includes('steamstatic')) ||
    bgCandidates[0] ||
    '';

  // Prefer longest substantive summary (skip short Wikidata entity descriptions when richer text exists)
  const summaries = byPriority
    .map((r) => ({ source: r.source, text: r.summary.trim() }))
    .filter((s) => s.text.length > 0)
    .sort((a, b) => {
      const aScore = a.text.length + (a.source === 'Wikidata' ? -100 : 0);
      const bScore = b.text.length + (b.source === 'Wikidata' ? -100 : 0);
      return bScore - aScore;
    });

  const bestSummary = summaries[0]?.text || '';
  const releaseYear =
    byPriority.find((r) => r.releaseYear != null)?.releaseYear ?? null;

  const platforms = dedupeStrings(
    byPriority.flatMap((r) => r.platforms),
    normalizePlatformName
  ).slice(0, 8);

  const genres = dedupeStrings(byPriority.flatMap((r) => r.genres)).slice(0, 6);

  const links: ReferenceLink[] = [];
  const seenUrls = new Set<string>();
  for (const r of byPriority) {
    if (!r.linkUrl || !r.linkLabel) continue;
    const safe = sanitizeUrl(r.linkUrl);
    if (!safe || seenUrls.has(safe)) continue;
    seenUrls.add(safe);
    links.push({ label: r.linkLabel, url: safe });
    if (links.length >= 4) break;
  }

  return {
    title: ranked[0].item.title,
    releaseYear,
    developer: pickFirst((r) => r.developer),
    publisher: pickFirst((r) => r.publisher),
    platforms,
    genres,
    language: pickFirst((r) => r.language),
    storefront: pickFirst((r) => r.storefront),
    cover: bestCover,
    background: bestBg,
    summary: bestSummary,
    links,
    sources: dedupeStrings(usable.map((r) => r.source)),
  };
}

export async function searchAndEnrichMetadata(
  rawTitle: string,
  options?: {
    source?: string;
    knownYear?: number;
    suggestions?: FamousGameEntry[];
  }
): Promise<CompleteSearchResponse> {
  const catalog =
    options?.suggestions && options.suggestions.length > 0
      ? options.suggestions
      : await loadFamousGames();
  const resolved = resolveCanonicalTitle(rawTitle, catalog);
  const query = resolved.query || rawTitle.trim();
  const source = options?.source || 'all';
  const knownYear = options?.knownYear ?? resolved.knownYear;

  const res = await fetch(
    `/api/metadata/search?q=${encodeURIComponent(query)}&source=${encodeURIComponent(source)}`
  );
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }
  const data = (await res.json()) as {
    results?: LookupResult[];
    warnings?: string[];
  };
  const rawResults = Array.isArray(data.results) ? data.results : [];
  const warnings = Array.isArray(data.warnings) ? data.warnings : [];

  if (rawResults.length === 0) {
    return {
      resolvedTitle: query,
      results: [],
      bestMatch: null,
      merged: null,
      warnings,
    };
  }

  // Enrich the highest-scoring Steam (or Wikidata w/ Steam AppID) match automatically
  const initialRanked = rawResults
    .map((item) => ({
      item,
      matchScore: titleMatchScore(item, query, knownYear),
      richness: richnessScore(item),
    }))
    .sort((a, b) => b.matchScore - a.matchScore || b.richness - a.richness);

  const steamCandidate = initialRanked.find(
    (r) => r.item.needsSteamEnrich && r.item.steamAppId && r.matchScore >= 55
  );

  let enrichedResults = initialRanked.map((r) => r.item);
  if (steamCandidate?.item.steamAppId) {
    try {
      const detailRes = await fetch(
        `/api/metadata/steam/${encodeURIComponent(steamCandidate.item.steamAppId)}`
      );
      if (detailRes.ok) {
        const detailJson = (await detailRes.json()) as { result?: LookupResult };
        if (detailJson.result) {
          const detail = detailJson.result;
          enrichedResults = enrichedResults.map((item) =>
            item.steamAppId === steamCandidate.item.steamAppId
              ? {
                  ...item,
                  ...detail,
                  source: item.source === 'Wikidata' ? 'Wikidata' : detail.source,
                  developer: detail.developer || item.developer,
                  publisher: detail.publisher || item.publisher,
                  releaseYear: detail.releaseYear ?? item.releaseYear,
                  cover: detail.cover || item.cover,
                  background: detail.background || item.background,
                  platforms: dedupeStrings(
                    [...item.platforms, ...detail.platforms],
                    normalizePlatformName
                  ),
                  genres: dedupeStrings([...item.genres, ...detail.genres]),
                  needsSteamEnrich: false,
                }
              : item
          );
          if (!enrichedResults.some((i) => i.source === 'Steam' && i.steamAppId === detail.steamAppId)) {
            enrichedResults.unshift(detail);
          }
        }
      }
    } catch {
      // Keep base results if Steam enrichment fails
    }
  }

  const finalRanked = enrichedResults
    .map((item) => ({
      item,
      matchScore: titleMatchScore(item, query, knownYear),
      richness: richnessScore(item),
    }))
    .sort((a, b) => b.matchScore - a.matchScore || b.richness - a.richness);

  const merged = mergeResults(finalRanked);

  return {
    resolvedTitle: query,
    results: finalRanked.map((r) => r.item),
    bestMatch: finalRanked[0]?.item ?? null,
    merged,
    warnings,
  };
}

export function buildGameFillPatch(
  game: GameRecord,
  merged: MergedMetadata,
  overwrite = false
): { patch: Partial<GameRecord>; filledFields: string[] } {
  const patch: Partial<GameRecord> = {};
  const filledFields: string[] = [];

  if (merged.cover && (overwrite || !game.cover)) {
    patch.cover = merged.cover;
    filledFields.push('cover');
  }
  if (merged.background && (overwrite || !game.background)) {
    patch.background = merged.background;
    filledFields.push('background');
  }
  if (merged.releaseYear != null && (overwrite || game.releaseYear == null)) {
    patch.releaseYear = merged.releaseYear;
    filledFields.push('year');
  }
  if (merged.developer && (overwrite || !game.developer?.trim())) {
    patch.developer = merged.developer;
    filledFields.push('developer');
  }
  if (merged.publisher && (overwrite || !game.publisher?.trim())) {
    patch.publisher = merged.publisher;
    filledFields.push('publisher');
  }
  if (merged.genres.length > 0 && (overwrite || !game.genres || game.genres.length === 0)) {
    patch.genres = merged.genres;
    filledFields.push('genres');
  }
  if (
    merged.platforms.length > 0 &&
    (overwrite || !game.platforms || game.platforms.length === 0)
  ) {
    patch.platforms = merged.platforms;
    filledFields.push('platforms');
  }
  if (merged.language && (overwrite || !game.language?.trim())) {
    patch.language = merged.language;
    filledFields.push('language');
  }
  if (merged.storefront && (overwrite || !game.storefront?.trim())) {
    patch.storefront = merged.storefront;
    filledFields.push('storefront');
  }
  if (merged.summary && (overwrite || !game.notes?.trim())) {
    patch.notes = merged.summary;
    filledFields.push('summary');
  }
  if (merged.links.length > 0) {
    const existingUrls = new Set((game.links || []).map((l) => l.url));
    const additions = merged.links.filter((l) => !existingUrls.has(l.url));
    if (additions.length > 0 && (overwrite || !game.links || game.links.length === 0)) {
      patch.links = overwrite ? merged.links : [...(game.links || []), ...additions];
      filledFields.push('links');
    }
  }

  return { patch, filledFields };
}
