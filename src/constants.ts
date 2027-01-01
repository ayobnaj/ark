/**
 * @file src/constants.ts
 * Shared enums/options, formatters, URL sanitization, record normalization, sample seed archive,
 * and the static read-only `FREE_GAME_APIS` reference directory.
 *
 * Key invariants for developers & AI assistants:
 * - Use `localTodayIso()` (not `toISOString().slice(0, 10)`) for default date inputs so users in
 *   non-UTC timezones do not see yesterday's/tomorrow's date.
 * - `normalizeGame()` is the single migration point for older IndexedDB records and JSON imports.
 * - `COVER_ASSETS` / `HERO_BANNER_SRC` use root-relative `/src/assets/images/...` paths copied into
 *   `dist/` by the custom Vite plugin in `vite.config.ts`.
 */
import {
  CompletionType,
  CustomListRecord,
  DlcType,
  ExperienceRecord,
  FreeApiEntry,
  GameRecord,
  GameStatus,
  IpRecord,
  OwnershipFormat,
  PhysicalCondition,
} from './types';

export const COVER_ASSETS = {
  ashenCitadel: '/src/assets/images/cover_ashen_citadel_1798300918814.jpg',
  orbitalDrift: '/src/assets/images/cover_orbital_drift_1798300920329.jpg',
  crimsonRonin: '/src/assets/images/cover_crimson_ronin_1798300919496.jpg',
  hollowTide: '/src/assets/images/cover_hollow_tide_1798300919451.jpg',
  desertCaravan: '/src/assets/images/cover_desert_caravan_1798300919873.jpg',
} as const;

export const HERO_BANNER_SRC = '/src/assets/images/hero_archive_banner_1798300918351.jpg';

export const PRESET_COVERS = [
  { label: 'Citadel', url: COVER_ASSETS.ashenCitadel },
  { label: 'Orbital', url: COVER_ASSETS.orbitalDrift },
  { label: 'Ronin', url: COVER_ASSETS.crimsonRonin },
  { label: 'Lighthouse', url: COVER_ASSETS.hollowTide },
  { label: 'Desert', url: COVER_ASSETS.desertCaravan },
] as const;

export const COMMON_PLATFORMS = [
  'PC',
  'PlayStation',
  'Xbox',
  'Switch',
  'Mobile',
  'Mac',
  'Linux',
  'Retro',
] as const;

export const OWNERSHIP_FORMATS: OwnershipFormat[] = [
  'Digital',
  'Physical',
  'Subscription',
  'Emulated',
  'Other',
];

export const COMMON_STOREFRONTS = [
  'Steam',
  'GOG',
  'Epic Games',
  'PlayStation Store',
  'Xbox Store',
  'Nintendo eShop',
  'itch.io',
  'Physical Shelf',
  'DRM-Free Archive',
] as const;

export const COMMON_REGIONS = [
  'Worldwide',
  'US / NTSC',
  'EU / PAL',
  'Japan / NTSC-J',
  'Asia',
  'Multi-Region',
] as const;

export const COMPLETION_TYPES: CompletionType[] = [
  'Main Story',
  'Main + Extras',
  '100%',
  'Endless',
];

export const DLC_TYPES: DlcType[] = ['DLC', 'Expansion', 'Season Pass', 'Edition'];

export const PHYSICAL_CONDITIONS: PhysicalCondition[] = [
  'Sealed',
  'Complete in Box',
  'Disc / Cart Only',
  'Digital Backup',
  'DRM-Free Installer',
];

export const STATUS_ORDER: GameStatus[] = [
  'playing',
  'completed',
  'backlog',
  'paused',
  'dropped',
];

export const STATUS_META: Record<
  GameStatus,
  { label: string; color: string; textClass: string }
