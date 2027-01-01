/**
 * @file server.ts
 * Optional Express host + server-side metadata lookup proxy for Game Archive.
 *
 * Notes for developers & AI assistants:
 * - No-key connectors (Steam/CheapShark, GOG, PCGamingWiki, FreeToGame, Wikidata) work directly
 *   via `/api/metadata/search` only when manually requested by the user (opt-in plugin).
 * - Key-based connectors (RAWG, IGDB, TheGamesDB, MobyGames, SteamGridDB) activate only if their
 *   env vars exist on the server; never expose API keys to the client bundle.
 * - In dev, `/@vite/client` is patched to disable HMR WebSocket retries since HMR is disabled.
 * - Production builds serve `dist/` directly (`"start": "node server.ts"`).
 */
import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';
const USER_AGENT = 'GameArchiveLocal/1.0 (Manual Offline-First Catalog)';

export interface LookupResult {
  id: string;
  source:
    | 'Steam'
    | 'GOG'
    | 'PCGamingWiki'
    | 'FreeToGame'
    | 'Wikidata'
    | 'RAWG'
    | 'IGDB'
    | 'TheGamesDB'
    | 'MobyGames'
    | 'SteamGridDB';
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

function parseYear(input: unknown): number | null {
  if (typeof input === 'number' && Number.isFinite(input) && input >= 1950 && input <= 2100) {
    return Math.round(input);
  }
  if (typeof input === 'string') {
    const match = input.match(/\b(19[5-9]\d|20\d{2})\b/);
    if (match) return Number(match[1]);
  }
  return null;
}

function cleanText(input: unknown): string {
  if (typeof input !== 'string') return '';
  return input
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function safeHttpsUrl(input: unknown): string {
  if (typeof input !== 'string') return '';
  const trimmed = input.trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' ? parsed.toString() : '';
  } catch {
    return '';
  }
}

async function fetchJson(url: string): Promise<unknown> {
  const res = await fetch(url, {
    headers: {
      'User-Agent': USER_AGENT,
      Accept: 'application/json',
    },
    signal: AbortSignal.timeout(7500),
  });
  if (!res.ok) {
    throw new Error(`Upstream ${res.status}`);
  }
  return res.json();
}

// Simple in-memory cache for FreeToGame full catalog (avoids refetching every search)
let f2gCache: { fetchedAt: number; items: Record<string, unknown>[] } | null = null;

async function searchCheapSharkSteam(query: string): Promise<LookupResult[]> {
  const url = `https://www.cheapshark.com/api/1.0/games?title=${encodeURIComponent(query)}&limit=8`;
  const data = await fetchJson(url);
  if (!Array.isArray(data)) return [];
  const results: LookupResult[] = [];
  const seen = new Set<string>();

  for (const row of data) {
    if (!row || typeof row !== 'object') continue;
    const item = row as Record<string, unknown>;
    const steamAppId = typeof item.steamAppID === 'string' && /^\d+$/.test(item.steamAppID)
      ? item.steamAppID
      : '';
    const title = cleanText(item.external);
    if (!title) continue;
    const dedupeKey = steamAppId || title.toLowerCase();
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);

    results.push({
      id: steamAppId ? `steam-${steamAppId}` : `cs-${String(item.gameID || title)}`,
      source: 'Steam',
      title,
      releaseYear: null,
      developer: '',
      publisher: '',
      platforms: ['PC'],
      genres: [],
      language: '',
      storefront: steamAppId ? 'Steam' : '',
      cover: steamAppId
        ? `https://cdn.cloudflare.steamstatic.com/steam/apps/${steamAppId}/library_600x900.jpg`
        : typeof item.thumb === 'string'
          ? item.thumb
          : '',
      background: steamAppId
        ? `https://cdn.cloudflare.steamstatic.com/steam/apps/${steamAppId}/header.jpg`
        : '',
      summary: '',
      linkLabel: steamAppId ? 'Steam Store' : '',
      linkUrl: steamAppId ? `https://store.steampowered.com/app/${steamAppId}/` : '',
      steamAppId: steamAppId || undefined,
      needsSteamEnrich: Boolean(steamAppId),
    });
  }
  return results.slice(0, 6);
}

