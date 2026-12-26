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
  source: 'Steam' | 'GOG' | 'PCGamingWiki' | 'FreeToGame';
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

async function createServer() {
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

  if (isProduction) {
    const distDir = path.resolve(__dirname, 'dist');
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

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Game Archive server running on http://localhost:${PORT}`);
  });
}

void createServer();