> = {
  playing: {
    label: 'Playing',
    color: '#3B93FF',
    textClass: 'text-[#78B9FF]',
  },
  completed: {
    label: 'Completed',
    color: '#5FB37A',
    textClass: 'text-[#7AC491]',
  },
  backlog: {
    label: 'Backlog',
    color: '#9CA3AC',
    textClass: 'text-[#9CA3AC]',
  },
  paused: {
    label: 'Paused',
    color: '#D9A441',
    textClass: 'text-[#E3B864]',
  },
  dropped: {
    label: 'Dropped',
    color: '#D96B6B',
    textClass: 'text-[#E28888]',
  },
};

export function uid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `id-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function getInitials(title: string): string {
  if (!title) return '?';
  const words = title.trim().split(/\s+/);
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[1][0]).toUpperCase();
}

export function formatNumber(value: number, maxFractionDigits = 0): string {
  return new Intl.NumberFormat('en-US', { maximumFractionDigits: maxFractionDigits }).format(value);
}

export function formatCurrency(value: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: value % 1 === 0 ? 0 : 2,
  }).format(value);
}

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  }).format(d);
}

export function timeAgo(iso: string | null | undefined): string {
  if (!iso) return '';
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return '';
  const diff = Math.max(0, Date.now() - t);
  const day = 86400000;
  if (diff < day) return 'Today';
  if (diff < 2 * day) return 'Yesterday';
  if (diff < 30 * day) return `${Math.floor(diff / day)}d ago`;
  if (diff < 365 * day) return `${Math.floor(diff / (30 * day))}mo ago`;
  return `${Math.floor(diff / (365 * day))}y ago`;
}

export function localTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getAlphaBucket(title: string): string {
  const first = (title || '').trim().charAt(0).toUpperCase();
  if (/^[A-Z]$/.test(first)) return first;
  return '#';
}

export function sanitizeUrl(url: string): string | null {
  const trimmed = url.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed.startsWith('http') ? trimmed : `https://${trimmed}`);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function normalizeGame(raw: GameRecord): GameRecord {
  return {
    ...raw,
    platforms: Array.isArray(raw.platforms) ? raw.platforms : [],
    genres: Array.isArray(raw.genres) ? raw.genres : [],
    tags: Array.isArray(raw.tags) ? raw.tags : [],
    links: Array.isArray(raw.links) ? raw.links : [],
    dlcs: Array.isArray(raw.dlcs) ? raw.dlcs : [],
    achievements: Array.isArray(raw.achievements) ? raw.achievements : [],
    diary: Array.isArray(raw.diary) ? raw.diary : [],
    preservation: {
      storageLocation: raw.preservation?.storageLocation || '',
      condition: raw.preservation?.condition || '',
      archiveVersion: raw.preservation?.archiveVersion || '',
      serialCode: raw.preservation?.serialCode || '',
      verifiedBackup: Boolean(raw.preservation?.verifiedBackup),
    },
    edition: raw.edition || '',
    notes: raw.notes || '',
    developer: raw.developer || '',
    publisher: raw.publisher || '',
    format: raw.format || '',
    storefront: raw.storefront || '',
    completionType: raw.completionType || '',
    releaseYear: raw.releaseYear ?? null,
    acquiredAt: raw.acquiredAt ?? null,
    pricePaid: raw.pricePaid ?? null,
    isFavorite: Boolean(raw.isFavorite),
    region: raw.region || '',
    language: raw.language || '',
    timeEstimate: raw.timeEstimate
      ? {
          mainHours:
            typeof raw.timeEstimate.mainHours === 'number' && Number.isFinite(raw.timeEstimate.mainHours)
              ? raw.timeEstimate.mainHours
              : null,
          extrasHours:
            typeof raw.timeEstimate.extrasHours === 'number' && Number.isFinite(raw.timeEstimate.extrasHours)
              ? raw.timeEstimate.extrasHours
              : null,
          completionistHours:
            typeof raw.timeEstimate.completionistHours === 'number' &&
            Number.isFinite(raw.timeEstimate.completionistHours)
              ? raw.timeEstimate.completionistHours
              : null,
        }
      : undefined,
  };
}