async function searchGog(query: string): Promise<LookupResult[]> {
  const url = `https://catalog.gog.com/v1/catalog?productType=in:game&limit=6&query=${encodeURIComponent(query)}`;
  const data = await fetchJson(url);
  if (!data || typeof data !== 'object') return [];
  const products = (data as Record<string, unknown>).products;
  if (!Array.isArray(products)) return [];

  const results: LookupResult[] = [];
  for (const raw of products) {
    if (!raw || typeof raw !== 'object') continue;
    const p = raw as Record<string, unknown>;
    const title = cleanText(p.title);
    if (!title) continue;

    const devs = Array.isArray(p.developers) ? p.developers.map(cleanText).filter(Boolean) : [];
    const pubs = Array.isArray(p.publishers) ? p.publishers.map(cleanText).filter(Boolean) : [];
    const genres = Array.isArray(p.genres)
      ? p.genres
          .map((g) => (g && typeof g === 'object' ? cleanText((g as Record<string, unknown>).name) : ''))
          .filter(Boolean)
      : [];
    const osList = Array.isArray(p.operatingSystems)
      ? p.operatingSystems.map((o) => String(o).toLowerCase())
      : [];
    const platforms: string[] = [];
    if (osList.includes('windows')) platforms.push('PC');
    if (osList.includes('osx') || osList.includes('mac')) platforms.push('Mac');
    if (osList.includes('linux')) platforms.push('Linux');
    if (platforms.length === 0) platforms.push('PC');

    const coverVertical = typeof p.coverVertical === 'string' ? p.coverVertical : '';
    const coverHorizontal = typeof p.coverHorizontal === 'string' ? p.coverHorizontal : '';
    const storeLink = typeof p.storeLink === 'string' && p.storeLink.startsWith('https://')
      ? p.storeLink
      : '';

    results.push({
      id: `gog-${String(p.id || title)}`,
      source: 'GOG',
      title,
      releaseYear: parseYear(p.releaseDate),
      developer: devs.join(', '),
      publisher: pubs.join(', '),
      platforms,
      genres,
      language: '',
      storefront: 'GOG',
      cover: coverVertical || coverHorizontal,
      background: coverHorizontal,
      summary: '',
      linkLabel: storeLink ? 'GOG Store' : '',
      linkUrl: storeLink,
    });
  }
  return results.slice(0, 5);
}

async function searchFreeToGame(query: string): Promise<LookupResult[]> {
  const now = Date.now();
  if (!f2gCache || now - f2gCache.fetchedAt > 10 * 60 * 1000) {
    const data = await fetchJson('https://www.freetogame.com/api/games');
    if (Array.isArray(data)) {
      f2gCache = { fetchedAt: now, items: data as Record<string, unknown>[] };
    }
  }
  if (!f2gCache) return [];

  const q = query.toLowerCase();
  return f2gCache.items
    .filter((item) => cleanText(item.title).toLowerCase().includes(q))
    .slice(0, 4)
    .map((item) => {
      const platRaw = cleanText(item.platform).toLowerCase();
      const platforms: string[] = [];
      if (platRaw.includes('pc') || platRaw.includes('windows') || platRaw.includes('browser')) {
        platforms.push('PC');
      }
      const genre = cleanText(item.genre);
      const url = typeof item.game_url === 'string' && item.game_url.startsWith('https://')
        ? item.game_url
        : '';
      return {
        id: `f2g-${String(item.id || item.title)}`,
        source: 'FreeToGame' as const,
        title: cleanText(item.title),
        releaseYear: parseYear(item.release_date),
        developer: cleanText(item.developer),
        publisher: cleanText(item.publisher),
        platforms: platforms.length ? platforms : ['PC'],
        genres: genre ? [genre] : [],
        language: '',
        storefront: '',
        cover: '',
        background: typeof item.thumbnail === 'string' ? item.thumbnail : '',
        summary: cleanText(item.short_description),
        linkLabel: url ? 'FreeToGame' : '',
        linkUrl: url,
      };
    });
}