export function createSampleLists(): CustomListRecord[] {
  const now = new Date().toISOString();
  return [
    {
      id: 'sample-list-top',
      name: 'Top Ranked',
      description: 'Personal ranked favorites kept in order.',
      isRanked: true,
      gameIds: ['sample-ashen-citadel', 'sample-crimson-ronin', 'sample-orbital-drift'],
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'sample-list-weekend',
      name: 'Short Weekend Picks',
      description: 'Compact games ideal for one or two evenings.',
      isRanked: false,
      gameIds: ['sample-hollow-tide', 'sample-desert-caravan'],
      createdAt: now,
      updatedAt: now,
    },
  ];
}

export function createSampleArchive(): {
  ips: IpRecord[];
  games: GameRecord[];
  experiences: ExperienceRecord[];
} {
  const now = new Date();
  const daysAgo = (d: number) => new Date(now.getTime() - d * 86400000).toISOString();
  const dateOnly = (d: number) => daysAgo(d).slice(0, 10);

  const ipChronicles: IpRecord = {
    id: 'sample-ip-chronicles',
    name: 'Ashen Chronicles',
    cover: COVER_ASSETS.ashenCitadel,
    background: HERO_BANNER_SRC,
    description: 'Interconnected dark fantasy action RPGs focused on atmosphere and deliberate combat.',
    createdAt: daysAgo(120),
    updatedAt: daysAgo(2),
  };

  const ipHorizons: IpRecord = {
    id: 'sample-ip-horizons',
    name: 'Distant Horizons',
    cover: COVER_ASSETS.orbitalDrift,
    background: COVER_ASSETS.orbitalDrift,
    description: 'Quiet exploration and sci-fi adventures built around solitude and sound design.',
    createdAt: daysAgo(90),
    updatedAt: daysAgo(1),
  };

  const games: GameRecord[] = [
    {
      id: 'sample-orbital-drift',
      title: 'Orbital Drift',
      cover: COVER_ASSETS.orbitalDrift,
      background: COVER_ASSETS.orbitalDrift,
      platforms: ['PC'],
      edition: 'Standard Edition',
      genres: ['Sci-Fi', 'Exploration'],
      status: 'playing',
      personalScore: 9,
      notes: 'Abandoned orbital station with remarkable silence and sound design. Zero-gravity puzzles feel crisp and unhurried.',
      ipId: ipHorizons.id,
      createdAt: daysAgo(35),
      updatedAt: daysAgo(1),
      releaseYear: 2024,
      developer: 'Northstar Works',
      publisher: 'Meridian Press',
      format: 'Digital',
      storefront: 'Steam',
      completionType: '',
      tags: ['Atmospheric', 'First-Person', 'Soundtrack'],
      isFavorite: true,
      acquiredAt: dateOnly(42),
      pricePaid: 24.99,
      links: [
        { label: 'PCGamingWiki', url: 'https://www.pcgamingwiki.com' },
      ],
    },
    {
      id: 'sample-ashen-citadel',
      title: 'Ashen Citadel',
      cover: COVER_ASSETS.ashenCitadel,
      background: HERO_BANNER_SRC,
      platforms: ['PC', 'PlayStation'],
      edition: 'Complete Edition',
      genres: ['RPG', 'Action'],
      status: 'completed',
      personalScore: 9.5,
      notes: 'One of the standout entries in the archive. Foggy stone keep architecture and minimal score make it unforgettable.',
      ipId: ipChronicles.id,
      createdAt: daysAgo(110),
      updatedAt: daysAgo(8),
      releaseYear: 2022,
      developer: 'Ironbell Studio',
      publisher: 'Vanguard Games',
      format: 'Physical',
      storefront: 'Physical Shelf',
      completionType: '100%',
      tags: ['Masterpiece', 'Dark Fantasy', 'Replayed'],
      isFavorite: true,
      acquiredAt: dateOnly(150),
      pricePaid: 59.99,
      links: [
        { label: 'IGDB Reference', url: 'https://www.igdb.com' },
      ],
    },
    {
      id: 'sample-crimson-ronin',
      title: 'Crimson Ronin',
      cover: COVER_ASSETS.crimsonRonin,
      background: COVER_ASSETS.crimsonRonin,
      platforms: ['PlayStation'],
      edition: "Director's Cut",
      genres: ['Action Adventure', 'Stealth'],
      status: 'completed',
      personalScore: 9.0,
      notes: 'Clean autumn framing and tightly paced one-on-one duels throughout the final act.',
      ipId: ipChronicles.id,
      createdAt: daysAgo(80),
      updatedAt: daysAgo(18),
      releaseYear: 2021,
      developer: 'Kuroda Interactive',
      publisher: 'Vanguard Games',
      format: 'Physical',
      storefront: 'Physical Shelf',
      completionType: 'Main + Extras',
      tags: ['Photo Mode', 'Samurai'],
      isFavorite: true,
      acquiredAt: dateOnly(92),
      pricePaid: 39.99,
      links: [],
    },
    {
      id: 'sample-hollow-tide',
      title: 'Hollow Tide',
      cover: COVER_ASSETS.hollowTide,
      background: COVER_ASSETS.hollowTide,
      platforms: ['Switch', 'PC'],
      edition: 'Digital Edition',
      genres: ['Indie', 'Puzzle'],
      status: 'backlog',
      personalScore: null,
      notes: 'Short mystery around an abandoned lighthouse, saved for a quiet weekend.',
      ipId: null,
      createdAt: daysAgo(12),
      updatedAt: daysAgo(12),
      releaseYear: 2025,
      developer: 'Harbor Lantern',
      publisher: 'Harbor Lantern',
      format: 'Digital',
      storefront: 'GOG',
      completionType: '',
      tags: ['Short', 'Weekend Pick'],
      isFavorite: false,
      acquiredAt: dateOnly(12),
      pricePaid: 14.99,
      links: [],
    },
    {
      id: 'sample-desert-caravan',
      title: 'Desert Caravan',
      cover: COVER_ASSETS.desertCaravan,
      background: COVER_ASSETS.desertCaravan,
      platforms: ['PC', 'PlayStation', 'Switch'],
      edition: "Collector's Edition",
      genres: ['Adventure', 'Indie'],
      status: 'completed',
      personalScore: 8.5,
      notes: 'A brief, memorable journey toward an ancient monolith buried in the dunes.',
      ipId: ipHorizons.id,
      createdAt: daysAgo(60),
      updatedAt: daysAgo(25),
      releaseYear: 2019,
      developer: 'Saffron Collective',
      publisher: 'Meridian Press',
      format: 'Digital',
      storefront: 'GOG',
      completionType: 'Main Story',
      tags: ['Short', 'Relaxing', 'Soundtrack'],
      isFavorite: false,
      acquiredAt: dateOnly(180),
      pricePaid: 19.99,
      links: [],
    },
    {
      id: 'sample-clockwork-alibi',
      title: 'Clockwork Alibi',
      cover: '',
      background: '',
      platforms: ['PC', 'Retro'],
      edition: 'Classic DRM-Free',
      genres: ['Strategy', 'Tactics'],
      status: 'paused',
      personalScore: 8.0,
      notes: 'Early 2000s tactical classic with clever multi-path missions.',
      ipId: null,
      createdAt: daysAgo(50),
      updatedAt: daysAgo(20),
      releaseYear: 2004,
      developer: 'Brassworks',
      publisher: 'Archive Classics',
      format: 'Digital',
      storefront: 'DRM-Free Archive',
      completionType: '',
      tags: ['Classic', 'Turn-Based'],
      isFavorite: false,
      acquiredAt: dateOnly(240),
      pricePaid: 4.99,
      links: [],
    },
    {
      id: 'sample-hollow-knight',
      title: 'Hollow Knight',
      cover: '',
      background: '',
      platforms: ['PC', 'Switch'],
      edition: 'Voidheart Edition',
      genres: ['Metroidvania', 'Indie', 'Action'],
      status: 'completed',
      personalScore: 9.5,
      notes: 'Precision platforming and interconnected subterranean world design.',
      ipId: null,
      createdAt: daysAgo(72),
      updatedAt: daysAgo(4),
      releaseYear: 2017,
      developer: 'Team Cherry',
      publisher: 'Team Cherry',
      format: 'Digital',
      storefront: 'GOG',
      completionType: '100%',
      tags: ['Indie', 'Atmospheric', 'Difficult'],
      isFavorite: true,
      acquiredAt: dateOnly(210),
      pricePaid: 7.49,
      region: 'Worldwide',
      language: 'English',
      links: [{ label: 'PCGamingWiki', url: 'https://www.pcgamingwiki.com/wiki/Hollow_Knight' }],
      dlcs: [
        {
          id: 'sample-dlc-hk-1',
          title: 'Godmaster',
          type: 'DLC',
          status: 'completed',
          hours: 12,
          score: 9,
          releaseYear: 2018,
          notes: 'Boss rush pantheon expansion.',
        },
      ],
      diary: [
        {
          id: 'sample-diary-hk-1',
          date: dateOnly(40),
          label: 'Milestone',
          content: 'Reached City of Tears in the rain — one of the best atmosphere shifts ever.',
          createdAt: daysAgo(40),
        },
      ],
      preservation: {
        storageLocation: 'NAS-01 / DRM-Free / Hollow Knight',
        condition: 'DRM-Free Installer',
        archiveVersion: 'v1.5.78',
        serialCode: '',
        verifiedBackup: true,
      },
      timeEstimate: { mainHours: 27, extrasHours: 41, completionistHours: 64 },
    },
    {
      id: 'sample-outer-wilds',
      title: 'Outer Wilds',
      cover: '',
      background: '',
      platforms: ['PC', 'PlayStation'],
      edition: 'Archaeologist Edition',
      genres: ['Exploration', 'Mystery', 'Sci-Fi'],
      status: 'completed',
      personalScore: 9.8,
      notes: 'Pure curiosity-driven design. Best experienced completely blind.',
      ipId: null,
      createdAt: daysAgo(65),
      updatedAt: daysAgo(6),
      releaseYear: 2019,
      developer: 'Mobius Digital',
      publisher: 'Annapurna Interactive',
      format: 'Digital',
      storefront: 'Steam',
      completionType: 'Main + Extras',
      tags: ['Masterpiece', 'Time Loop', 'Soundtrack'],
      isFavorite: true,
      acquiredAt: dateOnly(120),
      pricePaid: 14.99,
      region: 'Worldwide',
      language: 'English',
      links: [],
      dlcs: [
        {
          id: 'sample-dlc-ow-1',
          title: 'Echoes of the Eye',
          type: 'Expansion',
          status: 'backlog',
          hours: null,
          score: null,
          releaseYear: 2021,
          notes: 'Saved for a rainy weekend.',
        },
      ],
      preservation: {
        storageLocation: 'SSD-Archive / Steam Backup',
        condition: 'Digital Backup',
        archiveVersion: 'v1.1.14',
        serialCode: '',
        verifiedBackup: true,
      },
      timeEstimate: { mainHours: 17, extrasHours: 22, completionistHours: 27 },
    },
    {
      id: 'sample-disco-elysium',
      title: 'Disco Elysium',
      cover: '',
      background: '',
      platforms: ['PC'],
      edition: 'The Final Cut',
      genres: ['RPG', 'Narrative'],
      status: 'playing',
      personalScore: 9.2,
      notes: 'Unmatched dialogue writing and branching skill checks.',
      ipId: null,
      createdAt: daysAgo(18),
      updatedAt: daysAgo(3),
      releaseYear: 2019,
      developer: 'ZA/UM',
      publisher: 'ZA/UM',
      format: 'Digital',
      storefront: 'GOG',
      completionType: '',
      tags: ['Narrative', 'Detective', 'Isometric'],
      isFavorite: false,
      acquiredAt: dateOnly(18),
      pricePaid: 9.99,
      region: 'Worldwide',
      language: 'English',
      links: [],
      timeEstimate: { mainHours: 23, extrasHours: 32, completionistHours: 46 },
    },
    {
      id: 'sample-chrono-trigger',
      title: 'Chrono Trigger',
      cover: '',
      background: '',
      platforms: ['Retro', 'Switch'],
      edition: 'Original Release',
      genres: ['RPG', 'Classic'],
      status: 'backlog',
      personalScore: null,
      notes: 'Essential 16-bit JRPG preserved for the retro shelf.',
      ipId: null,
      createdAt: daysAgo(30),
      updatedAt: daysAgo(30),
      releaseYear: 1995,
      developer: 'Square',
      publisher: 'Square',
      format: 'Physical',
      storefront: 'Physical Shelf',
      completionType: '',
      tags: ['Classic', '16-bit', 'Time Travel'],
      isFavorite: true,
      acquiredAt: dateOnly(300),
      pricePaid: null,
      region: 'US / NTSC',
      language: 'English',
      links: [],
      preservation: {
        storageLocation: 'Shelf B-1 / Retro Box',
        condition: 'Complete in Box',
        archiveVersion: 'SNES Rev 1.0',
        serialCode: 'SNS-ACT-USA',
        verifiedBackup: true,
      },
      timeEstimate: { mainHours: 23, extrasHours: 30, completionistHours: 42 },
    },
  ];

  const experiences: ExperienceRecord[] = [
    {
      id: 'sample-exp-1',
      gameId: 'sample-orbital-drift',
      startedAt: dateOnly(2),
      finishedAt: null,
      hours: 6.5,
      isReplay: false,
      notes: 'Explored the reactor wing and unlocked the flight engineer audio logs.',
      createdAt: daysAgo(2),
    },
    {
      id: 'sample-exp-2',
      gameId: 'sample-orbital-drift',
      startedAt: dateOnly(15),
      finishedAt: null,
      hours: 12,
      isReplay: false,
      notes: 'Strong opening sequence and smooth zero-g traversal.',
      createdAt: daysAgo(15),
    },
    {
      id: 'sample-exp-3',
      gameId: 'sample-ashen-citadel',
      startedAt: dateOnly(95),
      finishedAt: dateOnly(55),
      hours: 68,
      isReplay: false,
      notes: 'Finished the main campaign and most optional catacombs.',
      createdAt: daysAgo(55),
    },
    {
      id: 'sample-exp-4',
      gameId: 'sample-ashen-citadel',
      startedAt: dateOnly(28),
      finishedAt: dateOnly(9),
      hours: 24,
      isReplay: true,
      notes: 'Second playthrough with a mage build to see the alternate ending.',
      createdAt: daysAgo(9),
    },
    {
      id: 'sample-exp-5',
      gameId: 'sample-crimson-ronin',
      startedAt: dateOnly(78),
      finishedAt: dateOnly(45),
      hours: 44,
      isReplay: false,
      notes: 'Final bamboo grove duel was a highlight.',
      createdAt: daysAgo(45),
    },
    {
      id: 'sample-exp-6',
      gameId: 'sample-desert-caravan',
      startedAt: dateOnly(140),
      finishedAt: dateOnly(138),
      hours: 11,
      isReplay: false,
      notes: 'Completed over two late evenings.',
      createdAt: daysAgo(138),
    },
    {
      id: 'sample-exp-7',
      gameId: 'sample-clockwork-alibi',
      startedAt: dateOnly(40),
      finishedAt: null,
      hours: 9.5,
      isReplay: false,
      notes: 'Paused at chapter four.',
      createdAt: daysAgo(40),
    },
    {
      id: 'sample-exp-8',
      gameId: 'sample-hollow-knight',
      startedAt: dateOnly(70),
      finishedAt: dateOnly(38),
      hours: 38,
      isReplay: false,
      notes: '100% completion including White Palace.',
      createdAt: daysAgo(38),
    },
    {
      id: 'sample-exp-9',
      gameId: 'sample-outer-wilds',
      startedAt: dateOnly(60),
      finishedAt: dateOnly(48),
      hours: 21,
      isReplay: false,
      notes: 'Reached the Eye on a single unforgettable night.',
      createdAt: daysAgo(48),
    },
    {
      id: 'sample-exp-10',
      gameId: 'sample-disco-elysium',
      startedAt: dateOnly(15),
      finishedAt: null,
      hours: 14,
      isReplay: false,
      notes: 'In the middle of Day 3 investigating the boardwalk.',
      createdAt: daysAgo(3),
    },
  ];

  return { ips: [ipChronicles, ipHorizons], games, experiences };
}