async function searchPcgw(query: string): Promise<LookupResult[]> {
  const safe = query.replace(/[^a-zA-Z0-9 :\-']/g, '').trim();
  if (safe.length < 2) return [];
  const escapedLike = safe.replace(/'/g, "''");
  const params = new URLSearchParams({
    action: 'cargoquery',
    format: 'json',
    tables: 'Infobox_game',
    fields:
      'Infobox_game._pageName=Title,Infobox_game.Developers=Developers,Infobox_game.Publishers=Publishers,Infobox_game.Released=Released,Infobox_game.Steam_AppID=SteamAppID',
    where: `Infobox_game._pageName LIKE '%${escapedLike}%'`,
    limit: '5',
  });
  const data = await fetchJson(`https://www.pcgamingwiki.com/w/api.php?${params.toString()}`);
  if (!data || typeof data !== 'object') return [];
  const rows = (data as Record<string, unknown>).cargoquery;
  if (!Array.isArray(rows)) return [];

  const results: LookupResult[] = [];
  for (const row of rows) {
    if (!row || typeof row !== 'object') continue;
    const t = (row as Record<string, unknown>).title;
    if (!t || typeof t !== 'object') continue;
    const info = t as Record<string, unknown>;
    const title = cleanText(info.Title);
    if (!title) continue;
    const rawSteamId = cleanText(info.SteamAppID).split(',')[0].trim();
    const steamAppId = /^\d+$/.test(rawSteamId) ? rawSteamId : '';

    results.push({
      id: `pcgw-${title.toLowerCase().replace(/\s+/g, '-')}`,
      source: 'PCGamingWiki',
      title,
      releaseYear: parseYear(info.Released),
      developer: cleanText(info.Developers).replace(/,\s*/g, ', '),
      publisher: cleanText(info.Publishers).replace(/,\s*/g, ', '),
      platforms: ['PC'],
      genres: [],
      language: '',
      storefront: steamAppId ? 'Steam' : '',
      cover: steamAppId
        ? `https://cdn.cloudflare.steamstatic.com/steam/apps/${steamAppId}/library_600x900.jpg`
        : '',
      background: steamAppId
        ? `https://cdn.cloudflare.steamstatic.com/steam/apps/${steamAppId}/header.jpg`
        : '',
      summary: '',
      linkLabel: 'PCGamingWiki',
      linkUrl: `https://www.pcgamingwiki.com/wiki/${encodeURIComponent(title.replace(/ /g, '_'))}`,
      steamAppId: steamAppId || undefined,
      needsSteamEnrich: Boolean(steamAppId),
    });
  }
  return results;
}

async function searchWikidata(query: string): Promise<LookupResult[]> {
  const searchParams = new URLSearchParams({
    action: 'wbsearchentities',
    search: query,
    language: 'en',
    limit: '8',
    format: 'json',
  });
  const searchData = await fetchJson(`https://www.wikidata.org/w/api.php?${searchParams.toString()}`);
  if (!searchData || typeof searchData !== 'object') return [];
  const rawItems = (searchData as Record<string, unknown>).search;
  if (!Array.isArray(rawItems) || rawItems.length === 0) return [];

  // Prioritize entries whose description mentions video game / game
  const candidates = rawItems
    .filter((it): it is Record<string, unknown> => Boolean(it && typeof it === 'object'))
    .filter((it) => {
      const desc = cleanText(it.description).toLowerCase();
      return !desc || desc.includes('video game') || desc.includes('game');
    })
    .slice(0, 5);

  if (candidates.length === 0) return [];
  const ids = candidates.map((c) => String(c.id || '')).filter((id) => /^Q\d+$/.test(id));
  if (ids.length === 0) return [];

  const getParams = new URLSearchParams({
    action: 'wbgetentities',
    ids: ids.join('|'),
    props: 'labels|descriptions|claims|sitelinks',
    languages: 'en',
    format: 'json',
  });
  const entitiesData = await fetchJson(`https://www.wikidata.org/w/api.php?${getParams.toString()}`);
  const entities =
    entitiesData && typeof entitiesData === 'object'
      ? ((entitiesData as Record<string, unknown>).entities as Record<string, unknown> | undefined)
      : undefined;

  const results: LookupResult[] = [];
  const labelIds = new Set<string>();
  const rawRecords: Array<{
    id: string;
    title: string;
    desc: string;
    releaseYear: number | null;
    steamAppId: string;
    enWikiTitle?: string;
    devIds: string[];
    pubIds: string[];
    platIds: string[];
    genreIds: string[];
  }> = [];

  const extractEntityIds = (
    claims: Record<string, Array<{ mainsnak?: { datavalue?: { value?: unknown } } }>>,
    prop: string,
    max = 3
  ): string[] => {
    const list = claims[prop];
    if (!Array.isArray(list)) return [];
    const out: string[] = [];
    for (const c of list) {
      const val = c?.mainsnak?.datavalue?.value as { id?: string } | undefined;
      if (val?.id && /^Q\d+$/.test(val.id)) {
        out.push(val.id);
        labelIds.add(val.id);
        if (out.length >= max) break;
      }
    }
    return out;
  };

  for (const id of ids) {
    const entity = entities?.[id] as Record<string, unknown> | undefined;
    if (!entity) continue;
    const labels = entity.labels as Record<string, { value?: string }> | undefined;
    const descs = entity.descriptions as Record<string, { value?: string }> | undefined;
    const title = cleanText(labels?.en?.value);
    if (!title) continue;
    const desc = cleanText(descs?.en?.value);
    if (desc && !desc.toLowerCase().includes('game')) continue;

    const claims = (entity.claims || {}) as Record<
      string,
      Array<{ mainsnak?: { datavalue?: { value?: unknown } } }>
    >;
    const pubClaim = claims.P577?.[0]?.mainsnak?.datavalue?.value as { time?: string } | undefined;
    const steamClaim = claims.P1733?.[0]?.mainsnak?.datavalue?.value;
    const steamAppId = typeof steamClaim === 'string' && /^\d+$/.test(steamClaim) ? steamClaim : '';
    const sitelinks = entity.sitelinks as Record<string, { title?: string }> | undefined;

    rawRecords.push({
      id,
      title,
      desc,
      releaseYear: parseYear(pubClaim?.time),
      steamAppId,
      enWikiTitle: sitelinks?.enwiki?.title,
      devIds: extractEntityIds(claims, 'P178', 2),
      pubIds: extractEntityIds(claims, 'P123', 2),
      platIds: extractEntityIds(claims, 'P400', 4),
      genreIds: extractEntityIds(claims, 'P136', 3),
    });
  }

  // Batch-resolve developer, publisher, platform, and genre labels in one request
  const labelMap = new Map<string, string>();
  if (labelIds.size > 0) {
    try {
      const refParams = new URLSearchParams({
        action: 'wbgetentities',
        ids: [...labelIds].slice(0, 50).join('|'),
        props: 'labels',
        languages: 'en',
        format: 'json',
      });
      const refData = await fetchJson(`https://www.wikidata.org/w/api.php?${refParams.toString()}`);
      const refEntities =
        refData && typeof refData === 'object'
          ? ((refData as Record<string, unknown>).entities as Record<string, unknown> | undefined)
          : undefined;
      if (refEntities) {
        for (const [qid, ent] of Object.entries(refEntities)) {
          const lbl = (ent as { labels?: { en?: { value?: string } } })?.labels?.en?.value;
          const cleaned = cleanText(lbl);
          if (cleaned) labelMap.set(qid, cleaned);
        }
      }
    } catch {
      // Gracefully keep base Wikidata result if label enrichment fails
    }
  }

  for (const r of rawRecords) {
    const mapNames = (list: string[]) => list.map((q) => labelMap.get(q) || '').filter(Boolean);
    results.push({
      id: `wd-${r.id}`,
      source: 'Wikidata',
      title: r.title,
      releaseYear: r.releaseYear,
      developer: mapNames(r.devIds).join(', '),
      publisher: mapNames(r.pubIds).join(', '),
      platforms: mapNames(r.platIds),
      genres: mapNames(r.genreIds),
      language: '',
      storefront: r.steamAppId ? 'Steam' : '',
      cover: r.steamAppId
        ? `https://cdn.cloudflare.steamstatic.com/steam/apps/${r.steamAppId}/library_600x900.jpg`
        : '',
      background: r.steamAppId
        ? `https://cdn.cloudflare.steamstatic.com/steam/apps/${r.steamAppId}/header.jpg`
        : '',
      summary: r.desc,
      linkLabel: r.enWikiTitle ? 'Wikipedia' : 'Wikidata',
      linkUrl: r.enWikiTitle
        ? `https://en.wikipedia.org/wiki/${encodeURIComponent(r.enWikiTitle.replace(/ /g, '_'))}`
        : `https://www.wikidata.org/wiki/${r.id}`,
      steamAppId: r.steamAppId || undefined,
      needsSteamEnrich: Boolean(r.steamAppId),
    });
  }
  return results.slice(0, 4);
}

// Optional server-side key-based API connectors (gracefully skipped unless env vars are configured)
async function searchRawg(query: string): Promise<LookupResult[]> {
  const key = process.env.RAWG_API_KEY?.trim();
  if (!key) return [];
  const params = new URLSearchParams({ key, search: query, page_size: '5' });
  const data = await fetchJson(`https://api.rawg.io/api/games?${params.toString()}`);
  if (!data || typeof data !== 'object') return [];
  const items = (data as Record<string, unknown>).results;
  if (!Array.isArray(items)) return [];

  return items
    .filter((it): it is Record<string, unknown> => Boolean(it && typeof it === 'object'))
    .map((g) => {
      const genres = Array.isArray(g.genres)
        ? g.genres.map((x) => cleanText((x as Record<string, unknown>)?.name)).filter(Boolean)
        : [];
      const platforms = Array.isArray(g.parent_platforms)
        ? g.parent_platforms
            .map((p) => cleanText(((p as Record<string, unknown>)?.platform as Record<string, unknown>)?.name))
            .filter(Boolean)
        : [];
      const slug = typeof g.slug === 'string' ? g.slug : '';
      return {
        id: `rawg-${String(g.id)}`,
        source: 'RAWG' as const,
        title: cleanText(g.name),
        releaseYear: parseYear(g.released),
        developer: '',
        publisher: '',
        platforms,
        genres,
        language: '',
        storefront: '',
        cover: '',
        background: safeHttpsUrl(g.background_image),
        summary: '',
        linkLabel: slug ? 'RAWG' : '',
        linkUrl: slug ? `https://rawg.io/games/${encodeURIComponent(slug)}` : '',
      };
    });
}

let igdbTokenCache: { token: string; expiresAt: number } | null = null;

async function getIgdbToken(): Promise<string | null> {
  const clientId = process.env.TWITCH_CLIENT_ID?.trim();
  const clientSecret = process.env.TWITCH_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) return null;
  if (igdbTokenCache && Date.now() < igdbTokenCache.expiresAt) return igdbTokenCache.token;

  const res = await fetch(
    `https://id.twitch.tv/oauth2/token?client_id=${encodeURIComponent(clientId)}&client_secret=${encodeURIComponent(clientSecret)}&grant_type=client_credentials`,
    { method: 'POST', signal: AbortSignal.timeout(7500) }
  );
  if (!res.ok) return null;
  const json = (await res.json()) as { access_token?: string; expires_in?: number };
  if (!json.access_token) return null;
  igdbTokenCache = {
    token: json.access_token,
    expiresAt: Date.now() + Math.max(60, (json.expires_in || 3600) - 120) * 1000,
  };
  return json.access_token;
}

async function searchIgdb(query: string): Promise<LookupResult[]> {
  const clientId = process.env.TWITCH_CLIENT_ID?.trim();
  if (!clientId) return [];
  const token = await getIgdbToken();
  if (!token) return [];
  const safeQ = query.replace(/[\\"]/g, '').trim();
  const body = `search "${safeQ}"; fields name,first_release_date,summary,slug,genres.name,platforms.name,cover.image_id,involved_companies.developer,involved_companies.publisher,involved_companies.company.name; limit 5;`;
  const res = await fetch('https://api.igdb.com/v4/games', {
    method: 'POST',
    headers: {
      'Client-ID': clientId,
      Authorization: `Bearer ${token}`,
      'Content-Type': 'text/plain',
      Accept: 'application/json',
    },
    body,
    signal: AbortSignal.timeout(7500),
  });
  if (!res.ok) throw new Error(`IGDB ${res.status}`);
  const items = await res.json();
  if (!Array.isArray(items)) return [];

  return items.map((g: Record<string, unknown>) => {
    const coverObj = g.cover as { image_id?: string } | undefined;
    const coverUrl = coverObj?.image_id
      ? `https://images.igdb.com/igdb/image/upload/t_cover_big/${coverObj.image_id}.jpg`
      : '';
    const genres = Array.isArray(g.genres)
      ? g.genres.map((x) => cleanText((x as Record<string, unknown>)?.name)).filter(Boolean)
      : [];
    const platforms = Array.isArray(g.platforms)
      ? g.platforms.map((x) => cleanText((x as Record<string, unknown>)?.name)).filter(Boolean)
      : [];
    const companies = Array.isArray(g.involved_companies)
      ? (g.involved_companies as Array<{ developer?: boolean; publisher?: boolean; company?: { name?: string } }>)
      : [];
    const devs = companies.filter((c) => c.developer && c.company?.name).map((c) => c.company!.name!);
    const pubs = companies.filter((c) => c.publisher && c.company?.name).map((c) => c.company!.name!);
    const unix = typeof g.first_release_date === 'number' ? g.first_release_date : null;
    const year = unix ? new Date(unix * 1000).getUTCFullYear() : null;
    const slug = typeof g.slug === 'string' ? g.slug : '';

    return {
      id: `igdb-${String(g.id)}`,
      source: 'IGDB' as const,
      title: cleanText(g.name),
      releaseYear: year,
      developer: devs.join(', '),
      publisher: pubs.join(', '),
      platforms,
      genres,
      language: '',
      storefront: '',
      cover: coverUrl,
      background: '',
      summary: cleanText(g.summary),
      linkLabel: slug ? 'IGDB' : '',
      linkUrl: slug ? `https://www.igdb.com/games/${encodeURIComponent(slug)}` : '',
    };
  });
}

async function searchTheGamesDb(query: string): Promise<LookupResult[]> {
  const key = process.env.THEGAMESDB_API_KEY?.trim();
  if (!key) return [];
  const params = new URLSearchParams({ apikey: key, name: query });
  const data = await fetchJson(`https://api.thegamesdb.net/v1/Games/ByGameName?${params.toString()}`);
  if (!data || typeof data !== 'object') return [];
  const games = ((data as Record<string, unknown>).data as Record<string, unknown> | undefined)?.games;
  if (!Array.isArray(games)) return [];

  return games.slice(0, 5).map((g: Record<string, unknown>) => ({
    id: `tgdb-${String(g.id)}`,
    source: 'TheGamesDB' as const,
    title: cleanText(g.game_title),
    releaseYear: parseYear(g.release_date),
    developer: '',
    publisher: '',
    platforms: [],
    genres: [],
    language: '',
    storefront: '',
    cover: '',
    background: '',
    summary: '',
    linkLabel: 'TheGamesDB',
    linkUrl: `https://thegamesdb.net/game.php?id=${encodeURIComponent(String(g.id))}`,
  }));
}

async function searchMobyGames(query: string): Promise<LookupResult[]> {
  const key = process.env.MOBYGAMES_API_KEY?.trim();
  if (!key) return [];
  const params = new URLSearchParams({ api_key: key, title: query, limit: '5' });
  const data = await fetchJson(`https://api.mobygames.com/v1/games?${params.toString()}`);
  if (!data || typeof data !== 'object') return [];
  const games = (data as Record<string, unknown>).games;
  if (!Array.isArray(games)) return [];

  return games.slice(0, 5).map((g: Record<string, unknown>) => {
    const genres = Array.isArray(g.genres)
      ? g.genres.map((x) => cleanText((x as Record<string, unknown>)?.genre_name)).filter(Boolean)
      : [];
    const platforms = Array.isArray(g.platforms)
      ? g.platforms
          .map((x) => cleanText((x as Record<string, unknown>)?.platform_name))
          .filter(Boolean)
          .slice(0, 4)
      : [];
    const sampleCover = g.sample_cover as { thumbnail_image?: string; image?: string } | undefined;
    return {
      id: `moby-${String(g.game_id)}`,
      source: 'MobyGames' as const,
      title: cleanText(g.title),
      releaseYear: parseYear(platforms.length && (g.platforms as Array<{ first_release_date?: string }>)[0]?.first_release_date),
      developer: '',
      publisher: '',
      platforms,
      genres,
      language: '',
      storefront: '',
      cover: safeHttpsUrl(sampleCover?.thumbnail_image) || safeHttpsUrl(sampleCover?.image),
      background: '',
      summary: cleanText(g.description),
      linkLabel: 'MobyGames',
      linkUrl: safeHttpsUrl(g.moby_url),
    };
  });
}

async function searchSteamGridDb(query: string): Promise<LookupResult[]> {
  const key = process.env.STEAMGRIDDB_API_KEY?.trim();
  if (!key) return [];
  const res = await fetch(
    `https://www.steamgriddb.com/api/v2/search/autocomplete/${encodeURIComponent(query)}`,
    {
      headers: { Authorization: `Bearer ${key}`, Accept: 'application/json' },
      signal: AbortSignal.timeout(7500),
    }
  );
  if (!res.ok) throw new Error(`SteamGridDB ${res.status}`);
  const data = (await res.json()) as { data?: Array<{ id: number; name: string; release_date?: number }> };
  if (!Array.isArray(data.data)) return [];
  const top = data.data.slice(0, 4);
  const results: LookupResult[] = [];
  for (const game of top) {
    let cover = '';
    try {
      const gridRes = await fetch(
        `https://www.steamgriddb.com/api/v2/grids/game/${encodeURIComponent(String(game.id))}?dimensions=600x900&limit=1`,
        {
          headers: { Authorization: `Bearer ${key}`, Accept: 'application/json' },
          signal: AbortSignal.timeout(5000),
        }
      );
      if (gridRes.ok) {
        const gridData = (await gridRes.json()) as { data?: Array<{ url?: string }> };
        cover = safeHttpsUrl(gridData.data?.[0]?.url);
      }
    } catch {
      // Ignore individual cover fetch error
    }
    results.push({
      id: `sgdb-${game.id}`,
      source: 'SteamGridDB',
      title: cleanText(game.name),
      releaseYear: game.release_date ? new Date(game.release_date * 1000).getUTCFullYear() : null,
      developer: '',
      publisher: '',
      platforms: [],
      genres: [],
      language: '',
      storefront: '',
      cover,
      background: '',
      summary: '',
      linkLabel: 'SteamGridDB',
      linkUrl: `https://www.steamgriddb.com/game/${game.id}`,
    });
  }
  return results;
}

async function fetchSteamDetails(appId: string): Promise<LookupResult | null> {
  const url = `https://store.steampowered.com/api/appdetails?appids=${encodeURIComponent(appId)}&l=english`;
  const data = await fetchJson(url);
  if (!data || typeof data !== 'object') return null;
  const entry = (data as Record<string, unknown>)[appId];
  if (!entry || typeof entry !== 'object') return null;
  const eObj = entry as Record<string, unknown>;
  if (!eObj.success || !eObj.data || typeof eObj.data !== 'object') return null;
  const d = eObj.data as Record<string, unknown>;

  const devs = Array.isArray(d.developers) ? d.developers.map(cleanText).filter(Boolean) : [];
  const pubs = Array.isArray(d.publishers) ? d.publishers.map(cleanText).filter(Boolean) : [];
  const genres = Array.isArray(d.genres)
    ? d.genres
        .map((g) =>
          g && typeof g === 'object' ? cleanText((g as Record<string, unknown>).description) : ''
        )
        .filter(Boolean)
    : [];
  const platObj = (d.platforms && typeof d.platforms === 'object' ? d.platforms : {}) as Record<
    string,
    unknown
  >;
  const platforms: string[] = [];
  if (platObj.windows) platforms.push('PC');
  if (platObj.mac) platforms.push('Mac');
  if (platObj.linux) platforms.push('Linux');

  const releaseDateObj = (
    d.release_date && typeof d.release_date === 'object' ? d.release_date : {}
  ) as Record<string, unknown>;
  const langRaw = cleanText(d.supported_languages).replace(/\*.*$/, '');
  const firstLang = langRaw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 3)
    .join(', ');

  return {
    id: `steam-${appId}`,
    source: 'Steam',
    title: cleanText(d.name),
    releaseYear: parseYear(releaseDateObj.date),
    developer: devs.join(', '),
    publisher: pubs.join(', '),
    platforms: platforms.length ? platforms : ['PC'],
    genres,
    language: firstLang,
    storefront: 'Steam',
    cover: `https://cdn.cloudflare.steamstatic.com/steam/apps/${appId}/library_600x900.jpg`,
    background:
      (typeof d.background_raw === 'string' && d.background_raw) ||
      (typeof d.header_image === 'string' && d.header_image) ||
      '',
    summary: cleanText(d.short_description),
    linkLabel: 'Steam Store',
    linkUrl: `https://store.steampowered.com/app/${appId}/`,
    steamAppId: appId,
  };
}

export interface StartServerOptions {
  port?: number;
  host?: string;
  distDir?: string;
  staticOnly?: boolean;
}

export async function startServer(options: StartServerOptions = {}) {
  const port = options.port ?? PORT;
  const host = options.host ?? '0.0.0.0';
  const distDirOverride = options.distDir;
  const staticOnly = Boolean(options.staticOnly);
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  const CACHE_TTL_MS = 5 * 60 * 1000;
  const MAX_CACHE_ENTRIES = 60;
  const searchCache = new Map<string, { at: number; payload: unknown }>();
  const steamCache = new Map<string, { at: number; payload: unknown }>();

  const cacheSet = (cache: Map<string, { at: number; payload: unknown }>, key: string, payload: unknown) => {
    if (cache.size >= MAX_CACHE_ENTRIES) {
      const oldestKey = cache.keys().next().value;
      if (oldestKey !== undefined) cache.delete(oldestKey);
    }
    cache.set(key, { at: Date.now(), payload });
  };

  app.get('/api/metadata/status', (_req: Request, res: Response) => {
    const configuredKeySources: string[] = [];
    if (process.env.RAWG_API_KEY?.trim()) configuredKeySources.push('rawg');
    if (process.env.TWITCH_CLIENT_ID?.trim() && process.env.TWITCH_CLIENT_SECRET?.trim()) {
      configuredKeySources.push('igdb');
    }
    if (process.env.STEAMGRIDDB_API_KEY?.trim()) configuredKeySources.push('steamgriddb');
    if (process.env.THEGAMESDB_API_KEY?.trim()) configuredKeySources.push('thegamesdb');
    if (process.env.MOBYGAMES_API_KEY?.trim()) configuredKeySources.push('mobygames');

    const configuredAiSources: string[] = [];
    if (
      process.env.GEMINI_API_KEY?.trim() &&
      process.env.GEMINI_API_KEY.trim() !== 'MY_GEMINI_API_KEY'
    ) {
      configuredAiSources.push('gemini');
    }
    if (process.env.OPENAI_API_KEY?.trim()) configuredAiSources.push('openai');
    if (process.env.STABILITY_API_KEY?.trim()) configuredAiSources.push('stability');

    const configuredCloudProviders: string[] = [];
    if (process.env.GOOGLE_DRIVE_CLIENT_ID?.trim()) configuredCloudProviders.push('gdrive');
    if (process.env.ONEDRIVE_CLIENT_ID?.trim()) configuredCloudProviders.push('onedrive');

    res.json({
      noKeySources: ['steam', 'gog', 'pcgamingwiki', 'freetogame', 'wikidata'],
      configuredKeySources,
      configuredAiSources,
      configuredCloudProviders,
    });
  });

  app.get('/api/metadata/search', async (req: Request, res: Response) => {
    const rawQ = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const source = typeof req.query.source === 'string' ? req.query.source.toLowerCase() : 'all';

    if (rawQ.length < 2 || rawQ.length > 120) {
      res.status(400).json({ error: 'Query must be between 2 and 120 characters.' });
      return;
    }

    const cacheKey = `${source}:${rawQ.toLowerCase()}`;
    const hit = searchCache.get(cacheKey);
    if (hit && Date.now() - hit.at < CACHE_TTL_MS) {
      res.json(hit.payload);
      return;
    }

    const tasks: Promise<LookupResult[]>[] = [];
    const sourcesTried: string[] = [];

    if (source === 'all' || source === 'steam') {
      sourcesTried.push('Steam');
      tasks.push(searchCheapSharkSteam(rawQ));
    }
    if (source === 'all' || source === 'gog') {
      sourcesTried.push('GOG');
      tasks.push(searchGog(rawQ));
    }
    if (source === 'all' || source === 'pcgamingwiki') {
      sourcesTried.push('PCGamingWiki');
      tasks.push(searchPcgw(rawQ));
    }
    if (source === 'all' || source === 'freetogame') {
      sourcesTried.push('FreeToGame');
      tasks.push(searchFreeToGame(rawQ));
    }
    if (source === 'all' || source === 'wikidata') {
      sourcesTried.push('Wikidata');
      tasks.push(searchWikidata(rawQ));
    }
    if (
      (source === 'all' || source === 'rawg') &&
      Boolean(process.env.RAWG_API_KEY?.trim())
    ) {
      sourcesTried.push('RAWG');
      tasks.push(searchRawg(rawQ));
    }
    if (
      (source === 'all' || source === 'igdb') &&
      Boolean(process.env.TWITCH_CLIENT_ID?.trim() && process.env.TWITCH_CLIENT_SECRET?.trim())
    ) {
      sourcesTried.push('IGDB');
      tasks.push(searchIgdb(rawQ));
    }
    if (
      (source === 'all' || source === 'thegamesdb') &&
      Boolean(process.env.THEGAMESDB_API_KEY?.trim())
    ) {
      sourcesTried.push('TheGamesDB');
      tasks.push(searchTheGamesDb(rawQ));
    }
    if (
      (source === 'all' || source === 'mobygames') &&
      Boolean(process.env.MOBYGAMES_API_KEY?.trim())
    ) {
      sourcesTried.push('MobyGames');
      tasks.push(searchMobyGames(rawQ));
    }
    if (
      (source === 'all' || source === 'steamgriddb') &&
      Boolean(process.env.STEAMGRIDDB_API_KEY?.trim())
    ) {
      sourcesTried.push('SteamGridDB');
      tasks.push(searchSteamGridDb(rawQ));
    }

    const settled = await Promise.allSettled(tasks);
    const results: LookupResult[] = [];
    const warnings: string[] = [];

    settled.forEach((outcome, i) => {
      if (outcome.status === 'fulfilled') {
        results.push(...outcome.value);
      } else {
        warnings.push(`${sourcesTried[i]} unavailable`);
      }
    });

    const payload = { query: rawQ, results, warnings };
    if (results.length > 0) {
      cacheSet(searchCache, cacheKey, payload);
    }
    res.json(payload);
  });

  app.get('/api/metadata/steam/:appId', async (req: Request, res: Response) => {
    const appId = String(req.params.appId || '').trim();
    if (!/^\d{1,12}$/.test(appId)) {
      res.status(400).json({ error: 'Invalid Steam AppID.' });
      return;
    }
    const hit = steamCache.get(appId);
    if (hit && Date.now() - hit.at < CACHE_TTL_MS) {
      res.json(hit.payload);
      return;
    }
    try {
      const detail = await fetchSteamDetails(appId);
      if (!detail) {
        res.status(404).json({ error: 'Game not found on Steam Storefront.' });
        return;
      }
      const payload = { result: detail };
      cacheSet(steamCache, appId, payload);
      res.json(payload);
    } catch {
      res.status(502).json({ error: 'Steam Storefront request failed.' });
    }
  });

  app.all('/api/*', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  const distDir = distDirOverride ?? path.resolve(__dirname, 'dist');
  const rootTemplatePath = path.resolve(__dirname, 'index.html');
  const serveStaticDist =
    staticOnly ||
    isProduction ||
    (!fs.existsSync(rootTemplatePath) && fs.existsSync(path.join(distDir, 'index.html')));

  if (serveStaticDist) {
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: 'spa',
    });
    app.get('/@vite/client', async (_req: Request, res: Response, next) => {
      try {
        const mod = await vite.transformRequest('/@vite/client');
        if (!mod?.code) {
          next();
          return;
        }
        const patched = mod.code
          .replace(/await wsTransport\.connect\(handlers\);/g, 'return;')
          .replace(/await wsTransport\.disconnect\(\);/g, 'return;')
          .replace(/wsTransport\.send\(data\);/g, 'return;')
          .replace(/ws\.send\(JSON\.stringify\(data\)\);/g, 'ws?.send(JSON.stringify(data));');
        res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache');
        res.send(patched);
      } catch (err) {
        next(err);
      }
    });
    app.use(vite.middlewares);
    app.use('*', async (req: Request, res: Response, next) => {
      try {
        const url = req.originalUrl;
        const templatePath = path.resolve(__dirname, 'index.html');
        let template = fs.readFileSync(templatePath, 'utf-8');
        template = await vite.transformIndexHtml(url, template);
        res.status(200).set({ 'Content-Type': 'text/html' }).end(template);
      } catch (err) {
        next(err);
      }
    });
  }

  return new Promise<{
    server: ReturnType<typeof app.listen>;
    port: number;
  }>((resolve, reject) => {
    const server = app.listen(port, host, () => {
      const addr = server.address();
      const boundPort = typeof addr === 'object' && addr ? addr.port : port;
      const displayHost = host === '0.0.0.0' ? 'localhost' : host;
      console.log(`Game Archive server running on http://${displayHost}:${boundPort}`);
      resolve({ server, port: boundPort });
    });
    server.on('error', reject);
  });
}

if (process.env.GAME_ARCHIVE_SKIP_AUTOSTART !== '1') {
  void startServer();
}