export const FREE_GAME_APIS: FreeApiEntry[] = [
  // No API key required (public REST / knowledge endpoints)
  {
    id: 'wikidata',
    name: 'Wikidata / Wikipedia',
    category: 'Knowledge',
    authType: 'no-key',
    bestFor: 'Release dates, developers, publishers, cross-IDs (IGDB / Steam / MobyGames)',
    endpointPreview: 'https://query.wikidata.org/sparql',
    docsUrl: 'https://www.wikidata.org/wiki/Wikidata:SPARQL_query_service',
    notes: '100% open knowledge graph. Requires a descriptive User-Agent header.',
  },
  {
    id: 'cheapshark',
    name: 'CheapShark',
    category: 'Pricing',
    authType: 'no-key',
    bestFor: 'PC storefront pricing, deal history, and Steam AppID matching',
    endpointPreview: 'https://www.cheapshark.com/api/1.0/games?title={query}',
    docsUrl: 'https://apidocs.cheapshark.com/',
    notes: 'Free public REST API with no registration. Use a descriptive User-Agent.',
  },
  {
    id: 'steam-store',
    name: 'Steam Storefront (Public)',
    category: 'Metadata',
    authType: 'no-key',
    bestFor: 'Official descriptions, release dates, genres, tags, screenshots, and pricing',
    endpointPreview: 'https://store.steampowered.com/api/appdetails?appids={id}',
    docsUrl: 'https://steamapi.xpaw.me/',
    notes: 'Public subset works without a key; server proxy recommended to avoid browser CORS.',
  },
  {
    id: 'pcgamingwiki',
    name: 'PCGamingWiki (Cargo API)',
    category: 'Technical',
    authType: 'no-key',
    bestFor: 'PC engine details, fixes, DRM info, preservation notes, and storefront IDs',
    endpointPreview: 'https://www.pcgamingwiki.com/w/api.php?action=cargoquery&format=json',
    docsUrl: 'https://www.pcgamingwiki.com/wiki/PCGamingWiki:API',
    notes: 'MediaWiki Cargo JSON queries require no key and are ideal for PC archival records.',
  },
  {
    id: 'gog-catalog',
    name: 'GOG Catalog JSON',
    category: 'Metadata',
    authType: 'no-key',
    bestFor: 'DRM-free PC releases, editions, languages, release dates, and store artwork',
    endpointPreview: 'https://catalog.gog.com/v1/catalog?productType=in:game&query={query}',
    docsUrl: 'https://www.gogdb.org/',
    notes: 'Unofficial public storefront endpoint; best queried manually via a local proxy.',
  },
  {
    id: 'freetogame',
    name: 'FreeToGame',
    category: 'Metadata',
    authType: 'no-key',
    bestFor: 'Free-to-play and MMO titles, genres, platforms, and release dates',
    endpointPreview: 'https://www.freetogame.com/api/games',
    docsUrl: 'https://www.freetogame.com/api-doc',
    notes: 'Completely free JSON API. Requires attribution link to FreeToGame.com.',
  },
  // Free tier (requires free account & server-side credentials)
  {
    id: 'igdb',
    name: 'IGDB (Twitch)',
    category: 'Metadata',
    authType: 'free-key',
    bestFor: 'Comprehensive catalog, franchises, DLCs, release dates, covers, and screenshots',
    endpointPreview: 'https://api.igdb.com/v4/games',
    docsUrl: 'https://api-docs.igdb.com/',
    notes: 'Requires a free Twitch Developer account and server-side OAuth client credentials.',
    envHint: 'TWITCH_CLIENT_ID / TWITCH_CLIENT_SECRET',
  },
  {
    id: 'rawg',
    name: 'RAWG',
    category: 'Metadata',
    authType: 'free-key',
    bestFor: '350,000+ games with simple REST structure, tags, developers, and ratings',
    endpointPreview: 'https://api.rawg.io/api/games?search={query}',
    docsUrl: 'https://rawg.io/apidocs',
    notes: 'Free hobbyist tier with monthly quota; keep key in server environment variables.',
    envHint: 'RAWG_API_KEY',
  },
  {
    id: 'steamgriddb',
    name: 'SteamGridDB',
    category: 'Artwork',
    authType: 'free-key',
    bestFor: 'High-resolution vertical cover grids, hero banners, logos, and icons',
    endpointPreview: 'https://www.steamgriddb.com/api/v2/search/autocomplete/{query}',
    docsUrl: 'https://www.steamgriddb.com/api/v2',
    notes: 'Best paired with a primary metadata database for uniform poster art.',
    envHint: 'STEAMGRIDDB_API_KEY',
  },
  {
    id: 'thegamesdb',
    name: 'TheGamesDB',
    category: 'Retro',
    authType: 'free-key',
    bestFor: 'Retro and console box art scans, publishers, genres, and release dates',
    endpointPreview: 'https://api.thegamesdb.net/v1/Games/ByGameName?name={query}',
    docsUrl: 'https://api.thegamesdb.net/',
    notes: 'Community-maintained database geared toward retro and classic library cataloging.',
    envHint: 'THEGAMESDB_API_KEY',
  },
  {
    id: 'retroachievements',
    name: 'RetroAchievements',
    category: 'Retro',
    authType: 'free-key',
    bestFor: 'Classic console game lists, hashes, and community achievement sets',
    endpointPreview: 'https://retroachievements.org/API/API_GetGame.php?i={id}',
    docsUrl: 'https://api-docs.retroachievements.org/',
    notes: 'Free account required to issue a personal Web API key on the server side.',
    envHint: 'RETROACHIEVEMENTS_API_KEY',
  },
  {
    id: 'screenscraper',
    name: 'ScreenScraper',
    category: 'Retro',
    authType: 'free-key',
    bestFor: 'Retro media packs, region-specific box art, manuals, and ROM metadata',
    endpointPreview: 'https://www.screenscraper.fr/api2/jeuInfos.php',
    docsUrl: 'https://www.screenscraper.fr/webapi2.php',
    notes: 'Has heavily throttled anonymous limits; free account recommended for reliable use.',
    envHint: 'SCREENSCRAPER_DEV_ID / SCREENSCRAPER_DEV_PASSWORD',
  },
  {
    id: 'mobygames',
    name: 'MobyGames',
    category: 'Knowledge',
    authType: 'free-key',
    bestFor: 'Deep historical credits, developer lineages, and archival cover scans',
    endpointPreview: 'https://api.mobygames.com/v1/games?title={query}',
    docsUrl: 'https://www.mobygames.com/info/api/',
    notes: 'Developer portal offers limited hobbyist access; check current free-tier quota.',
    envHint: 'MOBYGAMES_API_KEY',
  },
];
