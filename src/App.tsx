import React, {
  lazy,
  memo,
  Suspense,
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  AlertCircle,
  Archive,
  ArrowDown,
  ArrowLeft,
  ArrowLeftRight,
  ArrowUp,
  BarChart3,
  Bookmark,
  Check,
  CheckSquare,
  Clock,
  Command,
  Copy,
  Download,
  Edit3,
  ExternalLink,
  FileSpreadsheet,
  FolderPlus,
  Gamepad2,
  Globe,
  HardDrive,
  History,
  Home,
  Keyboard,
  Layers,
  LayoutGrid,
  List,
  ListPlus,
  Menu,
  MoreHorizontal,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Puzzle,
  RefreshCw,
  Search,
  Settings,
  Shuffle,
  SlidersHorizontal,
  Star,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { ConfirmModal } from './components/ConfirmModal';
import { CoverArt } from './components/CoverArt';
import { CustomListModal } from './components/CustomListModal';
import { ExperienceModal } from './components/ExperienceModal';
import { GameModal } from './components/GameModal';
import { IpModal } from './components/IpModal';
import { PWAInstallButton } from './components/PWAInstallButton';

const BulkImportModal = lazy(() =>
  import('./components/BulkImportModal').then((m) => ({ default: m.BulkImportModal }))
);
const CommandPalette = lazy(() =>
  import('./components/CommandPalette').then((m) => ({ default: m.CommandPalette }))
);
const CompareView = lazy(() =>
  import('./components/CompareView').then((m) => ({ default: m.CompareView }))
);
const GameDetailView = lazy(() =>
  import('./components/GameDetailView').then((m) => ({ default: m.GameDetailView }))
);
const StatsView = lazy(() =>
  import('./components/StatsView').then((m) => ({ default: m.StatsView }))
);
import {
  createSampleArchive,
  createSampleLists,
  formatCurrency,
  formatDate,
  formatNumber,
  FREE_GAME_APIS,
  getAlphaBucket,
  normalizeGame,
  OWNERSHIP_FORMATS,
  STATUS_META,
  STATUS_ORDER,
  timeAgo,
  uid,
} from './constants';
import {
  bulkDeleteGamesCascade,
  bulkSaveGames,
  clearAllArchiveData,
  deleteCustomList,
  deleteExperience,
  deleteGameCascade,
  deleteIpDetach,
  estimateStorageMb,
  loadAllArchiveData,
  mergeArchiveData,
  replaceAllArchiveData,
  saveCustomList,
  saveExperience,
  saveGame,
  saveIp,
  saveTextFileLocally,
} from './lib/localDb';
import {
  ArchiveExportPayload,
  CustomListRecord,
  ExperienceRecord,
  GameRecord,
  GameStatus,
  IpRecord,
  LibrarySize,
  LibraryView,
  OwnershipFormat,
  RouteId,
  SortOption,
} from './types';

interface ParsedHash {
  route: RouteId;
  gameId: string | null;
  ipId: string | null;
  listId: string | null;
}

const VALID_ROUTES = new Set<RouteId>([
  'dashboard',
  'library',
  'favorites',
  'ips',
  'ip',
  'lists',
  'list',
  'compare',
  'history',
  'backlog',
  'statistics',
  'settings',
  'game',
]);

function parseHash(): ParsedHash {
  const raw = window.location.hash.replace(/^#\/?/, '').trim();
  if (!raw) return { route: 'dashboard', gameId: null, ipId: null, listId: null };
  const [seg, id] = raw.split('/');
  if (seg === 'game' && id) {
    return { route: 'game', gameId: decodeURIComponent(id), ipId: null, listId: null };
  }
  if (seg === 'ip' && id) {
    return { route: 'ip', gameId: null, ipId: decodeURIComponent(id), listId: null };
  }
  if (seg === 'list' && id) {
    return { route: 'list', gameId: null, ipId: null, listId: decodeURIComponent(id) };
  }
  if (VALID_ROUTES.has(seg as RouteId)) {
    return { route: seg as RouteId, gameId: null, ipId: null, listId: null };
  }
  return { route: 'dashboard', gameId: null, ipId: null, listId: null };
}

function buildHash(
  route: RouteId,
  gameId?: string | null,
  ipId?: string | null,
  listId?: string | null
): string {
  if (route === 'game' && gameId) return `#/game/${encodeURIComponent(gameId)}`;
  if (route === 'ip' && ipId) return `#/ip/${encodeURIComponent(ipId)}`;
  if (route === 'list' && listId) return `#/list/${encodeURIComponent(listId)}`;
  return `#/${route}`;
}

const LIBRARY_SIZE_PX: Record<LibrarySize, number> = {
  sm: 124,
  md: 164,
  lg: 216,
};

const LIBRARY_SIZE_ORDER: LibrarySize[] = ['sm', 'md', 'lg'];
const LIBRARY_SIZE_LABELS: Record<LibrarySize, string> = {
  sm: 'Compact',
  md: 'Medium',
  lg: 'Large',
};

function readInitialLibrarySize(): LibrarySize {
  const saved = localStorage.getItem('ga-library-size');
  if (saved === 'sm' || saved === 'md' || saved === 'lg') return saved;
  return 'md';
}

function readInitialCollapsed(): boolean {
  return localStorage.getItem('ga-sidebar-collapsed') === '1';
}

interface ContextMenuState {
  x: number;
  y: number;
  game: GameRecord;
}

interface ConfirmState {
  title: string;
  description: string;
  confirmLabel: string;
  onConfirm: () => Promise<void> | void;
}

interface ImportPromptState {
  games: GameRecord[];
  experiences: ExperienceRecord[];
  ips: IpRecord[];
  customLists: CustomListRecord[];
}

interface ToastItem {
  id: string;
  message: string;
  tone: 'info' | 'success' | 'error';
}

export default function App() {
  const [games, setGames] = useState<GameRecord[]>([]);
  const [experiences, setExperiences] = useState<ExperienceRecord[]>([]);
  const [ips, setIps] = useState<IpRecord[]>([]);
  const [customLists, setCustomLists] = useState<CustomListRecord[]>([]);
  const [loading, setLoading] = useState(true);

  const initialHash = useMemo(() => parseHash(), []);
  const [route, setRoute] = useState<RouteId>(initialHash.route);
  const [selectedGameId, setSelectedGameId] = useState<string | null>(initialHash.gameId);
  const [selectedIpId, setSelectedIpId] = useState<string | null>(initialHash.ipId);
  const [selectedListId, setSelectedListId] = useState<string | null>(initialHash.listId);

  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(readInitialCollapsed);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Library Filters & View State
  const [searchQuery, setSearchQuery] = useState('');
  const deferredSearchQuery = useDeferredValue(searchQuery);
  const [statusFilter, setStatusFilter] = useState<GameStatus | 'all'>('all');
  const [platformFilter, setPlatformFilter] = useState<string>('all');
  const [formatFilter, setFormatFilter] = useState<OwnershipFormat | 'all'>('all');
  const [tagFilter, setTagFilter] = useState<string>('all');
  const [archiveCheckFilter, setArchiveCheckFilter] = useState<
    | 'all'
    | 'verified'
    | 'unverified'
    | 'missing-cover'
    | 'missing-year'
    | 'missing-dev'
    | 'missing-price'
    | 'has-dlcs'
    | 'physical'
  >('all');
  const [showFilters, setShowFilters] = useState(false);
  const [sortBy, setSortBy] = useState<SortOption>('updated-desc');
  const [libraryView, setLibraryView] = useState<LibraryView>('grid');
  const [librarySize, setLibrarySize] = useState<LibrarySize>(readInitialLibrarySize);
  const [storageMb, setStorageMb] = useState<string | null>(null);

  // Bulk Selection State
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  // Modals & Overlays
  const [gameModalOpen, setGameModalOpen] = useState(false);
  const [editingGame, setEditingGame] = useState<GameRecord | null>(null);
  const [presetIpId, setPresetIpId] = useState<string | null>(null);

  const [ipModalOpen, setIpModalOpen] = useState(false);
  const [editingIp, setEditingIp] = useState<IpRecord | null>(null);
  const [ipSearch, setIpSearch] = useState('');
  const [ipSort, setIpSort] = useState<'count' | 'name' | 'hours' | 'score'>('count');
  const [ipViewMode, setIpViewMode] = useState<'grid' | 'timeline'>('grid');
  const [addToIpGameId, setAddToIpGameId] = useState('');

  const [listModalOpen, setListModalOpen] = useState(false);
  const [editingList, setEditingList] = useState<CustomListRecord | null>(null);
  const [addToListGameId, setAddToListGameId] = useState('');

  const [expModalOpen, setExpModalOpen] = useState(false);
  const [expTargetGame, setExpTargetGame] = useState<GameRecord | null>(null);
  const [editingExp, setEditingExp] = useState<ExperienceRecord | null>(null);

  const [pickedBacklogGame, setPickedBacklogGame] = useState<GameRecord | null>(null);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [bulkImportOpen, setBulkImportOpen] = useState(false);
  const [apiAuthFilter, setApiAuthFilter] = useState<'all' | 'no-key' | 'free-key'>('all');
  const [freeApisExpanded, setFreeApisExpanded] = useState(false);
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const [confirmState, setConfirmState] = useState<ConfirmState | null>(null);
  const [importPrompt, setImportPrompt] = useState<ImportPromptState | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const mainScrollRef = useRef<HTMLElement | null>(null);
  const importInputRef = useRef<HTMLInputElement | null>(null);

  const showToast = useCallback(
    (message: string, tone: 'info' | 'success' | 'error' = 'success') => {
      const id = uid();
      setToasts((prev) => [...prev, { id, message, tone }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 3200);
    },
    []
  );

  const refreshStorageEstimate = useCallback(async () => {
    const mb = await estimateStorageMb();
    setStorageMb(mb);
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const data = await loadAllArchiveData();
        if (!active) return;
        setGames(data.games.map(normalizeGame));
        setExperiences(data.experiences);
        setIps(data.ips);
        setCustomLists(data.customLists || []);
        void refreshStorageEstimate();
      } catch (err) {
        if (!active) return;
        showToast(
          err instanceof Error ? err.message : 'Failed to load local archive.',
          'error'
        );
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [refreshStorageEstimate, showToast]);

  useEffect(() => {
    localStorage.setItem('ga-sidebar-collapsed', sidebarCollapsed ? '1' : '0');
  }, [sidebarCollapsed]);

  useEffect(() => {
    localStorage.setItem('ga-library-size', librarySize);
  }, [librarySize]);

  useEffect(() => {
    const onHashChange = () => {
      const parsed = parseHash();
      setRoute(parsed.route);
      setSelectedGameId(parsed.gameId);
      setSelectedIpId(parsed.ipId);
      setSelectedListId(parsed.listId);
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const navigate = useCallback(
    (
      nextRoute: RouteId,
      opts?: { gameId?: string; ipId?: string; listId?: string }
    ) => {
      const gid = opts?.gameId ?? null;
      const iid = opts?.ipId ?? null;
      const lid = opts?.listId ?? null;
      setRoute(nextRoute);
      setSelectedGameId(gid);
      setSelectedIpId(iid);
      setSelectedListId(lid);
      setAddToListGameId('');
      setMobileMenuOpen(false);
      setContextMenu(null);
      if (nextRoute !== 'library') {
        setSelectMode(false);
        setSelectedIds([]);
      }
      const nextHash = buildHash(nextRoute, gid, iid, lid);
      if (window.location.hash !== nextHash) {
        window.location.hash = nextHash;
      }
      if (mainScrollRef.current) {
        mainScrollRef.current.scrollTop = 0;
      }
    },
    []
  );

  const openAddGame = useCallback((ipIdPreset?: string | null) => {
    setEditingGame(null);
    setPresetIpId(ipIdPreset ?? null);
    setGameModalOpen(true);
    setContextMenu(null);
  }, []);

  const openEditGame = useCallback((game: GameRecord) => {
    setEditingGame(game);
    setPresetIpId(null);
    setGameModalOpen(true);
    setContextMenu(null);
  }, []);

  const openAddIp = useCallback(() => {
    setEditingIp(null);
    setIpModalOpen(true);
  }, []);

  const openEditIp = useCallback((ip: IpRecord) => {
    setEditingIp(ip);
    setIpModalOpen(true);
  }, []);

  const openAddList = useCallback(() => {
    setEditingList(null);
    setListModalOpen(true);
  }, []);

  const openEditList = useCallback((list: CustomListRecord) => {
    setEditingList(list);
    setListModalOpen(true);
  }, []);

  const openLogSession = useCallback((game: GameRecord) => {
    setExpTargetGame(game);
    setEditingExp(null);
    setExpModalOpen(true);
    setContextMenu(null);
  }, []);

  const openEditSession = useCallback((game: GameRecord, exp: ExperienceRecord) => {
    setExpTargetGame(game);
    setEditingExp(exp);
    setExpModalOpen(true);
    setContextMenu(null);
  }, []);

  const backlogGames = useMemo(
    () =>
      games
        .filter((g) => g.status === 'backlog')
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    [games]
  );

  const pickRandomBacklog = useCallback(() => {
    if (backlogGames.length === 0) {
      showToast('No games in your backlog yet.', 'info');
      return;
    }
    const idx = Math.floor(Math.random() * backlogGames.length);
    setPickedBacklogGame(backlogGames[idx]);
  }, [backlogGames, showToast]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inField =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'p') {
        e.preventDefault();
        setPaletteOpen((prev) => !prev);
      } else if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
      } else if (e.altKey && e.key.toLowerCase() === 'n') {
        e.preventDefault();
        openAddGame();
      } else if (e.key === '?' && !inField && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        setShortcutsOpen((prev) => !prev);
      } else if (e.key === 'Escape') {
        setContextMenu(null);
        setPaletteOpen(false);
        setShortcutsOpen(false);
        setMobileMenuOpen(false);
        setPickedBacklogGame(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [openAddGame]);

  useEffect(() => {
    if (!contextMenu) return;
    const dismiss = () => setContextMenu(null);
    window.addEventListener('click', dismiss);
    window.addEventListener('resize', dismiss);
    return () => {
      window.removeEventListener('click', dismiss);
      window.removeEventListener('resize', dismiss);
    };
  }, [contextMenu]);

  const gameHoursMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const exp of experiences) {
      if (!exp.hours) continue;
      map.set(exp.gameId, (map.get(exp.gameId) || 0) + exp.hours);
    }
    return map;
  }, [experiences]);

  const gameMap = useMemo(() => new Map(games.map((g) => [g.id, g])), [games]);
  const ipMap = useMemo(() => new Map(ips.map((i) => [i.id, i])), [ips]);
  const listMap = useMemo(
    () => new Map(customLists.map((l) => [l.id, l])),
    [customLists]
  );

  // Distinct facet options for smart filtering
  const availablePlatforms = useMemo(() => {
    const set = new Set<string>();
    for (const g of games) for (const p of g.platforms) set.add(p);
    return [...set].sort((a, b) => a.localeCompare(b));
  }, [games]);

  const availableTags = useMemo(() => {
    const set = new Set<string>();
    for (const g of games) {
      for (const gen of g.genres) set.add(gen);
      for (const t of g.tags || []) set.add(t);
    }
    return [...set].sort((a, b) => a.localeCompare(b));
  }, [games]);

  const activeFilterCount =
    (platformFilter !== 'all' ? 1 : 0) +
    (formatFilter !== 'all' ? 1 : 0) +
    (tagFilter !== 'all' ? 1 : 0) +
    (archiveCheckFilter !== 'all' ? 1 : 0);

  const archiveAudit = useMemo(() => {
    const titleGroups = new Map<string, GameRecord[]>();
    let missingCover = 0;
    let missingYear = 0;
    let missingDev = 0;
    let missingPrice = 0;
    let unverified = 0;

    for (const g of games) {
      const key = g.title.trim().toLowerCase().replace(/\s+/g, ' ');
      if (key) {
        const arr = titleGroups.get(key);
        if (arr) arr.push(g);
        else titleGroups.set(key, [g]);
      }
      if (!g.cover) missingCover += 1;
      if (g.releaseYear == null) missingYear += 1;
      if (!(g.developer || '').trim()) missingDev += 1;
      if (g.pricePaid == null) missingPrice += 1;
      if (!g.preservation?.verifiedBackup) unverified += 1;
    }

    const duplicates = [...titleGroups.values()].filter((group) => group.length > 1);
    return {
      duplicates,
      missingCover,
      missingYear,
      missingDev,
      missingPrice,
      unverified,
    };
  }, [games]);

  const existingTitleKeys = useMemo(() => {
    const set = new Set<string>();
    for (const g of games) {
      const k = g.title.trim().toLowerCase().replace(/\s+/g, ' ');
      if (k) set.add(k);
    }
    return set;
  }, [games]);

  const filteredFreeApis = useMemo(() => {
    if (apiAuthFilter === 'all') return FREE_GAME_APIS;
    return FREE_GAME_APIS.filter((a) => a.authType === apiAuthFilter);
  }, [apiAuthFilter]);

  const libraryGames = useMemo(() => {
    const q = deferredSearchQuery.trim().toLowerCase();
    const list = games.filter((g) => {
      if (statusFilter !== 'all' && g.status !== statusFilter) return false;
      if (platformFilter !== 'all' && !g.platforms.includes(platformFilter)) return false;
      if (formatFilter !== 'all' && (g.format || '') !== formatFilter) return false;
      if (
        tagFilter !== 'all' &&
        !g.genres.includes(tagFilter) &&
        !(g.tags || []).includes(tagFilter)
      ) {
        return false;
      }
      if (archiveCheckFilter !== 'all') {
        if (archiveCheckFilter === 'verified' && !g.preservation?.verifiedBackup) return false;
        if (archiveCheckFilter === 'unverified' && g.preservation?.verifiedBackup) return false;
        if (archiveCheckFilter === 'missing-cover' && Boolean(g.cover)) return false;
        if (archiveCheckFilter === 'missing-year' && g.releaseYear != null) return false;
        if (archiveCheckFilter === 'missing-dev' && Boolean((g.developer || '').trim()))
          return false;
        if (archiveCheckFilter === 'missing-price' && g.pricePaid != null) return false;
        if (archiveCheckFilter === 'has-dlcs' && !(g.dlcs && g.dlcs.length > 0)) return false;
        if (archiveCheckFilter === 'physical' && g.format !== 'Physical') return false;
      }
      if (!q) return true;
      const ipName = g.ipId ? ipMap.get(g.ipId)?.name || '' : '';
      return (
        g.title.toLowerCase().includes(q) ||
        g.edition.toLowerCase().includes(q) ||
        (g.developer || '').toLowerCase().includes(q) ||
        (g.publisher || '').toLowerCase().includes(q) ||
        (g.storefront || '').toLowerCase().includes(q) ||
        (g.region || '').toLowerCase().includes(q) ||
        (g.language || '').toLowerCase().includes(q) ||
        g.genres.some((gen) => gen.toLowerCase().includes(q)) ||
        (g.tags || []).some((t) => t.toLowerCase().includes(q)) ||
        g.platforms.some((p) => p.toLowerCase().includes(q)) ||
        ipName.toLowerCase().includes(q)
      );
    });

    return [...list].sort((a, b) => {
      switch (sortBy) {
        case 'title-asc':
          return a.title.localeCompare(b.title, 'en');
        case 'title-desc':
          return b.title.localeCompare(a.title, 'en');
        case 'score-desc':
          return (b.personalScore ?? -1) - (a.personalScore ?? -1);
        case 'score-asc':
          return (a.personalScore ?? 99) - (b.personalScore ?? 99);
        case 'hours-desc':
          return (gameHoursMap.get(b.id) || 0) - (gameHoursMap.get(a.id) || 0);
        case 'year-desc':
          return (b.releaseYear ?? 0) - (a.releaseYear ?? 0);
        case 'year-asc':
          return (a.releaseYear ?? 9999) - (b.releaseYear ?? 9999);
        case 'added-desc':
          return b.createdAt.localeCompare(a.createdAt);
        case 'price-desc':
          return (b.pricePaid ?? -1) - (a.pricePaid ?? -1);
        case 'updated-asc':
          return a.updatedAt.localeCompare(b.updatedAt);
        case 'updated-desc':
        default:
          return b.updatedAt.localeCompare(a.updatedAt);
      }
    });
  }, [
    games,
    deferredSearchQuery,
    statusFilter,
    platformFilter,
    formatFilter,
    tagFilter,
    archiveCheckFilter,
    sortBy,
    ipMap,
    gameHoursMap,
  ]);

  const alphaGroups = useMemo(() => {
    const groups = new Map<string, GameRecord[]>();
    for (const g of libraryGames) {
      const bucket = getAlphaBucket(g.title);
      const arr = groups.get(bucket);
      if (arr) arr.push(g);
      else groups.set(bucket, [g]);
    }
    return [...groups.entries()];
  }, [libraryGames]);

  const statusCounts = useMemo(() => {
    const counts: Record<GameStatus | 'all', number> = {
      all: games.length,
      playing: 0,
      completed: 0,
      backlog: 0,
      paused: 0,
      dropped: 0,
    };
    for (const g of games) counts[g.status]++;
    return counts;
  }, [games]);

  const favoriteGames = useMemo(
    () =>
      games
        .filter((g) => g.isFavorite)
        .sort((a, b) => (b.personalScore ?? -1) - (a.personalScore ?? -1) || a.title.localeCompare(b.title)),
    [games]
  );

  const recentGames = useMemo(
    () =>
      [...games]
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
        .slice(0, 10),
    [games]
  );

  const featuredGame = useMemo(() => {
    const playing = [...games]
      .filter((g) => g.status === 'playing')
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    if (playing.length > 0) return playing[0];
    return recentGames[0] || null;
  }, [games, recentGames]);

  const sortedExperiences = useMemo(
    () =>
      [...experiences].sort((a, b) =>
        (b.startedAt || b.createdAt).localeCompare(a.startedAt || a.createdAt)
      ),
    [experiences]
  );

  // CRUD handlers
  const handleSaveGame = async (game: GameRecord, newIp?: IpRecord | null) => {
    if (newIp) {
      await saveIp(newIp);
      setIps((prev) => [...prev, newIp]);
    }
    const normalized = normalizeGame(game);
    await saveGame(normalized);
    setGames((prev) => {
      const idx = prev.findIndex((g) => g.id === normalized.id);
      if (idx === -1) return [normalized, ...prev];
      const next = [...prev];
      next[idx] = normalized;
      return next;
    });
    void refreshStorageEstimate();
    showToast(editingGame ? 'Game updated.' : 'Game added to archive.');
  };

  const handleDuplicateGame = async (game: GameRecord) => {
    const now = new Date().toISOString();
    const copy: GameRecord = {
      ...game,
      id: uid(),
      title: `${game.title} (Copy)`,
      createdAt: now,
      updatedAt: now,
    };
    await saveGame(copy);
    setGames((prev) => [copy, ...prev]);
    setContextMenu(null);
    showToast('Entry duplicated.');
    openEditGame(copy);
  };

  const handleToggleFavorite = async (game: GameRecord) => {
    const updated: GameRecord = {
      ...game,
      isFavorite: !game.isFavorite,
      updatedAt: new Date().toISOString(),
    };
    await saveGame(updated);
    setGames((prev) => prev.map((g) => (g.id === updated.id ? updated : g)));
    setContextMenu(null);
    showToast(updated.isFavorite ? 'Added to Favorites.' : 'Removed from Favorites.');
  };

  const handleQuickStatus = async (game: GameRecord, nextStatus: GameStatus) => {
    const updated: GameRecord = {
      ...game,
      status: nextStatus,
      updatedAt: new Date().toISOString(),
    };
    await saveGame(updated);
    setGames((prev) => prev.map((g) => (g.id === updated.id ? updated : g)));
    setContextMenu(null);
    showToast(`Marked as ${STATUS_META[nextStatus].label}.`);
  };

  const handleCopyTitle = async (title: string) => {
    try {
      await navigator.clipboard.writeText(title);
      showToast('Title copied.');
    } catch {
      showToast('Could not copy title.', 'error');
    }
    setContextMenu(null);
  };

  const handleUpdateNotes = async (gameId: string, notes: string) => {
    const target = gameMap.get(gameId);
    if (!target) return;
    const updated: GameRecord = {
      ...target,
      notes,
      updatedAt: new Date().toISOString(),
    };
    await saveGame(updated);
    setGames((prev) => prev.map((g) => (g.id === updated.id ? updated : g)));
    showToast('Notes saved.');
  };

  const handleUpdateGameExtras = async (gameId: string, patch: Partial<GameRecord>) => {
    const target = gameMap.get(gameId);
    if (!target) return;
    const updated: GameRecord = {
      ...target,
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    await saveGame(updated);
    setGames((prev) => prev.map((g) => (g.id === updated.id ? updated : g)));
    void refreshStorageEstimate();
    showToast('Entry updated.');
  };

  const requestDeleteGame = (game: GameRecord) => {
    setContextMenu(null);
    setConfirmState({
      title: 'Delete Game',
      description: `Delete "${game.title}" and all of its logged sessions? This cannot be undone.`,
      confirmLabel: 'Delete',
      onConfirm: async () => {
        await deleteGameCascade(game.id);
        setGames((prev) => prev.filter((g) => g.id !== game.id));
        setExperiences((prev) => prev.filter((e) => e.gameId !== game.id));
        setCustomLists((prev) =>
          prev.map((lst) =>
            lst.gameIds.includes(game.id)
              ? { ...lst, gameIds: lst.gameIds.filter((id) => id !== game.id) }
              : lst
          )
        );
        setConfirmState(null);
        void refreshStorageEstimate();
        if (route === 'game' && selectedGameId === game.id) {
          navigate('library');
        }
        showToast('Game deleted.');
      },
    });
  };

  // Bulk Selection Actions
  const toggleSelected = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleBulkStatus = async (status: GameStatus) => {
    const now = new Date().toISOString();
    const idSet = new Set(selectedIds);
    const updatedList = games
      .filter((g) => idSet.has(g.id))
      .map((g) => ({ ...g, status, updatedAt: now }));
    await bulkSaveGames(updatedList);
    setGames((prev) =>
      prev.map((g) => (idSet.has(g.id) ? { ...g, status, updatedAt: now } : g))
    );
    showToast(`Updated ${updatedList.length} titles to ${STATUS_META[status].label}.`);
    setSelectedIds([]);
    setSelectMode(false);
  };

  const handleBulkFavorite = async (fav: boolean) => {
    const now = new Date().toISOString();
    const idSet = new Set(selectedIds);
    const updatedList = games
      .filter((g) => idSet.has(g.id))
      .map((g) => ({ ...g, isFavorite: fav, updatedAt: now }));
    await bulkSaveGames(updatedList);
    setGames((prev) =>
      prev.map((g) => (idSet.has(g.id) ? { ...g, isFavorite: fav, updatedAt: now } : g))
    );
    showToast(fav ? `Starred ${updatedList.length} titles.` : `Unstarred ${updatedList.length} titles.`);
    setSelectedIds([]);
    setSelectMode(false);
  };

  const handleBulkAssignFranchise = async (nextIpId: string | null) => {
    const now = new Date().toISOString();
    const idSet = new Set(selectedIds);
    const updatedList = games
      .filter((g) => idSet.has(g.id))
      .map((g) => ({ ...g, ipId: nextIpId, updatedAt: now }));
    await bulkSaveGames(updatedList);
    setGames((prev) =>
      prev.map((g) => (idSet.has(g.id) ? { ...g, ipId: nextIpId, updatedAt: now } : g))
    );
    showToast(
      nextIpId
        ? `Assigned ${updatedList.length} titles to ${ipMap.get(nextIpId)?.name || 'franchise'}.`
        : `Cleared franchise for ${updatedList.length} titles.`
    );
    setSelectedIds([]);
    setSelectMode(false);
  };

  const handleBulkAddToList = async (listId: string) => {
    const target = listMap.get(listId);
    if (!target) return;
    const existing = new Set(target.gameIds);
    const additions = selectedIds.filter((id) => !existing.has(id));
    if (additions.length === 0) {
      showToast(`Selected titles are already in ${target.name}.`);
      setSelectedIds([]);
      setSelectMode(false);
      return;
    }
    const updated: CustomListRecord = {
      ...target,
      gameIds: [...target.gameIds, ...additions],
      updatedAt: new Date().toISOString(),
    };
    await saveCustomList(updated);
    setCustomLists((prev) => prev.map((l) => (l.id === updated.id ? updated : l)));
    showToast(`Added ${additions.length} titles to ${target.name}.`);
    setSelectedIds([]);
    setSelectMode(false);
  };

  const handleBulkImportGames = async (newGames: GameRecord[], skippedDuplicates: number) => {
    if (newGames.length === 0) return;
    await bulkSaveGames(newGames);
    setGames((prev) => [...newGames, ...prev]);
    void refreshStorageEstimate();
    showToast(
      skippedDuplicates > 0
        ? `Imported ${newGames.length} games (${skippedDuplicates} duplicates skipped).`
        : `Imported ${newGames.length} games.`
    );
  };

  const handleBulkDelete = () => {
    const count = selectedIds.length;
    setConfirmState({
      title: 'Delete Selected Games',
      description: `Delete ${count} selected games and all of their logged sessions?`,
      confirmLabel: `Delete ${count}`,
      onConfirm: async () => {
        await bulkDeleteGamesCascade(selectedIds);
        const idSet = new Set(selectedIds);
        setGames((prev) => prev.filter((g) => !idSet.has(g.id)));
        setExperiences((prev) => prev.filter((e) => !idSet.has(e.gameId)));
        setCustomLists((prev) =>
          prev.map((lst) =>
            lst.gameIds.some((id) => idSet.has(id))
              ? { ...lst, gameIds: lst.gameIds.filter((id) => !idSet.has(id)) }
              : lst
          )
        );
        setSelectedIds([]);
        setSelectMode(false);
        setConfirmState(null);
        void refreshStorageEstimate();
        showToast(`Deleted ${count} games.`);
      },
    });
  };

  const handleSaveIp = async (ip: IpRecord) => {
    await saveIp(ip);
    setIps((prev) => {
      const idx = prev.findIndex((item) => item.id === ip.id);
      if (idx === -1) return [...prev, ip];
      const next = [...prev];
      next[idx] = ip;
      return next;
    });
    void refreshStorageEstimate();
    showToast(editingIp ? 'Franchise updated.' : 'Franchise created.');
  };

  const handleAssignGameFranchise = async (gameId: string, nextIpId: string | null) => {
    const target = gameMap.get(gameId);
    if (!target) return;
    const updated: GameRecord = {
      ...target,
      ipId: nextIpId,
      updatedAt: new Date().toISOString(),
    };
    await saveGame(updated);
    setGames((prev) => prev.map((g) => (g.id === updated.id ? updated : g)));
    showToast(nextIpId ? 'Added to franchise.' : 'Removed from franchise.');
  };

  const handleCopySummary = async (summary: string) => {
    try {
      await navigator.clipboard.writeText(summary);
      showToast('Summary copied to clipboard.');
    } catch {
      showToast('Could not copy summary.', 'error');
    }
  };

  const requestDeleteIp = (ip: IpRecord) => {
    setConfirmState({
      title: 'Delete Franchise',
      description: `Delete "${ip.name}"? Linked games will remain in your library.`,
      confirmLabel: 'Delete',
      onConfirm: async () => {
        await deleteIpDetach(ip.id);
        setIps((prev) => prev.filter((item) => item.id !== ip.id));
        setGames((prev) =>
          prev.map((g) => (g.ipId === ip.id ? { ...g, ipId: null } : g))
        );
        setConfirmState(null);
        if (route === 'ip' && selectedIpId === ip.id) navigate('ips');
        showToast('Franchise deleted.');
      },
    });
  };

  // Custom Lists handlers
  const handleSaveCustomList = async (list: CustomListRecord) => {
    await saveCustomList(list);
    setCustomLists((prev) => {
      const idx = prev.findIndex((item) => item.id === list.id);
      if (idx === -1) return [...prev, list];
      const next = [...prev];
      next[idx] = list;
      return next;
    });
    void refreshStorageEstimate();
    showToast(editingList ? 'List updated.' : 'List created.');
  };

  const requestDeleteCustomList = (list: CustomListRecord) => {
    setConfirmState({
      title: 'Delete List',
      description: `Delete "${list.name}"? Your games will remain safely in the library.`,
      confirmLabel: 'Delete',
      onConfirm: async () => {
        await deleteCustomList(list.id);
        setCustomLists((prev) => prev.filter((item) => item.id !== list.id));
        setConfirmState(null);
        if (route === 'list' && selectedListId === list.id) navigate('lists');
        showToast('List deleted.');
      },
    });
  };

  const handleToggleListMembership = async (listId: string, gameId: string) => {
    const target = listMap.get(listId);
    if (!target) return;
    const exists = target.gameIds.includes(gameId);
    const updated: CustomListRecord = {
      ...target,
      gameIds: exists
        ? target.gameIds.filter((id) => id !== gameId)
        : [...target.gameIds, gameId],
      updatedAt: new Date().toISOString(),
    };
    await saveCustomList(updated);
    setCustomLists((prev) => prev.map((l) => (l.id === updated.id ? updated : l)));
    showToast(exists ? `Removed from ${target.name}.` : `Added to ${target.name}.`);
  };

  const handleMoveListItem = async (
    listId: string,
    gameId: string,
    direction: 'up' | 'down'
  ) => {
    const target = listMap.get(listId);
    if (!target) return;
    const ids = [...target.gameIds];
    const idx = ids.indexOf(gameId);
    if (idx === -1) return;
    const nextIdx = direction === 'up' ? idx - 1 : idx + 1;
    if (nextIdx < 0 || nextIdx >= ids.length) return;
    const [item] = ids.splice(idx, 1);
    ids.splice(nextIdx, 0, item);
    const updated: CustomListRecord = {
      ...target,
      gameIds: ids,
      updatedAt: new Date().toISOString(),
    };
    await saveCustomList(updated);
    setCustomLists((prev) => prev.map((l) => (l.id === updated.id ? updated : l)));
  };

  const handleSaveExperience = async (exp: ExperienceRecord) => {
    await saveExperience(exp);
    setExperiences((prev) => {
      const idx = prev.findIndex((item) => item.id === exp.id);
      if (idx === -1) return [exp, ...prev];
      const next = [...prev];
      next[idx] = exp;
      return next;
    });
    const targetGame = gameMap.get(exp.gameId);
    if (targetGame) {
      const updatedGame: GameRecord = {
        ...targetGame,
        updatedAt: new Date().toISOString(),
      };
      await saveGame(updatedGame);
      setGames((prev) =>
        prev.map((g) => (g.id === updatedGame.id ? updatedGame : g))
      );
    }
    void refreshStorageEstimate();
    showToast(editingExp ? 'Session updated.' : 'Session logged.');
  };

  const handleDeleteExperience = async (expId: string) => {
    await deleteExperience(expId);
    setExperiences((prev) => prev.filter((e) => e.id !== expId));
    void refreshStorageEstimate();
    showToast('Session deleted.');
  };

  // Export / Import
  const handleExportJson = async () => {
    const payload: ArchiveExportPayload = {
      version: 4,
      exportedAt: new Date().toISOString(),
      games,
      experiences,
      ips,
      customLists,
    };
    const ok = await saveTextFileLocally(
      `game-archive-backup-${new Date().toISOString().slice(0, 10)}.json`,
      JSON.stringify(payload, null, 2),
      'application/json',
      '.json',
      'Game Archive Backup (JSON)'
    );
    if (ok) showToast('JSON backup saved.');
  };

  const handleExportCsv = async () => {
    const esc = (val: unknown) => {
      const s = String(val ?? '').replace(/"/g, '""');
      return `"${s}"`;
    };
    const header = [
      'Title',
      'Status',
      'Completion',
      'Score',
      'Favorite',
      'Hours',
      'DLC Count',
      'Release Year',
      'Developer',
      'Publisher',
      'Format',
      'Storefront',
      'Platforms',
      'Edition',
      'Region',
      'Language',
      'Genres',
      'Tags',
      'Franchise',
      'Acquired',
      'Price Paid',
      'Storage Location',
      'Condition',
      'Archive Version',
      'Serial Code',
      'Backup Verified',
      'Notes',
      'Added',
    ].join(',');
    const rows = games.map((g) =>
      [
        esc(g.title),
        esc(STATUS_META[g.status].label),
        esc(g.completionType || ''),
        esc(g.personalScore ?? ''),
        esc(g.isFavorite ? 'Yes' : 'No'),
        esc(gameHoursMap.get(g.id) || 0),
        esc(g.dlcs?.length || 0),
        esc(g.releaseYear ?? ''),
        esc(g.developer || ''),
        esc(g.publisher || ''),
        esc(g.format || ''),
        esc(g.storefront || ''),
        esc((g.platforms || []).join(' / ')),
        esc(g.edition),
        esc(g.region || ''),
        esc(g.language || ''),
        esc((g.genres || []).join(' / ')),
        esc((g.tags || []).join(' / ')),
        esc(g.ipId ? ipMap.get(g.ipId)?.name || '' : ''),
        esc(g.acquiredAt || ''),
        esc(g.pricePaid ?? ''),
        esc(g.preservation?.storageLocation || ''),
        esc(g.preservation?.condition || ''),
        esc(g.preservation?.archiveVersion || ''),
        esc(g.preservation?.serialCode || ''),
        esc(g.preservation?.verifiedBackup ? 'Yes' : 'No'),
        esc(g.notes),
        esc(g.createdAt),
      ].join(',')
    );
    const bom = '\uFEFF';
    const ok = await saveTextFileLocally(
      `game-archive-${new Date().toISOString().slice(0, 10)}.csv`,
      bom + [header, ...rows].join('\n'),
      'text/csv;charset=utf-8',
      '.csv',
      'Game Archive Export (CSV)'
    );
    if (ok) showToast('CSV exported.');
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as Partial<ArchiveExportPayload>;
      if (!Array.isArray(parsed.games)) {
        throw new Error('Invalid backup JSON format.');
      }
      setImportPrompt({
        games: parsed.games.map(normalizeGame),
        experiences: Array.isArray(parsed.experiences)
          ? (parsed.experiences as ExperienceRecord[])
          : [],
        ips: Array.isArray(parsed.ips) ? (parsed.ips as IpRecord[]) : [],
        customLists: Array.isArray(parsed.customLists)
          ? (parsed.customLists as CustomListRecord[])
          : [],
      });
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Failed to read backup file.',
        'error'
      );
    } finally {
      if (importInputRef.current) importInputRef.current.value = '';
    }
  };

  const executeImport = async (mode: 'merge' | 'replace') => {
    if (!importPrompt) return;
    if (mode === 'replace') {
      await replaceAllArchiveData(importPrompt);
      setGames(importPrompt.games);
      setExperiences(importPrompt.experiences);
      setIps(importPrompt.ips);
      setCustomLists(importPrompt.customLists);
      showToast('Backup restored (replaced).');
    } else {
      await mergeArchiveData(importPrompt);
      const reloaded = await loadAllArchiveData();
      setGames(reloaded.games.map(normalizeGame));
      setExperiences(reloaded.experiences);
      setIps(reloaded.ips);
      setCustomLists(reloaded.customLists || []);
      showToast('Backup merged with archive.');
    }
    setImportPrompt(null);
    void refreshStorageEstimate();
  };

  const handleLoadSample = async () => {
    const sample = createSampleArchive();
    const sampleLists = createSampleLists();
    await replaceAllArchiveData({ ...sample, customLists: sampleLists });
    setIps(sample.ips);
    setGames(sample.games.map(normalizeGame));
    setExperiences(sample.experiences);
    setCustomLists(sampleLists);
    void refreshStorageEstimate();
    showToast('Sample archive loaded.');
  };

  const requestClearAll = () => {
    setConfirmState({
      title: 'Clear All Data',
      description:
        'Permanently delete every game, session, collection, list, and uploaded cover stored on this device?',
      confirmLabel: 'Clear Everything',
      onConfirm: async () => {
        await clearAllArchiveData();
        setGames([]);
        setExperiences([]);
        setIps([]);
        setCustomLists([]);
        setConfirmState(null);
        void refreshStorageEstimate();
        navigate('dashboard');
        showToast('Archive cleared.');
      },
    });
  };

  const handleContextMenu = (e: React.MouseEvent, game: GameRecord) => {
    e.preventDefault();
    e.stopPropagation();
    const menuW = 204;
    const menuH = 360;
    const x = Math.min(e.clientX, window.innerWidth - menuW - 8);
    const y = Math.min(e.clientY, window.innerHeight - menuH - 8);
    setContextMenu({ x: Math.max(8, x), y: Math.max(8, y), game });
  };

  const selectedGame = selectedGameId ? gameMap.get(selectedGameId) || null : null;
  const selectedGameExperiences = useMemo(
    () => (selectedGame ? experiences.filter((e) => e.gameId === selectedGame.id) : []),
    [experiences, selectedGame]
  );
  const selectedIp = selectedIpId ? ipMap.get(selectedIpId) || null : null;
  const selectedList = selectedListId ? listMap.get(selectedListId) || null : null;
  const alphaMode = sortBy === 'title-asc' || sortBy === 'title-desc';

  return (
    <div className="h-screen w-screen flex bg-[#16181A] text-[#F0F2F4] overflow-hidden">
      {/* Mobile Drawer Backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/60 md:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Collapsible LTR Sidebar */}
      <aside
        className={`fixed md:static inset-y-0 left-0 z-40 flex flex-col bg-[#121416] border-r border-white/[0.08] transition-all duration-200 shrink-0 ${
          sidebarCollapsed ? 'md:w-[64px]' : 'md:w-[228px]'
        } w-[228px] ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'
        }`}
      >
        <div className="h-[58px] px-4 flex items-center justify-between border-b border-white/[0.08] shrink-0">
          <button
            type="button"
            onClick={() => navigate('dashboard')}
            className="flex items-center gap-2.5 min-w-0 cursor-pointer"
          >
            <div className="w-7 h-7 rounded-md bg-[#24282C] border border-white/[0.1] flex items-center justify-center shrink-0">
              <Archive className="w-3.5 h-3.5 text-[#F0F2F4]" />
            </div>
            {!sidebarCollapsed && (
              <span className="text-sm font-semibold text-[#F0F2F4] whitespace-nowrap truncate">
                Game Archive
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            className="md:hidden p-1 text-[#9CA3AC] hover:text-[#F0F2F4] cursor-pointer"
            aria-label="Close menu"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-2.5 py-4 space-y-5">
          <SidebarSection label="Library" collapsed={sidebarCollapsed}>
            <SidebarItem
              icon={Home}
              label="Home"
              active={route === 'dashboard'}
              collapsed={sidebarCollapsed}
              onClick={() => navigate('dashboard')}
            />
            <SidebarItem
              icon={Gamepad2}
              label="Library"
              active={route === 'library' || route === 'game'}
              collapsed={sidebarCollapsed}
              badge={games.length > 0 ? formatNumber(games.length) : undefined}
              onClick={() => navigate('library')}
            />
            <SidebarItem
              icon={Star}
              label="Favorites"
              active={route === 'favorites'}
              collapsed={sidebarCollapsed}
              badge={favoriteGames.length > 0 ? formatNumber(favoriteGames.length) : undefined}
              onClick={() => navigate('favorites')}
            />
            <SidebarItem
              icon={Layers}
              label="Franchises"
              active={route === 'ips' || route === 'ip'}
              collapsed={sidebarCollapsed}
              badge={ips.length > 0 ? formatNumber(ips.length) : undefined}
              onClick={() => navigate('ips')}
            />
            <SidebarItem
              icon={Bookmark}
              label="Lists"
              active={route === 'lists' || route === 'list'}
              collapsed={sidebarCollapsed}
              badge={customLists.length > 0 ? formatNumber(customLists.length) : undefined}
              onClick={() => navigate('lists')}
            />
          </SidebarSection>

          <SidebarSection label="Catalog" collapsed={sidebarCollapsed}>
            <SidebarItem
              icon={History}
              label="History"
              active={route === 'history'}
              collapsed={sidebarCollapsed}
              onClick={() => navigate('history')}
            />
            <SidebarItem
              icon={Clock}
              label="Backlog"
              active={route === 'backlog'}
              collapsed={sidebarCollapsed}
              badge={
                backlogGames.length > 0 ? formatNumber(backlogGames.length) : undefined
              }
              onClick={() => navigate('backlog')}
            />
            <SidebarItem
              icon={ArrowLeftRight}
              label="Compare"
              active={route === 'compare'}
              collapsed={sidebarCollapsed}
              onClick={() => navigate('compare')}
            />
            <SidebarItem
              icon={BarChart3}
              label="Statistics"
              active={route === 'statistics'}
              collapsed={sidebarCollapsed}
              onClick={() => navigate('statistics')}
            />
          </SidebarSection>

          <SidebarSection label="System" collapsed={sidebarCollapsed}>
            <SidebarItem
              icon={Settings}
              label="Settings"
              active={route === 'settings'}
              collapsed={sidebarCollapsed}
              onClick={() => navigate('settings')}
            />
          </SidebarSection>
        </nav>

        <div className="p-2.5 border-t border-white/[0.08] space-y-1.5 shrink-0">
          {!sidebarCollapsed && <PWAInstallButton compact={false} />}
          <button
            type="button"
            onClick={() => setSidebarCollapsed((prev) => !prev)}
            title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="hidden md:flex w-full items-center justify-center gap-2 px-3 py-2 rounded-md text-xs text-[#6E7681] hover:text-[#F0F2F4] hover:bg-[#1D2023] transition-colors cursor-pointer"
          >
            {sidebarCollapsed ? (
              <PanelLeftOpen className="w-4 h-4" />
            ) : (
              <>
                <PanelLeftClose className="w-4 h-4" />
                <span>Collapse</span>
              </>
            )}
          </button>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
        <header className="relative h-[58px] px-4 sm:px-6 flex items-center justify-between gap-4 bg-[#16181A]/90 backdrop-blur-md border-b border-white/[0.08] shrink-0 z-20">
          <div className="flex items-center gap-2.5 flex-1 min-w-0 max-w-md">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="md:hidden p-2 rounded-md text-[#9CA3AC] hover:text-[#F0F2F4] hover:bg-[#1D2023] cursor-pointer"
              aria-label="Open menu"
            >
              <Menu className="w-4 h-4" />
            </button>

            <div className="relative flex-1 min-w-0">
              <Search className="w-3.5 h-3.5 text-[#6E7681] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={searchInputRef}
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  const v = e.target.value;
                  setSearchQuery(v);
                  if (v.trim() && route !== 'library') {
                    navigate('library');
                  }
                }}
                placeholder="Search archive..."
                className="w-full bg-[#1D2023] border border-white/[0.08] rounded-md pl-9 pr-8 py-1.5 text-xs text-[#F0F2F4] placeholder-[#6E7681] focus:outline-none focus:border-white/25"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#6E7681] hover:text-[#F0F2F4] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              title="Command palette (Ctrl+Shift+P)"
              aria-label="Command palette"
              className="inline-flex items-center justify-center p-2 rounded-md bg-[#1D2023] hover:bg-[#24282C] border border-white/[0.08] text-[#9CA3AC] hover:text-[#F0F2F4] transition-colors cursor-pointer"
            >
              <Command className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={() => openAddGame()}
              title="Add game (Alt+N)"
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md text-xs font-semibold btn-primary cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Add Game</span>
            </button>
          </div>
        </header>

        <main
          ref={mainScrollRef}
          className="flex-1 overflow-y-auto px-5 sm:px-8 py-6"
        >
          {loading ? (
            <div className="h-full flex items-center justify-center text-xs text-[#6E7681]">
              Loading archive...
            </div>
          ) : (
            <>
              {/* HOME / DASHBOARD */}
              {route === 'dashboard' && (
                <div className="animate-fade-up space-y-7 pb-12 max-w-[1200px] mx-auto">
                  {games.length === 0 ? (
                    <div className="rounded-lg bg-[#1D2023] border border-white/[0.08] p-10 sm:p-16 text-center space-y-5 mt-4">
                      <div className="space-y-2 max-w-md mx-auto">
                        <h1 className="text-2xl font-bold text-[#F0F2F4]">
                          Your personal game archive
                        </h1>
                        <p className="text-sm text-[#9CA3AC] leading-6">
                          Catalog titles, developers, ownership formats, sessions, ratings,
                          and reference links offline on your device.
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                        <button
                          type="button"
                          onClick={() => openAddGame()}
                          className="inline-flex items-center gap-1.5 px-5 py-2 rounded-md text-xs font-semibold btn-primary cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          Add First Game
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleLoadSample()}
                          className="px-4 py-2 rounded-md text-xs font-medium text-[#D1D5DB] hover:text-[#F0F2F4] bg-[#24282C] hover:bg-[#2C3036] border border-white/[0.08] transition-colors cursor-pointer"
                        >
                          Load Sample Archive
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      {/* Featured Hero */}
                      {featuredGame && (
                        <section className="relative overflow-hidden rounded-lg border border-white/[0.08] min-h-[250px] sm:min-h-[280px] flex items-end bg-[#1D2023]">
                          {(featuredGame.background || featuredGame.cover) && (
                            <div
                              className="absolute inset-0 bg-cover bg-center opacity-30"
                              style={{
                                backgroundImage: `url('${
                                  featuredGame.background || featuredGame.cover
                                }')`,
                              }}
                            />
                          )}
                          <div className="absolute inset-0 bg-gradient-to-t from-[#16181A] via-[#16181A]/70 to-[#16181A]/30" />

                          <div className="relative p-6 sm:p-8 flex flex-col sm:flex-row sm:items-end justify-between gap-6 w-full">
                            <div className="flex items-end gap-5 min-w-0">
                              <CoverArt
                                title={featuredGame.title}
                                src={featuredGame.cover}
                                className="hidden sm:block w-[104px] aspect-[2/3] rounded-md border border-white/[0.1] shrink-0"
                              />
                              <div className="space-y-2 min-w-0">
                                <div className="flex flex-wrap items-center gap-2 text-xs">
                                  <span
                                    className={`font-medium ${
                                      STATUS_META[featuredGame.status].textClass
                                    }`}
                                  >
                                    {STATUS_META[featuredGame.status].label}
                                  </span>
                                  {featuredGame.releaseYear && (
                                    <>
                                      <span className="text-[#6E7681]" aria-hidden="true">·</span>
                                      <span className="text-[#9CA3AC] font-num">
                                        {featuredGame.releaseYear}
                                      </span>
                                    </>
                                  )}
                                  {featuredGame.platforms.length > 0 && (
                                    <>
                                      <span className="text-[#6E7681]" aria-hidden="true">·</span>
                                      <span className="text-[#9CA3AC]">
                                        {featuredGame.platforms.join(', ')}
                                      </span>
                                    </>
                                  )}
                                </div>
                                <h1 className="text-2xl sm:text-3xl font-bold text-[#F0F2F4] tracking-tight truncate">
                                  {featuredGame.title}
                                </h1>
                                <div className="flex flex-wrap items-center gap-4 text-xs text-[#9CA3AC]">
                                  <span className="font-num">
                                    {formatNumber(
                                      gameHoursMap.get(featuredGame.id) || 0,
                                      1
                                    )}
                                    h logged
                                  </span>
                                  {featuredGame.personalScore != null && (
                                    <span className="font-num">
                                      {formatNumber(featuredGame.personalScore, 1)} / 10
                                    </span>
                                  )}
                                  {featuredGame.developer && (
                                    <span>{featuredGame.developer}</span>
                                  )}
                                </div>
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-2 shrink-0">
                              <button
                                type="button"
                                onClick={() =>
                                  navigate('game', { gameId: featuredGame.id })
                                }
                                className="px-4 py-2 rounded-md text-xs font-semibold btn-primary cursor-pointer"
                              >
                                Open Details
                              </button>
                              <button
                                type="button"
                                onClick={() => openLogSession(featuredGame)}
                                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md text-xs font-medium bg-[#24282C] hover:bg-[#2C3036] text-[#F0F2F4] border border-white/[0.08] cursor-pointer"
                              >
                                <Plus className="w-3.5 h-3.5" />
                                Log Session
                              </button>
                            </div>
                          </div>
                        </section>
                      )}

                      {/* Archive Snapshot Strip */}
                      <section className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 pb-4 border-b border-white/[0.08] text-xs">
                        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-[#9CA3AC]">
                          <button
                            type="button"
                            onClick={() => {
                              setStatusFilter('all');
                              navigate('library');
                            }}
                            className="hover:text-[#F0F2F4] transition-colors cursor-pointer"
                          >
                            Titles{' '}
                            <strong className="font-num text-[#F0F2F4] font-semibold">
                              {formatNumber(games.length)}
                            </strong>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setStatusFilter('completed');
                              navigate('library');
                            }}
                            className="hover:text-[#F0F2F4] transition-colors cursor-pointer"
                          >
                            Completed{' '}
                            <strong className="font-num text-[#7AC491] font-semibold">
                              {formatNumber(statusCounts.completed)}
                            </strong>
                          </button>
                          <button
                            type="button"
                            onClick={() => navigate('backlog')}
                            className="hover:text-[#F0F2F4] transition-colors cursor-pointer"
                          >
                            Backlog{' '}
                            <strong className="font-num text-[#F0F2F4] font-semibold">
                              {formatNumber(backlogGames.length)}
                            </strong>
                          </button>
                          <button
                            type="button"
                            onClick={() => navigate('ips')}
                            className="hover:text-[#F0F2F4] transition-colors cursor-pointer"
                          >
                            Franchises{' '}
                            <strong className="font-num text-[#F0F2F4] font-semibold">
                              {formatNumber(ips.length)}
                            </strong>
                          </button>
                          <button
                            type="button"
                            onClick={() => navigate('statistics')}
                            className="hover:text-[#F0F2F4] transition-colors cursor-pointer"
                          >
                            Logged{' '}
                            <strong className="font-num text-[#F0F2F4] font-semibold">
                              {formatNumber(
                                experiences.reduce((s, e) => s + (e.hours || 0), 0),
                                1
                              )}
                              h
                            </strong>
                          </button>
                        </div>
                        {backlogGames.length > 0 && (
                          <button
                            type="button"
                            onClick={pickRandomBacklog}
                            className="inline-flex items-center gap-1.5 text-xs text-[#9CA3AC] hover:text-[#F0F2F4] transition-colors cursor-pointer"
                          >
                            <Shuffle className="w-3.5 h-3.5" />
                            <span>Pick from Backlog</span>
                          </button>
                        )}
                      </section>

                      {/* Recent Shelf */}
                      <section className="space-y-4">
                        <div className="flex items-center justify-between">
                          <h2 className="text-sm font-semibold text-[#F0F2F4]">
                            Recently Updated
                          </h2>
                          <button
                            type="button"
                            onClick={() => navigate('library')}
                            className="text-xs text-[#9CA3AC] hover:text-[#F0F2F4] cursor-pointer"
                          >
                            View library
                          </button>
                        </div>
                        <div className="flex gap-4 overflow-x-auto pb-2 -mx-1 px-1">
                          {recentGames.map((g) => (
                            <GamePosterCard
                              key={g.id}
                              game={g}
                              hours={gameHoursMap.get(g.id) || 0}
                              className="w-[146px] sm:w-[160px] shrink-0"
                              onOpen={() => navigate('game', { gameId: g.id })}
                              onEdit={() => openEditGame(g)}
                              onContextMenu={(e) => handleContextMenu(e, g)}
                            />
                          ))}
                        </div>
                      </section>

                      {/* Favorites Shelf */}
                      {favoriteGames.length > 0 && (
                        <section className="space-y-4">
                          <div className="flex items-center justify-between">
                            <h2 className="text-sm font-semibold text-[#F0F2F4]">
                              Favorites
                            </h2>
                            <button
                              type="button"
                              onClick={() => navigate('favorites')}
                              className="text-xs text-[#9CA3AC] hover:text-[#F0F2F4] cursor-pointer"
                            >
                              View all
                            </button>
                          </div>
                          <div className="flex gap-4 overflow-x-auto pb-2 -mx-1 px-1">
                            {favoriteGames.slice(0, 8).map((g) => (
                              <GamePosterCard
                                key={`fav-${g.id}`}
                                game={g}
                                hours={gameHoursMap.get(g.id) || 0}
                                className="w-[146px] sm:w-[160px] shrink-0"
                                onOpen={() => navigate('game', { gameId: g.id })}
                                onEdit={() => openEditGame(g)}
                                onContextMenu={(e) => handleContextMenu(e, g)}
                              />
                            ))}
                          </div>
                        </section>
                      )}

                      {/* Activity Feed */}
                      <section className="space-y-4">
                        <div className="flex items-center justify-between">
                          <h2 className="text-sm font-semibold text-[#F0F2F4]">
                            Recent Activity
                          </h2>
                          <button
                            type="button"
                            onClick={() => navigate('history')}
                            className="text-xs text-[#9CA3AC] hover:text-[#F0F2F4] cursor-pointer"
                          >
                            Full history
                          </button>
                        </div>
                        {sortedExperiences.length === 0 ? (
                          <div className="bg-[#1D2023] border border-white/[0.08] rounded-lg p-6 text-center text-xs text-[#6E7681]">
                            No sessions logged yet.
                          </div>
                        ) : (
                          <div className="bg-[#1D2023] border border-white/[0.08] rounded-lg divide-y divide-white/[0.06]">
                            {sortedExperiences.slice(0, 6).map((exp) => {
                              const g = gameMap.get(exp.gameId);
                              if (!g) return null;
                              return (
                                <button
                                  key={exp.id}
                                  type="button"
                                  onClick={() => navigate('game', { gameId: g.id })}
                                  className="w-full flex items-center justify-between gap-4 px-4 py-3 hover:bg-[#24282C]/60 text-left transition-colors cursor-pointer"
                                >
                                  <div className="flex items-center gap-3 min-w-0">
                                    <CoverArt
                                      title={g.title}
                                      src={g.cover}
                                      className="w-9 h-[50px] rounded shrink-0"
                                      placeholderTextClass="text-[10px]"
                                    />
                                    <div className="min-w-0">
                                      <div className="text-sm font-medium text-[#F0F2F4] truncate">
                                        {g.title}
                                      </div>
                                      <div className="text-xs text-[#9CA3AC] mt-0.5 truncate">
                                        {exp.notes || 'Session logged'}
                                      </div>
                                    </div>
                                  </div>
                                  <div className="text-right shrink-0 space-y-0.5">
                                    <div className="text-xs font-num text-[#D1D5DB]">
                                      {exp.hours != null ? `${formatNumber(exp.hours, 1)}h` : 'Logged'}
                                    </div>
                                    <div className="text-[11px] text-[#6E7681]">
                                      {timeAgo(exp.startedAt || exp.createdAt)}
                                    </div>
                                  </div>
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </section>
                    </>
                  )}
                </div>
              )}

              {/* LIBRARY */}
              {route === 'library' && (
                <div className="animate-fade-up space-y-5 pb-20 max-w-[1320px] mx-auto">
                  <div className="flex flex-col xl:flex-row xl:items-end justify-between gap-4 border-b border-white/[0.08]">
                    {/* Status Tabs */}
                    <div className="flex items-center gap-5 overflow-x-auto">
                      {(
                        [
                          { id: 'all', label: 'All' },
                          ...STATUS_ORDER.map((s) => ({
                            id: s,
                            label: STATUS_META[s].label,
                          })),
                        ] as { id: GameStatus | 'all'; label: string }[]
                      ).map((tab) => {
                        const active = statusFilter === tab.id;
                        return (
                          <button
                            key={tab.id}
                            type="button"
                            onClick={() => setStatusFilter(tab.id)}
                            className={`relative pb-3 text-xs font-medium whitespace-nowrap flex items-center gap-1.5 transition-colors cursor-pointer ${
                              active
                                ? 'text-[#F0F2F4]'
                                : 'text-[#6E7681] hover:text-[#9CA3AC]'
                            }`}
                          >
                            <span>{tab.label}</span>
                            <span className="text-[11px] font-num text-[#6E7681]">
                              {formatNumber(statusCounts[tab.id])}
                            </span>
                            {active && (
                              <span className="absolute left-0 right-0 bottom-0 h-[1.5px] bg-[#F0F2F4]" />
                            )}
                          </button>
                        );
                      })}
                    </div>

                    {/* Toolbar Controls */}
                    <div className="flex flex-wrap items-center gap-2 pb-2.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => setShowFilters((p) => !p)}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border text-xs transition-colors cursor-pointer ${
                          showFilters || activeFilterCount > 0
                            ? 'bg-[#2C3036] border-white/20 text-[#F0F2F4]'
                            : 'bg-[#1D2023] border-white/[0.08] text-[#9CA3AC] hover:text-[#F0F2F4]'
                        }`}
                      >
                        <SlidersHorizontal className="w-3.5 h-3.5" />
                        <span>
                          Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setSelectMode((p) => !p);
                          setSelectedIds([]);
                        }}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border text-xs transition-colors cursor-pointer ${
                          selectMode
                            ? 'bg-[#2C3036] border-white/20 text-[#F0F2F4]'
                            : 'bg-[#1D2023] border-white/[0.08] text-[#9CA3AC] hover:text-[#F0F2F4]'
                        }`}
                      >
                        <CheckSquare className="w-3.5 h-3.5" />
                        <span>{selectMode ? 'Done' : 'Select'}</span>
                      </button>

                      <select
                        value={sortBy}
                        onChange={(e) => setSortBy(e.target.value as SortOption)}
                        className="bg-[#1D2023] border border-white/[0.08] rounded-md px-2.5 py-1.5 text-xs text-[#D1D5DB] focus:outline-none focus:border-white/25"
                      >
                        <option value="updated-desc">Recently updated</option>
                        <option value="updated-asc">Oldest updated</option>
                        <option value="added-desc">Recently added</option>
                        <option value="title-asc">Title A–Z</option>
                        <option value="title-desc">Title Z–A</option>
                        <option value="year-desc">Release year (newest)</option>
                        <option value="year-asc">Release year (oldest)</option>
                        <option value="score-desc">Highest score</option>
                        <option value="score-asc">Lowest score</option>
                        <option value="hours-desc">Most hours</option>
                        <option value="price-desc">Highest price</option>
                      </select>

                      <div className="flex items-center bg-[#1D2023] border border-white/[0.08] rounded-md p-0.5">
                        <button
                          type="button"
                          onClick={() => setLibraryView('grid')}
                          title="Grid view"
                          className={`p-1.5 rounded cursor-pointer ${
                            libraryView === 'grid'
                              ? 'bg-[#2C3036] text-[#F0F2F4]'
                              : 'text-[#6E7681] hover:text-[#F0F2F4]'
                          }`}
                        >
                          <LayoutGrid className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setLibraryView('list')}
                          title="List view"
                          className={`p-1.5 rounded cursor-pointer ${
                            libraryView === 'list'
                              ? 'bg-[#2C3036] text-[#F0F2F4]'
                              : 'text-[#6E7681] hover:text-[#F0F2F4]'
                          }`}
                        >
                          <List className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Multi-Facet Filter Bar */}
                  {showFilters && (
                    <div className="flex flex-wrap items-center gap-3 p-3.5 rounded-lg bg-[#1D2023] border border-white/[0.08] animate-fade-up">
                      <label className="flex items-center gap-2 text-xs text-[#9CA3AC]">
                        <span>Platform</span>
                        <select
                          value={platformFilter}
                          onChange={(e) => setPlatformFilter(e.target.value)}
                          className="bg-[#16181A] border border-white/[0.08] rounded-md px-2.5 py-1 text-xs text-[#F0F2F4]"
                        >
                          <option value="all">All</option>
                          {availablePlatforms.map((p) => (
                            <option key={p} value={p}>
                              {p}
                            </option>
                          ))}
                        </select>
                      </label>

                      <label className="flex items-center gap-2 text-xs text-[#9CA3AC]">
                        <span>Format</span>
                        <select
                          value={formatFilter}
                          onChange={(e) =>
                            setFormatFilter(e.target.value as OwnershipFormat | 'all')
                          }
                          className="bg-[#16181A] border border-white/[0.08] rounded-md px-2.5 py-1 text-xs text-[#F0F2F4]"
                        >
                          <option value="all">All</option>
                          {OWNERSHIP_FORMATS.filter(Boolean).map((f) => (
                            <option key={f} value={f}>
                              {f}
                            </option>
                          ))}
                        </select>
                      </label>

                      <label className="flex items-center gap-2 text-xs text-[#9CA3AC]">
                        <span>Genre / Tag</span>
                        <select
                          value={tagFilter}
                          onChange={(e) => setTagFilter(e.target.value)}
                          className="bg-[#16181A] border border-white/[0.08] rounded-md px-2.5 py-1 text-xs text-[#F0F2F4]"
                        >
                          <option value="all">All</option>
                          {availableTags.map((t) => (
                            <option key={t} value={t}>
                              {t}
                            </option>
                          ))}
                        </select>
                      </label>

                      <label className="flex items-center gap-2 text-xs text-[#9CA3AC]">
                        <span>Archive Check</span>
                        <select
                          value={archiveCheckFilter}
                          onChange={(e) =>
                            setArchiveCheckFilter(
                              e.target.value as
                                | 'all'
                                | 'verified'
                                | 'unverified'
                                | 'missing-cover'
                                | 'missing-year'
                                | 'missing-dev'
                                | 'missing-price'
                                | 'has-dlcs'
                                | 'physical'
                            )
                          }
                          className="bg-[#16181A] border border-white/[0.08] rounded-md px-2.5 py-1 text-xs text-[#F0F2F4]"
                        >
                          <option value="all">All</option>
                          <option value="verified">Backup Verified</option>
                          <option value="unverified">Unverified Backup</option>
                          <option value="missing-cover">Missing Cover</option>
                          <option value="missing-year">Missing Year</option>
                          <option value="missing-dev">Missing Developer</option>
                          <option value="missing-price">Missing Price</option>
                          <option value="has-dlcs">Has DLCs</option>
                          <option value="physical">Physical Only</option>
                        </select>
                      </label>

                      {activeFilterCount > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            setPlatformFilter('all');
                            setFormatFilter('all');
                            setTagFilter('all');
                            setArchiveCheckFilter('all');
                          }}
                          className="text-xs text-[#9CA3AC] hover:text-[#F0F2F4] ml-auto cursor-pointer"
                        >
                          Reset filters
                        </button>
                      )}
                    </div>
                  )}

                  {/* Alphabet Jump Bar */}
                  {alphaMode && alphaGroups.length > 1 && (
                    <div className="flex flex-wrap items-center gap-1">
                      {alphaGroups.map(([letter]) => (
                        <button
                          key={letter}
                          type="button"
                          onClick={() => {
                            const el = document.getElementById(`alpha-${letter}`);
                            el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                          }}
                          className="w-7 h-7 rounded-md bg-[#1D2023] hover:bg-[#2C3036] border border-white/[0.06] text-xs font-medium text-[#9CA3AC] hover:text-[#F0F2F4] cursor-pointer"
                        >
                          {letter}
                        </button>
                      ))}
                    </div>
                  )}

                  {libraryGames.length === 0 ? (
                    <div className="bg-[#1D2023] border border-white/[0.08] rounded-lg py-16 text-center space-y-3">
                      <p className="text-xs text-[#9CA3AC]">
                        {games.length === 0
                          ? 'Your library is empty.'
                          : 'No games match the current filters.'}
                      </p>
                      <button
                        type="button"
                        onClick={() => openAddGame()}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md text-xs font-semibold btn-primary cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Add Game
                      </button>
                    </div>
                  ) : alphaMode ? (
                    <div className="space-y-8">
                      {alphaGroups.map(([letter, items]) => (
                        <div key={letter} id={`alpha-${letter}`} className="space-y-3">
                          <div className="flex items-center gap-2 border-b border-white/[0.08] pb-1.5">
                            <span className="text-sm font-semibold text-[#F0F2F4]">
                              {letter}
                            </span>
                            <span className="text-xs text-[#6E7681] font-num">
                              {formatNumber(items.length)}
                            </span>
                          </div>
                          {libraryView === 'grid' ? (
                            <div
                              className="grid gap-4"
                              style={{
                                gridTemplateColumns: `repeat(auto-fill, minmax(${LIBRARY_SIZE_PX[librarySize]}px, 1fr))`,
                              }}
                            >
                              {items.map((g) => (
                                <GamePosterCard
                                  key={g.id}
                                  game={g}
                                  hours={gameHoursMap.get(g.id) || 0}
                                  selectMode={selectMode}
                                  selected={selectedIds.includes(g.id)}
                                  onOpen={() =>
                                    selectMode
                                      ? toggleSelected(g.id)
                                      : navigate('game', { gameId: g.id })
                                  }
                                  onEdit={() => openEditGame(g)}
                                  onContextMenu={(e) => handleContextMenu(e, g)}
                                />
                              ))}
                            </div>
                          ) : (
                            <div className="bg-[#1D2023] border border-white/[0.08] rounded-lg divide-y divide-white/[0.06]">
                              {items.map((g) => (
                                <GameListRow
                                  key={g.id}
                                  game={g}
                                  hours={gameHoursMap.get(g.id) || 0}
                                  ipName={g.ipId ? ipMap.get(g.ipId)?.name || '' : ''}
                                  selectMode={selectMode}
                                  selected={selectedIds.includes(g.id)}
                                  onOpen={() =>
                                    selectMode
                                      ? toggleSelected(g.id)
                                      : navigate('game', { gameId: g.id })
                                  }
                                  onEdit={() => openEditGame(g)}
                                  onContextMenu={(e) => handleContextMenu(e, g)}
                                />
                              ))}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  ) : libraryView === 'grid' ? (
                    <div
                      className="grid gap-4"
                      style={{
                        gridTemplateColumns: `repeat(auto-fill, minmax(${LIBRARY_SIZE_PX[librarySize]}px, 1fr))`,
                      }}
                    >
                      {libraryGames.map((g) => (
                        <GamePosterCard
                          key={g.id}
                          game={g}
                          hours={gameHoursMap.get(g.id) || 0}
                          selectMode={selectMode}
                          selected={selectedIds.includes(g.id)}
                          onOpen={() =>
                            selectMode
                              ? toggleSelected(g.id)
                              : navigate('game', { gameId: g.id })
                          }
                          onEdit={() => openEditGame(g)}
                          onContextMenu={(e) => handleContextMenu(e, g)}
                        />
                      ))}
                    </div>
                  ) : (
                    <div className="bg-[#1D2023] border border-white/[0.08] rounded-lg divide-y divide-white/[0.06]">
                      {libraryGames.map((g) => (
                        <GameListRow
                          key={g.id}
                          game={g}
                          hours={gameHoursMap.get(g.id) || 0}
                          ipName={g.ipId ? ipMap.get(g.ipId)?.name || '' : ''}
                          selectMode={selectMode}
                          selected={selectedIds.includes(g.id)}
                          onOpen={() =>
                            selectMode
                              ? toggleSelected(g.id)
                              : navigate('game', { gameId: g.id })
                          }
                          onEdit={() => openEditGame(g)}
                          onContextMenu={(e) => handleContextMenu(e, g)}
                        />
                      ))}
                    </div>
                  )}

                  {/* Bulk Edit Action Bar */}
                  {selectMode && selectedIds.length > 0 && (
                    <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-40 flex flex-wrap items-center gap-2 px-4 py-2.5 rounded-lg bg-[#24282C] border border-white/[0.14] shadow-2xl text-xs animate-fade-up">
                      <span className="font-num font-semibold text-[#F0F2F4] mr-1">
                        {selectedIds.length} selected
                      </span>
                      <select
                        defaultValue=""
                        onChange={(e) => {
                          const v = e.target.value as GameStatus;
                          if (v) void handleBulkStatus(v);
                        }}
                        className="bg-[#16181A] border border-white/[0.1] rounded px-2 py-1 text-xs text-[#F0F2F4]"
                      >
                        <option value="" disabled>
                          Set status...
                        </option>
                        {STATUS_ORDER.map((s) => (
                          <option key={s} value={s}>
                            {STATUS_META[s].label}
                          </option>
                        ))}
                      </select>
                      {ips.length > 0 && (
                        <select
                          defaultValue=""
                          onChange={(e) => {
                            const v = e.target.value;
                            if (!v) return;
                            void handleBulkAssignFranchise(v === '__clear__' ? null : v);
                          }}
                          className="bg-[#16181A] border border-white/[0.1] rounded px-2 py-1 text-xs text-[#F0F2F4]"
                        >
                          <option value="" disabled>
                            Franchise...
                          </option>
                          {ips
                            .slice()
                            .sort((a, b) => a.name.localeCompare(b.name, 'en'))
                            .map((ip) => (
                              <option key={ip.id} value={ip.id}>
                                {ip.name}
                              </option>
                            ))}
                          <option value="__clear__">Remove franchise</option>
                        </select>
                      )}
                      {customLists.length > 0 && (
                        <select
                          defaultValue=""
                          onChange={(e) => {
                            const v = e.target.value;
                            if (v) void handleBulkAddToList(v);
                          }}
                          className="bg-[#16181A] border border-white/[0.1] rounded px-2 py-1 text-xs text-[#F0F2F4]"
                        >
                          <option value="" disabled>
                            Add to list...
                          </option>
                          {customLists.map((lst) => (
                            <option key={lst.id} value={lst.id}>
                              {lst.name}
                            </option>
                          ))}
                        </select>
                      )}
                      <button
                        type="button"
                        onClick={() => void handleBulkFavorite(true)}
                        className="px-2.5 py-1 rounded bg-[#16181A] hover:bg-[#2C3036] text-[#E3B864] cursor-pointer"
                      >
                        Favorite
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleBulkFavorite(false)}
                        className="px-2.5 py-1 rounded bg-[#16181A] hover:bg-[#2C3036] text-[#9CA3AC] cursor-pointer"
                      >
                        Unstar
                      </button>
                      <button
                        type="button"
                        onClick={handleBulkDelete}
                        className="px-2.5 py-1 rounded bg-[#D96B6B]/15 hover:bg-[#D96B6B]/25 text-[#E89B9B] cursor-pointer"
                      >
                        Delete
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* FAVORITES */}
              {route === 'favorites' && (
                <div className="animate-fade-up space-y-6 pb-12 max-w-[1320px] mx-auto">
                  <div>
                    <h1 className="text-2xl font-bold text-[#F0F2F4]">Favorites</h1>
                    <p className="text-xs text-[#9CA3AC] mt-1 font-num">
                      {formatNumber(favoriteGames.length)} starred{' '}
                      {favoriteGames.length === 1 ? 'title' : 'titles'}
                    </p>
                  </div>
                  {favoriteGames.length === 0 ? (
                    <div className="bg-[#1D2023] border border-white/[0.08] rounded-lg py-16 text-center text-xs text-[#6E7681]">
                      No favorite games yet. Star a game from its detail page or right-click menu.
                    </div>
                  ) : (
                    <div
                      className="grid gap-4"
                      style={{
                        gridTemplateColumns: `repeat(auto-fill, minmax(${LIBRARY_SIZE_PX[librarySize]}px, 1fr))`,
                      }}
                    >
                      {favoriteGames.map((g) => (
                        <GamePosterCard
                          key={g.id}
                          game={g}
                          hours={gameHoursMap.get(g.id) || 0}
                          onOpen={() => navigate('game', { gameId: g.id })}
                          onEdit={() => openEditGame(g)}
                          onContextMenu={(e) => handleContextMenu(e, g)}
                        />
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* FRANCHISES GRID */}
              {route === 'ips' && (() => {
                const enriched = ips
                  .map((ip) => {
                    const linked = games.filter((g) => g.ipId === ip.id);
                    const completed = linked.filter((g) => g.status === 'completed').length;
                    const hours = linked.reduce(
                      (s, g) => s + (gameHoursMap.get(g.id) || 0),
                      0
                    );
                    const scored = linked.filter((g) => g.personalScore != null);
                    const avg =
                      scored.length > 0
                        ? scored.reduce((s, g) => s + (g.personalScore || 0), 0) /
                          scored.length
                        : null;
                    const years = linked
                      .map((g) => g.releaseYear)
                      .filter((y): y is number => y != null)
                      .sort((a, b) => a - b);
                    const yearSpan =
                      years.length === 0
                        ? ''
                        : years[0] === years[years.length - 1]
                          ? String(years[0])
                          : `${years[0]}–${years[years.length - 1]}`;
                    return { ip, linked, completed, hours, avg, yearSpan };
                  })
                  .filter((item) => {
                    const q = ipSearch.trim().toLowerCase();
                    if (!q) return true;
                    return (
                      item.ip.name.toLowerCase().includes(q) ||
                      (item.ip.description || '').toLowerCase().includes(q)
                    );
                  })
                  .sort((a, b) => {
                    if (ipSort === 'name') return a.ip.name.localeCompare(b.ip.name, 'en');
                    if (ipSort === 'hours') return b.hours - a.hours;
                    if (ipSort === 'score') return (b.avg ?? -1) - (a.avg ?? -1);
                    return b.linked.length - a.linked.length || a.ip.name.localeCompare(b.ip.name, 'en');
                  });

                return (
                  <div className="animate-fade-up space-y-6 pb-12 max-w-[1200px] mx-auto">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h1 className="text-2xl font-bold text-[#F0F2F4]">Franchises</h1>
                        <p className="text-xs text-[#9CA3AC] mt-1">
                          Track game series, completion progress, and chronological timelines.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={openAddIp}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md text-xs font-semibold btn-primary cursor-pointer"
                      >
                        <FolderPlus className="w-3.5 h-3.5" />
                        New Franchise
                      </button>
                    </div>

                    {ips.length > 0 && (
                      <div className="flex flex-wrap items-center gap-2.5">
                        <input
                          type="text"
                          value={ipSearch}
                          onChange={(e) => setIpSearch(e.target.value)}
                          placeholder="Filter franchises..."
                          className="bg-[#1D2023] border border-white/[0.08] rounded-md px-3 py-1.5 text-xs text-[#F0F2F4] placeholder-[#6E7681] focus:outline-none focus:border-white/25 w-full sm:w-[240px]"
                        />
                        <select
                          value={ipSort}
                          onChange={(e) =>
                            setIpSort(e.target.value as 'count' | 'name' | 'hours' | 'score')
                          }
                          className="bg-[#1D2023] border border-white/[0.08] rounded-md px-2.5 py-1.5 text-xs text-[#D1D5DB] focus:outline-none focus:border-white/25"
                        >
                          <option value="count">Most titles</option>
                          <option value="name">Alphabetical</option>
                          <option value="hours">Most hours</option>
                          <option value="score">Highest avg score</option>
                        </select>
                      </div>
                    )}

                    {ips.length === 0 ? (
                      <div className="bg-[#1D2023] border border-white/[0.08] rounded-lg py-16 text-center space-y-3">
                        <p className="text-xs text-[#9CA3AC]">No franchises yet.</p>
                        <button
                          type="button"
                          onClick={openAddIp}
                          className="px-4 py-2 rounded-md text-xs font-semibold btn-primary cursor-pointer"
                        >
                          Create First Franchise
                        </button>
                      </div>
                    ) : enriched.length === 0 ? (
                      <div className="bg-[#1D2023] border border-white/[0.08] rounded-lg py-12 text-center text-xs text-[#6E7681]">
                        No franchises match your filter.
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                        {enriched.map(({ ip, linked, completed, hours, avg, yearSpan }) => {
                          const pct =
                            linked.length > 0
                              ? Math.round((completed / linked.length) * 100)
                              : 0;
                          return (
                            <button
                              key={ip.id}
                              type="button"
                              onClick={() => {
                                setAddToIpGameId('');
                                navigate('ip', { ipId: ip.id });
                              }}
                              className="group bg-[#1D2023] border border-white/[0.08] hover:border-white/20 rounded-lg overflow-hidden text-left transition-colors flex flex-col cursor-pointer"
                            >
                              <div className="relative h-[126px] bg-[#24282C] overflow-hidden">
                                {(ip.background || ip.cover) && (
                                  <img
                                    src={ip.background || ip.cover}
                                    alt={ip.name}
                                    referrerPolicy="no-referrer"
                                    className="w-full h-full object-cover opacity-55 group-hover:scale-[1.03] transition-transform duration-200"
                                  />
                                )}
                                <div className="absolute inset-0 bg-gradient-to-t from-[#1D2023] via-[#1D2023]/35 to-transparent" />
                                {yearSpan && (
                                  <span className="absolute top-3 left-3 text-[11px] font-num text-[#D1D5DB]/90 bg-[#16181A]/75 px-2 py-0.5 rounded">
                                    {yearSpan}
                                  </span>
                                )}
                              </div>
                              <div className="p-4 flex-1 flex flex-col justify-between gap-4">
                                <div className="space-y-1.5">
                                  <div className="flex items-start justify-between gap-2">
                                    <h3 className="text-sm font-semibold text-[#F0F2F4] truncate">
                                      {ip.name}
                                    </h3>
                                    {avg != null && (
                                      <span className="text-[11px] font-num text-[#D1D5DB] shrink-0">
                                        {formatNumber(avg, 1)}
                                      </span>
                                    )}
                                  </div>
                                  {ip.description && (
                                    <p className="text-xs text-[#9CA3AC] line-clamp-2 leading-5">
                                      {ip.description}
                                    </p>
                                  )}
                                </div>

                                <div className="space-y-2.5">
                                  <div className="flex items-center justify-between gap-3">
                                    <div className="flex -space-x-2">
                                      {linked.slice(0, 4).map((g) => (
                                        <CoverArt
                                          key={g.id}
                                          title={g.title}
                                          src={g.cover}
                                          className="w-7 h-10 rounded border border-[#1D2023]"
                                          placeholderTextClass="text-[8px]"
                                        />
                                      ))}
                                      {linked.length === 0 && (
                                        <span className="text-[11px] text-[#6E7681]">
                                          No titles yet
                                        </span>
                                      )}
                                    </div>
                                    <div className="text-right text-[11px] text-[#9CA3AC] font-num space-y-0.5 shrink-0">
                                      <div className="text-[#F0F2F4]">
                                        {formatNumber(linked.length)}{' '}
                                        {linked.length === 1 ? 'title' : 'titles'}
                                      </div>
                                      <div>{formatNumber(hours, 1)}h</div>
                                    </div>
                                  </div>

                                  {linked.length > 0 && (
                                    <div className="space-y-1">
                                      <div className="h-[2px] w-full bg-white/[0.08] rounded-full overflow-hidden">
                                        <div
                                          className="h-full bg-[#5FB37A] transition-all duration-200"
                                          style={{ width: `${pct}%` }}
                                        />
                                      </div>
                                      <div className="flex items-center justify-between text-[10px] text-[#6E7681] font-num">
                                        <span>
                                          {completed} / {linked.length} completed
                                        </span>
                                        <span>{pct}%</span>
                                      </div>
                                    </div>
                                  )}
                                </div>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* FRANCHISE DETAIL */}
              {route === 'ip' && (
                <div className="animate-fade-up pb-12 max-w-[1200px] mx-auto">
                  {!selectedIp ? (
                    <div className="py-16 text-center space-y-3">
                      <p className="text-xs text-[#9CA3AC]">Franchise not found.</p>
                      <button
                        type="button"
                        onClick={() => navigate('ips')}
                        className="px-4 py-2 rounded-md text-xs bg-[#24282C] text-[#F0F2F4] cursor-pointer"
                      >
                        Back to Franchises
                      </button>
                    </div>
                  ) : (
                    (() => {
                      const linked = games.filter((g) => g.ipId === selectedIp.id);
                      const timelineGames = [...linked].sort((a, b) => {
                        const ya = a.releaseYear ?? 9999;
                        const yb = b.releaseYear ?? 9999;
                        if (ya !== yb) return ya - yb;
                        return a.title.localeCompare(b.title, 'en');
                      });
                      const availableGames = games
                        .filter((g) => g.ipId !== selectedIp.id)
                        .sort((a, b) => a.title.localeCompare(b.title, 'en'));
                      const completedCount = linked.filter(
                        (g) => g.status === 'completed'
                      ).length;
                      const pct =
                        linked.length > 0
                          ? Math.round((completedCount / linked.length) * 100)
                          : 0;
                      const hours = linked.reduce(
                        (s, g) => s + (gameHoursMap.get(g.id) || 0),
                        0
                      );
                      const scored = linked.filter((g) => g.personalScore != null);
                      const avg =
                        scored.length > 0
                          ? scored.reduce((s, g) => s + (g.personalScore || 0), 0) /
                            scored.length
                          : null;
                      const priced = linked.filter((g) => g.pricePaid != null);
                      const totalSpent = priced.reduce(
                        (s, g) => s + (g.pricePaid || 0),
                        0
                      );
                      const years = linked
                        .map((g) => g.releaseYear)
                        .filter((y): y is number => y != null)
                        .sort((a, b) => a - b);
                      const yearSpan =
                        years.length === 0
                          ? null
                          : years[0] === years[years.length - 1]
                            ? String(years[0])
                            : `${years[0]}–${years[years.length - 1]}`;

                      return (
                        <div className="space-y-6">
                          <div className="relative overflow-hidden -mx-5 sm:-mx-8 -mt-6 px-5 sm:px-8 pt-6 pb-8 border-b border-white/[0.08]">
                            {(selectedIp.background || selectedIp.cover) && (
                              <div
                                className="absolute inset-0 bg-cover bg-center opacity-20"
                                style={{
                                  backgroundImage: `url('${
                                    selectedIp.background || selectedIp.cover
                                  }')`,
                                }}
                              />
                            )}
                            <div className="absolute inset-0 bg-gradient-to-t from-[#16181A] via-[#16181A]/85 to-[#16181A]/60" />
                            <div className="relative space-y-4">
                              <button
                                type="button"
                                onClick={() => navigate('ips')}
                                className="inline-flex items-center gap-1.5 text-xs text-[#9CA3AC] hover:text-[#F0F2F4] cursor-pointer"
                              >
                                <ArrowLeft className="w-3.5 h-3.5" />
                                Franchises
                              </button>

                              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                                <div className="space-y-2 max-w-2xl">
                                  <div className="flex flex-wrap items-baseline gap-3">
                                    <h1 className="text-3xl font-bold text-[#F0F2F4]">
                                      {selectedIp.name}
                                    </h1>
                                    {yearSpan && (
                                      <span className="text-sm font-num text-[#6E7681]">
                                        {yearSpan}
                                      </span>
                                    )}
                                  </div>
                                  {selectedIp.description && (
                                    <p className="text-sm text-[#9CA3AC] leading-6">
                                      {selectedIp.description}
                                    </p>
                                  )}
                                  <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 pt-1 text-xs text-[#9CA3AC]">
                                    <span className="font-num">
                                      <strong className="text-[#F0F2F4]">
                                        {formatNumber(linked.length)}
                                      </strong>{' '}
                                      {linked.length === 1 ? 'title' : 'titles'}
                                    </span>
                                    <span className="font-num">
                                      Completed{' '}
                                      <strong className="text-[#7AC491]">
                                        {completedCount}/{linked.length} ({pct}%)
                                      </strong>
                                    </span>
                                    <span className="font-num">
                                      <strong className="text-[#F0F2F4]">
                                        {formatNumber(hours, 1)}h
                                      </strong>{' '}
                                      logged
                                    </span>
                                    <span className="font-num">
                                      Avg score{' '}
                                      <strong className="text-[#F0F2F4]">
                                        {avg != null ? formatNumber(avg, 1) : '—'}
                                      </strong>
                                    </span>
                                    {priced.length > 0 && (
                                      <span className="font-num">
                                        Spent{' '}
                                        <strong className="text-[#F0F2F4]">
                                          {formatCurrency(totalSpent)}
                                        </strong>
                                      </span>
                                    )}
                                  </div>
                                </div>

                                <div className="flex flex-wrap items-center gap-2 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => openAddGame(selectedIp.id)}
                                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md text-xs font-semibold btn-primary cursor-pointer"
                                  >
                                    <Plus className="w-3.5 h-3.5" />
                                    New Game
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => openEditIp(selectedIp)}
                                    className="px-3.5 py-2 rounded-md text-xs bg-[#24282C] hover:bg-[#2C3036] text-[#F0F2F4] border border-white/[0.08] cursor-pointer"
                                  >
                                    Edit
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => requestDeleteIp(selectedIp)}
                                    className="px-3.5 py-2 rounded-md text-xs text-[#D96B6B] hover:bg-[#D96B6B]/10 cursor-pointer"
                                  >
                                    Delete
                                  </button>
                                </div>
                              </div>
                            </div>
                          </div>

                          {/* Franchise Toolbar: Attach Existing + View Toggle */}
                          <div className="flex flex-wrap items-center justify-between gap-3">
                            {availableGames.length > 0 ? (
                              <div className="flex flex-wrap items-center gap-2">
                                <select
                                  value={addToIpGameId}
                                  onChange={(e) => setAddToIpGameId(e.target.value)}
                                  className="bg-[#1D2023] border border-white/[0.08] rounded-md px-3 py-1.5 text-xs text-[#F0F2F4] min-w-[210px] focus:outline-none focus:border-[#5B9BF0]"
                                >
                                  <option value="">Attach existing game...</option>
                                  {availableGames.map((g) => (
                                    <option key={g.id} value={g.id}>
                                      {g.title}
                                      {g.releaseYear ? ` (${g.releaseYear})` : ''}
                                    </option>
                                  ))}
                                </select>
                                <button
                                  type="button"
                                  disabled={!addToIpGameId}
                                  onClick={() => {
                                    if (!addToIpGameId) return;
                                    void handleAssignGameFranchise(
                                      addToIpGameId,
                                      selectedIp.id
                                    );
                                    setAddToIpGameId('');
                                  }}
                                  className="px-3 py-1.5 rounded-md text-xs font-medium bg-[#24282C] hover:bg-[#2C3036] text-[#F0F2F4] border border-white/[0.08] disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                                >
                                  Add
                                </button>
                              </div>
                            ) : (
                              <div />
                            )}

                            {linked.length > 0 && (
                              <div className="flex items-center bg-[#1D2023] border border-white/[0.08] rounded-md p-0.5 text-xs">
                                <button
                                  type="button"
                                  onClick={() => setIpViewMode('grid')}
                                  className={`px-3 py-1 rounded cursor-pointer transition-colors ${
                                    ipViewMode === 'grid'
                                      ? 'bg-[#2C3036] text-[#F0F2F4]'
                                      : 'text-[#6E7681] hover:text-[#F0F2F4]'
                                  }`}
                                >
                                  Grid
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setIpViewMode('timeline')}
                                  className={`px-3 py-1 rounded cursor-pointer transition-colors ${
                                    ipViewMode === 'timeline'
                                      ? 'bg-[#2C3036] text-[#F0F2F4]'
                                      : 'text-[#6E7681] hover:text-[#F0F2F4]'
                                  }`}
                                >
                                  Timeline
                                </button>
                              </div>
                            )}
                          </div>

                          {linked.length === 0 ? (
                            <div className="bg-[#1D2023] border border-white/[0.08] rounded-lg py-12 text-center text-xs text-[#6E7681]">
                              No games linked to this franchise yet. Attach an existing title above or add a new game.
                            </div>
                          ) : ipViewMode === 'grid' ? (
                            <div
                              className="grid gap-4"
                              style={{
                                gridTemplateColumns: `repeat(auto-fill, minmax(${LIBRARY_SIZE_PX[librarySize]}px, 1fr))`,
                              }}
                            >
                              {timelineGames.map((g) => (
                                <GamePosterCard
                                  key={g.id}
                                  game={g}
                                  hours={gameHoursMap.get(g.id) || 0}
                                  onOpen={() => navigate('game', { gameId: g.id })}
                                  onEdit={() => openEditGame(g)}
                                  onContextMenu={(e) => handleContextMenu(e, g)}
                                />
                              ))}
                            </div>
                          ) : (
                            <div className="bg-[#1D2023] border border-white/[0.08] rounded-lg divide-y divide-white/[0.06]">
                              {timelineGames.map((g) => {
                                const hrs = gameHoursMap.get(g.id) || 0;
                                return (
                                  <div
                                    key={g.id}
                                    className="flex items-center justify-between gap-4 px-4 py-3 hover:bg-[#24282C]/40 transition-colors"
                                  >
                                    <div className="flex items-center gap-4 min-w-0 flex-1">
                                      <div className="w-12 text-xs font-num font-semibold text-[#9CA3AC] shrink-0">
                                        {g.releaseYear || '—'}
                                      </div>
                                      <button
                                        type="button"
                                        onClick={() => navigate('game', { gameId: g.id })}
                                        className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                                      >
                                        <CoverArt
                                          title={g.title}
                                          src={g.cover}
                                          className="w-9 h-[50px] rounded shrink-0"
                                          placeholderTextClass="text-[10px]"
                                        />
                                        <div className="min-w-0">
                                          <div className="text-sm font-medium text-[#F0F2F4] truncate">
                                            {g.title}
                                          </div>
                                          <div className="text-xs text-[#6E7681] mt-0.5 truncate">
                                            <span className={STATUS_META[g.status].textClass}>
                                              {STATUS_META[g.status].label}
                                            </span>
                                            {g.edition && <span> · {g.edition}</span>}
                                            {hrs > 0 && (
                                              <span className="font-num">
                                                {' '}
                                                · {formatNumber(hrs, 1)}h
                                              </span>
                                            )}
                                            {g.personalScore != null && (
                                              <span className="font-num">
                                                {' '}
                                                · {formatNumber(g.personalScore, 1)}/10
                                              </span>
                                            )}
                                          </div>
                                        </div>
                                      </button>
                                    </div>
                                    <button
                                      type="button"
                                      onClick={() => void handleAssignGameFranchise(g.id, null)}
                                      title="Remove from franchise"
                                      aria-label="Remove from franchise"
                                      className="p-1.5 rounded text-[#6E7681] hover:text-[#D96B6B] hover:bg-[#D96B6B]/10 cursor-pointer shrink-0"
                                    >
                                      <X className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      );
                    })()
                  )}
                </div>
              )}

              {/* CUSTOM LISTS GRID */}
              {route === 'lists' && (
                <div className="animate-fade-up space-y-6 pb-12 max-w-[1200px] mx-auto">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h1 className="text-2xl font-bold text-[#F0F2F4]">Lists</h1>
                      <p className="text-xs text-[#9CA3AC] mt-1">
                        Freeform shelves and ranked lists separate from franchise collections.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={openAddList}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md text-xs font-semibold btn-primary cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      New List
                    </button>
                  </div>

                  {customLists.length === 0 ? (
                    <div className="bg-[#1D2023] border border-white/[0.08] rounded-lg py-16 text-center space-y-3">
                      <p className="text-xs text-[#9CA3AC]">No custom lists yet.</p>
                      <button
                        type="button"
                        onClick={openAddList}
                        className="px-4 py-2 rounded-md text-xs font-semibold btn-primary cursor-pointer"
                      >
                        Create First List
                      </button>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                      {customLists.map((lst) => {
                        const listGames = lst.gameIds
                          .map((id) => gameMap.get(id))
                          .filter((g): g is GameRecord => Boolean(g));
                        return (
                          <button
                            key={lst.id}
                            type="button"
                            onClick={() => navigate('list', { listId: lst.id })}
                            className="group bg-[#1D2023] border border-white/[0.08] hover:border-white/20 rounded-lg p-5 text-left transition-colors flex flex-col justify-between gap-5 cursor-pointer"
                          >
                            <div className="space-y-1.5">
                              <div className="flex items-center justify-between gap-2">
                                <h3 className="text-sm font-semibold text-[#F0F2F4] truncate">
                                  {lst.name}
                                </h3>
                                {lst.isRanked && (
                                  <span className="text-[11px] text-[#7AB0F5] shrink-0">
                                    Ranked
                                  </span>
                                )}
                              </div>
                              {lst.description && (
                                <p className="text-xs text-[#9CA3AC] line-clamp-2 leading-5">
                                  {lst.description}
                                </p>
                              )}
                            </div>

                            <div className="flex items-end justify-between gap-3">
                              <div className="flex -space-x-2">
                                {listGames.slice(0, 4).map((g) => (
                                  <CoverArt
                                    key={g.id}
                                    title={g.title}
                                    src={g.cover}
                                    className="w-8 h-12 rounded border border-[#1D2023]"
                                    placeholderTextClass="text-[9px]"
                                  />
                                ))}
                                {listGames.length === 0 && (
                                  <span className="text-[11px] text-[#6E7681]">Empty shelf</span>
                                )}
                              </div>
                              <span className="text-xs font-num text-[#9CA3AC] shrink-0">
                                {formatNumber(listGames.length)}{' '}
                                {listGames.length === 1 ? 'title' : 'titles'}
                              </span>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* CUSTOM LIST DETAIL */}
              {route === 'list' && (
                <div className="animate-fade-up pb-12 max-w-[1040px] mx-auto">
                  {!selectedList ? (
                    <div className="py-16 text-center space-y-3">
                      <p className="text-xs text-[#9CA3AC]">List not found.</p>
                      <button
                        type="button"
                        onClick={() => navigate('lists')}
                        className="px-4 py-2 rounded-md text-xs bg-[#24282C] text-[#F0F2F4] cursor-pointer"
                      >
                        Back to Lists
                      </button>
                    </div>
                  ) : (
                    (() => {
                      const listGames = selectedList.gameIds
                        .map((id) => gameMap.get(id))
                        .filter((g): g is GameRecord => Boolean(g));
                      const availableToAdd = games
                        .filter((g) => !selectedList.gameIds.includes(g.id))
                        .sort((a, b) => a.title.localeCompare(b.title, 'en'));

                      return (
                        <div className="space-y-6">
                          <div className="space-y-4 pb-6 border-b border-white/[0.08]">
                            <button
                              type="button"
                              onClick={() => navigate('lists')}
                              className="inline-flex items-center gap-1.5 text-xs text-[#9CA3AC] hover:text-[#F0F2F4] cursor-pointer"
                            >
                              <ArrowLeft className="w-3.5 h-3.5" />
                              Lists
                            </button>

                            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                              <div className="space-y-1.5 max-w-2xl">
                                <div className="flex items-center gap-2.5">
                                  <h1 className="text-2xl sm:text-3xl font-bold text-[#F0F2F4]">
                                    {selectedList.name}
                                  </h1>
                                  {selectedList.isRanked && (
                                    <span className="text-xs text-[#7AB0F5]">Ranked</span>
                                  )}
                                </div>
                                {selectedList.description && (
                                  <p className="text-sm text-[#9CA3AC] leading-6">
                                    {selectedList.description}
                                  </p>
                                )}
                                <p className="text-xs text-[#6E7681] font-num">
                                  {formatNumber(listGames.length)}{' '}
                                  {listGames.length === 1 ? 'title' : 'titles'}
                                </p>
                              </div>

                              <div className="flex flex-wrap items-center gap-2 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => openEditList(selectedList)}
                                  className="px-3.5 py-2 rounded-md text-xs bg-[#24282C] hover:bg-[#2C3036] text-[#F0F2F4] border border-white/[0.08] cursor-pointer"
                                >
                                  Edit
                                </button>
                                <button
                                  type="button"
                                  onClick={() => requestDeleteCustomList(selectedList)}
                                  className="px-3.5 py-2 rounded-md text-xs text-[#D96B6B] hover:bg-[#D96B6B]/10 cursor-pointer"
                                >
                                  Delete
                                </button>
                              </div>
                            </div>

                            {availableToAdd.length > 0 && (
                              <div className="flex flex-wrap items-center gap-2 pt-2">
                                <select
                                  value={addToListGameId}
                                  onChange={(e) => setAddToListGameId(e.target.value)}
                                  className="bg-[#1D2023] border border-white/[0.08] rounded-md px-3 py-1.5 text-xs text-[#F0F2F4] min-w-[220px] focus:outline-none focus:border-[#5B9BF0]"
                                >
                                  <option value="">Select a game to add...</option>
                                  {availableToAdd.map((g) => (
                                    <option key={g.id} value={g.id}>
                                      {g.title}
                                    </option>
                                  ))}
                                </select>
                                <button
                                  type="button"
                                  disabled={!addToListGameId}
                                  onClick={() => {
                                    if (!addToListGameId) return;
                                    void handleToggleListMembership(
                                      selectedList.id,
                                      addToListGameId
                                    );
                                    setAddToListGameId('');
                                  }}
                                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md text-xs font-semibold btn-primary cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                                >
                                  <Plus className="w-3.5 h-3.5" />
                                  Add to List
                                </button>
                              </div>
                            )}
                          </div>

                          {listGames.length === 0 ? (
                            <div className="bg-[#1D2023] border border-white/[0.08] rounded-lg py-14 text-center text-xs text-[#6E7681]">
                              No games in this list yet. Add a title using the selector above or from any game detail page.
                            </div>
                          ) : (
                            <div className="bg-[#1D2023] border border-white/[0.08] rounded-lg divide-y divide-white/[0.06]">
                              {listGames.map((g, idx) => (
                                <div
                                  key={g.id}
                                  className="flex items-center justify-between gap-4 px-4 py-3 hover:bg-[#24282C]/40 transition-colors"
                                >
                                  <div className="flex items-center gap-3.5 min-w-0 flex-1">
                                    {selectedList.isRanked && (
                                      <span className="w-8 text-xs font-num font-semibold text-[#7AB0F5] shrink-0">
                                        #{idx + 1}
                                      </span>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() => navigate('game', { gameId: g.id })}
                                      className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                                    >
                                      <CoverArt
                                        title={g.title}
                                        src={g.cover}
                                        className="w-9 h-[50px] rounded shrink-0"
                                        placeholderTextClass="text-[10px]"
                                      />
                                      <div className="min-w-0">
                                        <div className="text-sm font-medium text-[#F0F2F4] truncate">
                                          {g.title}
                                        </div>
                                        <div className="text-xs text-[#6E7681] mt-0.5 truncate">
                                          <span className={STATUS_META[g.status].textClass}>
                                            {STATUS_META[g.status].label}
                                          </span>
                                          {g.personalScore != null && (
                                            <span className="font-num">
                                              {' '}
                                              · {formatNumber(g.personalScore, 1)}/10
                                            </span>
                                          )}
                                          {(gameHoursMap.get(g.id) || 0) > 0 && (
                                            <span className="font-num">
                                              {' '}
                                              · {formatNumber(gameHoursMap.get(g.id) || 0, 1)}h
                                            </span>
                                          )}
                                        </div>
                                      </div>
                                    </button>
                                  </div>

                                  <div className="flex items-center gap-1 shrink-0">
                                    {selectedList.isRanked && (
                                      <>
                                        <button
                                          type="button"
                                          disabled={idx === 0}
                                          onClick={() =>
                                            void handleMoveListItem(selectedList.id, g.id, 'up')
                                          }
                                          title="Move up"
                                          aria-label="Move up"
                                          className="p-1.5 rounded text-[#6E7681] hover:text-[#F0F2F4] hover:bg-[#2C3036] disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
                                        >
                                          <ArrowUp className="w-3.5 h-3.5" />
                                        </button>
                                        <button
                                          type="button"
                                          disabled={idx === listGames.length - 1}
                                          onClick={() =>
                                            void handleMoveListItem(
                                              selectedList.id,
                                              g.id,
                                              'down'
                                            )
                                          }
                                          title="Move down"
                                          aria-label="Move down"
                                          className="p-1.5 rounded text-[#6E7681] hover:text-[#F0F2F4] hover:bg-[#2C3036] disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
                                        >
                                          <ArrowDown className="w-3.5 h-3.5" />
                                        </button>
                                      </>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() =>
                                        void handleToggleListMembership(selectedList.id, g.id)
                                      }
                                      title="Remove from list"
                                      aria-label="Remove from list"
                                      className="p-1.5 rounded text-[#6E7681] hover:text-[#D96B6B] hover:bg-[#D96B6B]/10 cursor-pointer"
                                    >
                                      <X className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })()
                  )}
                </div>
              )}

              {/* COMPARE */}
              {route === 'compare' && (
                <Suspense
                  fallback={
                    <div className="py-16 text-center text-xs text-[#6E7681]">Loading view...</div>
                  }
                >
                  <CompareView
                    games={games}
                    gameHoursMap={gameHoursMap}
                    onOpenGame={(gameId) => navigate('game', { gameId })}
                  />
                </Suspense>
              )}

              {/* HISTORY */}
              {route === 'history' && (
                <div className="animate-fade-up space-y-6 pb-12 max-w-[960px] mx-auto">
                  <div>
                    <h1 className="text-2xl font-bold text-[#F0F2F4]">History</h1>
                    <p className="text-xs text-[#9CA3AC] mt-1">
                      <span className="font-num text-[#F0F2F4]">
                        {formatNumber(
                          experiences.reduce((s, e) => s + (e.hours || 0), 0),
                          1
                        )}
                        h
                      </span>{' '}
                      across{' '}
                      <span className="font-num text-[#F0F2F4]">
                        {formatNumber(experiences.length)}
                      </span>{' '}
                      logged sessions.
                    </p>
                  </div>

                  {sortedExperiences.length === 0 ? (
                    <div className="bg-[#1D2023] border border-white/[0.08] rounded-lg py-14 text-center text-xs text-[#6E7681]">
                      No sessions logged yet.
                    </div>
                  ) : (
                    <div className="bg-[#1D2023] border border-white/[0.08] rounded-lg divide-y divide-white/[0.06]">
                      {sortedExperiences.map((exp) => {
                        const g = gameMap.get(exp.gameId);
                        if (!g) return null;
                        return (
                          <div
                            key={exp.id}
                            className="flex items-start justify-between gap-4 p-4 hover:bg-[#24282C]/40 transition-colors"
                          >
                            <button
                              type="button"
                              onClick={() => navigate('game', { gameId: g.id })}
                              className="flex items-start gap-3.5 text-left min-w-0 flex-1 cursor-pointer"
                            >
                              <CoverArt
                                title={g.title}
                                src={g.cover}
                                className="w-11 h-[62px] rounded shrink-0"
                                placeholderTextClass="text-xs"
                              />
                              <div className="min-w-0 space-y-1">
                                <div className="text-sm font-semibold text-[#F0F2F4] truncate">
                                  {g.title}
                                </div>
                                <div className="flex flex-wrap items-center gap-2 text-xs text-[#9CA3AC]">
                                  <span>
                                    {formatDate(exp.startedAt || exp.createdAt)}
                                    {exp.finishedAt ? ` — ${formatDate(exp.finishedAt)}` : ''}
                                  </span>
                                  {exp.hours != null && (
                                    <span className="font-num">
                                      · {formatNumber(exp.hours, 1)}h
                                    </span>
                                  )}
                                  {exp.isReplay && <span>· Replay</span>}
                                  {exp.finishedAt && (
                                    <span className="text-[#7AC491]">· Finished</span>
                                  )}
                                </div>
                                {exp.notes && (
                                  <p className="text-xs text-[#D1D5DB] leading-5">
                                    {exp.notes}
                                  </p>
                                )}
                              </div>
                            </button>
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => openEditSession(g, exp)}
                                title="Edit session"
                                aria-label="Edit session"
                                className="p-1.5 rounded text-[#6E7681] hover:text-[#F0F2F4] hover:bg-[#2C3036] cursor-pointer"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleDeleteExperience(exp.id)}
                                title="Delete session"
                                aria-label="Delete session"
                                className="p-1.5 rounded text-[#6E7681] hover:text-[#D96B6B] hover:bg-[#D96B6B]/10 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* BACKLOG */}
              {route === 'backlog' && (
                <div className="animate-fade-up space-y-6 pb-12 max-w-[1320px] mx-auto">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h1 className="text-2xl font-bold text-[#F0F2F4]">Backlog</h1>
                      <p className="text-xs text-[#9CA3AC] mt-1 font-num">
                        {formatNumber(backlogGames.length)} queued{' '}
                        {backlogGames.length === 1 ? 'title' : 'titles'}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      {backlogGames.length > 0 && (
                        <button
                          type="button"
                          onClick={pickRandomBacklog}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md text-xs font-medium bg-[#24282C] hover:bg-[#2C3036] text-[#F0F2F4] border border-white/[0.08] cursor-pointer"
                        >
                          <Shuffle className="w-3.5 h-3.5" />
                          Pick Random
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => openAddGame()}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md text-xs font-semibold btn-primary cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Add Game
                      </button>
                    </div>
                  </div>

                  {backlogGames.length === 0 ? (
                    <div className="bg-[#1D2023] border border-white/[0.08] rounded-lg py-16 text-center text-xs text-[#6E7681]">
                      Your backlog is empty.
                    </div>
                  ) : (
                    <div
                      className="grid gap-4"
                      style={{
                        gridTemplateColumns: `repeat(auto-fill, minmax(${LIBRARY_SIZE_PX[librarySize]}px, 1fr))`,
                      }}
                    >
                      {backlogGames.map((g) => (
                        <GamePosterCard
                          key={g.id}
                          game={g}
                          hours={gameHoursMap.get(g.id) || 0}
                          onOpen={() => navigate('game', { gameId: g.id })}
                          onEdit={() => openEditGame(g)}
                          onContextMenu={(e) => handleContextMenu(e, g)}
                        />
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* STATISTICS */}
              {route === 'statistics' && (
                <Suspense
                  fallback={
                    <div className="py-16 text-center text-xs text-[#6E7681]">
                      Loading statistics...
                    </div>
                  }
                >
                  <StatsView
                    games={games}
                    experiences={experiences}
                    ips={ips}
                    onOpenIp={(ipId) => navigate('ip', { ipId })}
                  />
                </Suspense>
              )}

              {/* SETTINGS */}
              {route === 'settings' && (
                <div className="animate-fade-up space-y-5 pb-14 max-w-[780px] mx-auto">
                  <div>
                    <h1 className="text-2xl font-bold text-[#F0F2F4]">Settings</h1>
                    <p className="text-xs text-[#9CA3AC] mt-1">
                      Display preferences, desktop install, and local backups.
                    </p>
                  </div>

                  <section className="bg-[#1D2023] border border-white/[0.08] rounded-lg p-5 space-y-4">
                    <div className="flex items-center justify-between">
                      <div>
                        <h2 className="text-sm font-semibold text-[#F0F2F4]">
                          Poster Grid Size
                        </h2>
                        <p className="text-xs text-[#9CA3AC] mt-0.5">
                          Adjust card density in Library, Favorites, and Backlog views.
                        </p>
                      </div>
                      <span className="text-xs text-[#D1D5DB]">
                        {LIBRARY_SIZE_LABELS[librarySize]}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={2}
                      step={1}
                      value={LIBRARY_SIZE_ORDER.indexOf(librarySize)}
                      onChange={(e) => {
                        const idx = Number(e.target.value);
                        setLibrarySize(LIBRARY_SIZE_ORDER[idx] || 'md');
                      }}
                      className="w-full accent-[#F0F2F4] cursor-pointer"
                    />
                    <div className="flex justify-between text-[11px] text-[#6E7681]">
                      <span>Compact</span>
                      <span>Medium</span>
                      <span>Large</span>
                    </div>
                  </section>

                  <section className="bg-[#1D2023] border border-white/[0.08] rounded-lg p-5 flex flex-wrap items-center justify-between gap-4">
                    <div className="flex items-start gap-3">
                      <HardDrive className="w-4 h-4 text-[#9CA3AC] mt-0.5 shrink-0" />
                      <div>
                        <h2 className="text-sm font-semibold text-[#F0F2F4]">
                          Local Storage
                        </h2>
                        <p className="text-xs text-[#9CA3AC] mt-1 leading-5">
                          Stored offline in your browser database on this device.
                          {storageMb != null && (
                            <>
                              {' '}
                              Usage: <span className="font-num text-[#F0F2F4]">{storageMb} MB</span>
                            </>
                          )}
                        </p>
                      </div>
                    </div>
                    <PWAInstallButton compact />
                  </section>

                  <section className="bg-[#1D2023] border border-white/[0.08] rounded-lg p-5 space-y-4">
                    <div>
                      <h2 className="text-sm font-semibold text-[#F0F2F4]">
                        Backup & Restore
                      </h2>
                      <p className="text-xs text-[#9CA3AC] mt-1 leading-5">
                        Export as JSON (version 4, backward-compatible with v2/v3 backups) or CSV.
                        When importing JSON, you can choose to merge or replace.
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => void handleExportJson()}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md text-xs font-semibold btn-primary cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                        Export JSON
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleExportCsv()}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md text-xs font-medium bg-[#24282C] hover:bg-[#2C3036] text-[#F0F2F4] border border-white/[0.08] cursor-pointer"
                      >
                        <FileSpreadsheet className="w-3.5 h-3.5 text-[#9CA3AC]" />
                        Export CSV
                      </button>
                      <input
                        ref={importInputRef}
                        type="file"
                        accept=".json,application/json"
                        onChange={(e) => void handleImportFile(e)}
                        className="hidden"
                      />
                      <button
                        type="button"
                        onClick={() => importInputRef.current?.click()}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md text-xs font-medium bg-[#24282C] hover:bg-[#2C3036] text-[#F0F2F4] border border-white/[0.08] cursor-pointer"
                      >
                        <Upload className="w-3.5 h-3.5 text-[#9CA3AC]" />
                        Import JSON
                      </button>
                      <button
                        type="button"
                        onClick={() => setBulkImportOpen(true)}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md text-xs font-medium bg-[#24282C] hover:bg-[#2C3036] text-[#F0F2F4] border border-white/[0.08] cursor-pointer"
                      >
                        <ListPlus className="w-3.5 h-3.5 text-[#9CA3AC]" />
                        Bulk Import CSV / List
                      </button>
                    </div>
                  </section>

                  {/* Archive Maintenance & Audit */}
                  <section className="bg-[#1D2023] border border-white/[0.08] rounded-lg p-5 space-y-4">
                    <div>
                      <h2 className="text-sm font-semibold text-[#F0F2F4]">
                        Archive Maintenance
                      </h2>
                      <p className="text-xs text-[#9CA3AC] mt-1 leading-5">
                        Spot incomplete catalog records or duplicate titles. Click any item to inspect those games in the library.
                      </p>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                      {(
                        [
                          {
                            label: 'Missing Cover',
                            count: archiveAudit.missingCover,
                            filter: 'missing-cover',
                          },
                          {
                            label: 'Missing Year',
                            count: archiveAudit.missingYear,
                            filter: 'missing-year',
                          },
                          {
                            label: 'Missing Dev',
                            count: archiveAudit.missingDev,
                            filter: 'missing-dev',
                          },
                          {
                            label: 'Missing Price',
                            count: archiveAudit.missingPrice,
                            filter: 'missing-price',
                          },
                          {
                            label: 'Unverified Backup',
                            count: archiveAudit.unverified,
                            filter: 'unverified',
                          },
                        ] as const
                      ).map((item) => (
                        <button
                          key={item.filter}
                          type="button"
                          onClick={() => {
                            setStatusFilter('all');
                            setPlatformFilter('all');
                            setFormatFilter('all');
                            setTagFilter('all');
                            setSearchQuery('');
                            setArchiveCheckFilter(item.filter);
                            setShowFilters(true);
                            navigate('library');
                          }}
                          className="text-left p-2.5 rounded-md hover:bg-[#24282C] transition-colors cursor-pointer"
                        >
                          <div
                            className={`text-lg font-semibold font-num ${
                              item.count > 0 ? 'text-[#F0F2F4]' : 'text-[#6E7681]'
                            }`}
                          >
                            {formatNumber(item.count)}
                          </div>
                          <div className="text-[11px] text-[#9CA3AC] mt-0.5 leading-4">
                            {item.label}
                          </div>
                        </button>
                      ))}
                    </div>

                    {archiveAudit.duplicates.length > 0 ? (
                      <div className="pt-2 border-t border-white/[0.06] space-y-2">
                        <div className="flex items-center gap-1.5 text-xs font-medium text-[#E3B864]">
                          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            {archiveAudit.duplicates.length} potential duplicate{' '}
                            {archiveAudit.duplicates.length === 1 ? 'title' : 'titles'} detected
                          </span>
                        </div>
                        <div className="space-y-1.5">
                          {archiveAudit.duplicates.map((group) => (
                            <div
                              key={group[0].id}
                              className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-md bg-[#16181A] border border-white/[0.06] text-xs"
                            >
                              <span className="text-[#F0F2F4] font-medium">
                                {group[0].title}{' '}
                                <span className="text-[#6E7681] font-num">
                                  ({group.length} copies)
                                </span>
                              </span>
                              <div className="flex flex-wrap items-center gap-1.5">
                                {group.map((g, idx) => (
                                  <button
                                    key={g.id}
                                    type="button"
                                    onClick={() => navigate('game', { gameId: g.id })}
                                    className="px-2 py-0.5 rounded bg-[#24282C] hover:bg-[#2C3036] text-[11px] text-[#D1D5DB] cursor-pointer"
                                  >
                                    #{idx + 1}
                                    {g.platforms[0] ? ` · ${g.platforms[0]}` : ''}
                                  </button>
                                ))}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    ) : (
                      <p className="text-xs text-[#6E7681] pt-1">
                        No duplicate game titles detected.
                      </p>
                    )}
                  </section>

                  {/* Free Game Metadata APIs Directory (Collapsible) */}
                  <section className="bg-[#1D2023] border border-white/[0.08] rounded-lg p-5 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-start gap-2.5 min-w-0">
                        <Globe className="w-4 h-4 text-[#9CA3AC] mt-0.5 shrink-0" />
                        <div>
                          <h2 className="text-sm font-semibold text-[#F0F2F4]">
                            Free Game APIs
                          </h2>
                          <p className="text-xs text-[#9CA3AC] mt-0.5 leading-5">
                            <span className="font-num">{FREE_GAME_APIS.length}</span> free sources (
                            <span className="font-num">
                              {FREE_GAME_APIS.filter((a) => a.authType === 'no-key').length}
                            </span>{' '}
                            no-key,{' '}
                            <span className="font-num">
                              {FREE_GAME_APIS.filter((a) => a.authType === 'free-key').length}
                            </span>{' '}
                            free-key). Manual lookup only — no keys stored in browser.
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setFreeApisExpanded((prev) => !prev)}
                        className="px-3 py-1.5 rounded-md text-xs font-medium bg-[#24282C] hover:bg-[#2C3036] text-[#F0F2F4] border border-white/[0.08] shrink-0 cursor-pointer"
                      >
                        {freeApisExpanded ? 'Hide APIs' : 'Browse APIs'}
                      </button>
                    </div>

                    {freeApisExpanded && (
                      <>
                        <div className="flex items-center gap-1 bg-[#16181A] border border-white/[0.08] rounded-md p-0.5 w-fit">
                          {(
                            [
                              { id: 'all', label: `All (${FREE_GAME_APIS.length})` },
                              {
                                id: 'no-key',
                                label: `No Key (${FREE_GAME_APIS.filter((a) => a.authType === 'no-key').length})`,
                              },
                              {
                                id: 'free-key',
                                label: `Free Key (${FREE_GAME_APIS.filter((a) => a.authType === 'free-key').length})`,
                              },
                            ] as const
                          ).map((tab) => (
                            <button
                              key={tab.id}
                              type="button"
                              onClick={() => setApiAuthFilter(tab.id)}
                              className={`px-2.5 py-1 rounded text-[11px] font-medium transition-colors cursor-pointer ${
                                apiAuthFilter === tab.id
                                  ? 'bg-[#2C3036] text-[#F0F2F4]'
                                  : 'text-[#6E7681] hover:text-[#9CA3AC]'
                              }`}
                            >
                              {tab.label}
                            </button>
                          ))}
                        </div>

                        <div className="divide-y divide-white/[0.06] border border-white/[0.08] rounded-md bg-[#16181A]">
                          {filteredFreeApis.map((api) => (
                            <div
                              key={api.id}
                              className="p-3.5 flex flex-col sm:flex-row sm:items-start justify-between gap-3"
                            >
                              <div className="min-w-0 flex-1 space-y-1">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="text-xs font-semibold text-[#F0F2F4]">
                                    {api.name}
                                  </span>
                                  <span className="text-[11px] text-[#6E7681]">
                                    {api.category}
                                  </span>
                                  <span
                                    className={`text-[11px] ${
                                      api.authType === 'no-key'
                                        ? 'text-[#7AC491]'
                                        : 'text-[#E3B864]'
                                    }`}
                                  >
                                    {api.authType === 'no-key'
                                      ? 'No API key'
                                      : 'Free key (server env)'}
                                  </span>
                                </div>
                                <p className="text-xs text-[#9CA3AC] leading-5">
                                  {api.bestFor}
                                </p>
                                <div className="font-num text-[11px] text-[#6E7681] break-all">
                                  {api.endpointPreview}
                                </div>
                                <p className="text-[11px] text-[#6E7681] leading-4">
                                  {api.notes}
                                  {api.envHint ? ` Env: ${api.envHint}` : ''}
                                </p>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (navigator.clipboard) {
                                      void navigator.clipboard.writeText(api.endpointPreview);
                                      showToast(`Copied ${api.name} endpoint.`);
                                    }
                                  }}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-[11px] bg-[#24282C] hover:bg-[#2C3036] text-[#D1D5DB] border border-white/[0.06] cursor-pointer"
                                >
                                  <Copy className="w-3 h-3" />
                                  Copy
                                </button>
                                <a
                                  href={api.docsUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-[11px] bg-[#24282C] hover:bg-[#2C3036] text-[#D1D5DB] border border-white/[0.06]"
                                >
                                  Docs
                                  <ExternalLink className="w-3 h-3" />
                                </a>
                              </div>
                            </div>
                          ))}
                        </div>
                      </>
                    )}
                  </section>

                  {/* Disabled Future Modules (Unified & Minimal) */}
                  <section className="bg-[#191C1F] border border-white/[0.06] rounded-lg divide-y divide-white/[0.06] opacity-75">
                    <div className="p-5 flex items-center justify-between gap-4">
                      <div className="flex items-start gap-2.5 min-w-0">
                        <Puzzle className="w-4 h-4 text-[#6E7681] mt-0.5 shrink-0" />
                        <div>
                          <h2 className="text-sm font-semibold text-[#D1D5DB]">Plugins</h2>
                          <p className="text-xs text-[#6E7681] mt-0.5 leading-5">
                            Local plugin loader reserved for future extensions. Currently off.
                          </p>
                        </div>
                      </div>
                      <span className="text-[11px] text-[#6E7681] shrink-0">Disabled</span>
                    </div>
                    <div className="p-5 flex items-center justify-between gap-4">
                      <div className="flex items-start gap-2.5 min-w-0">
                        <RefreshCw className="w-4 h-4 text-[#6E7681] mt-0.5 shrink-0" />
                        <div>
                          <h2 className="text-sm font-semibold text-[#D1D5DB]">
                            Metadata Automation
                          </h2>
                          <p className="text-xs text-[#6E7681] mt-0.5 leading-5">
                            Background auto-sync and scheduled imports are off. Manual Lookup inside the game form remains available.
                          </p>
                        </div>
                      </div>
                      <span className="text-[11px] text-[#6E7681] shrink-0">Disabled</span>
                    </div>
                  </section>

                  <section className="bg-[#1D2023] border border-white/[0.08] rounded-lg p-5 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-start gap-3">
                      <Keyboard className="w-4 h-4 text-[#9CA3AC] mt-0.5 shrink-0" />
                      <div>
                        <h2 className="text-sm font-semibold text-[#F0F2F4]">
                          Keyboard Shortcuts
                        </h2>
                        <p className="text-xs text-[#9CA3AC] mt-0.5">
                          Press <span className="font-num text-[#F0F2F4]">?</span> anytime to view quick archive navigation keys.
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShortcutsOpen(true)}
                      className="px-4 py-2 rounded-md text-xs font-medium bg-[#24282C] hover:bg-[#2C3036] text-[#F0F2F4] border border-white/[0.08] cursor-pointer"
                    >
                      View Shortcuts
                    </button>
                  </section>

                  <section className="bg-[#1D2023] border border-white/[0.08] rounded-lg p-5 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="text-sm font-semibold text-[#F0F2F4]">Sample Data</h2>
                      <p className="text-xs text-[#9CA3AC] mt-0.5">
                        Replace current data with 6 sample games, 2 franchises, and 2 custom lists.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setConfirmState({
                          title: 'Load Sample Archive',
                          description:
                            'This will replace your current archive with sample entries. Continue?',
                          confirmLabel: 'Load Sample',
                          onConfirm: async () => {
                            await handleLoadSample();
                            setConfirmState(null);
                          },
                        })
                      }
                      className="px-4 py-2 rounded-md text-xs font-medium bg-[#24282C] hover:bg-[#2C3036] text-[#F0F2F4] border border-white/[0.08] cursor-pointer"
                    >
                      Load Sample
                    </button>
                  </section>

                  <section className="bg-[#1D2023] border border-[#D96B6B]/25 rounded-lg p-5 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="text-sm font-semibold text-[#E89B9B]">Clear Archive</h2>
                      <p className="text-xs text-[#9CA3AC] mt-0.5">
                        Permanently remove all local games, sessions, franchises, and lists.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={requestClearAll}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md text-xs font-medium bg-[#D96B6B]/15 hover:bg-[#D96B6B]/25 text-[#E89B9B] cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Clear All Data
                    </button>
                  </section>
                </div>
              )}

              {/* GAME DETAIL */}
              {route === 'game' &&
                (selectedGame ? (
                  <Suspense
                    fallback={
                      <div className="py-16 text-center text-xs text-[#6E7681]">
                        Loading game...
                      </div>
                    }
                  >
                    <GameDetailView
                      game={selectedGame}
                      allGames={games}
                      experiences={selectedGameExperiences}
                      ip={selectedGame.ipId ? ipMap.get(selectedGame.ipId) || null : null}
                      customLists={customLists}
                      onBack={() => navigate('library')}
                      onOpenIp={(ipId) => navigate('ip', { ipId })}
                      onOpenGame={(gameId) => navigate('game', { gameId })}
                      onToggleFavorite={(g) => void handleToggleFavorite(g)}
                      onToggleListMembership={(listId, gameId) =>
                        void handleToggleListMembership(listId, gameId)
                      }
                      onLogSession={openLogSession}
                      onEditSession={openEditSession}
                      onEdit={openEditGame}
                      onDuplicate={(g) => void handleDuplicateGame(g)}
                      onDelete={requestDeleteGame}
                      onDeleteSession={(id) => void handleDeleteExperience(id)}
                      onUpdateNotes={handleUpdateNotes}
                      onUpdateGameExtras={handleUpdateGameExtras}
                      onCopySummary={(summary) => void handleCopySummary(summary)}
                    />
                  </Suspense>
                ) : (
                  <div className="py-16 text-center space-y-3">
                    <p className="text-xs text-[#9CA3AC]">Game not found.</p>
                    <button
                      type="button"
                      onClick={() => navigate('library')}
                      className="px-4 py-2 rounded-md text-xs bg-[#24282C] text-[#F0F2F4] cursor-pointer"
                    >
                      Back to Library
                    </button>
                  </div>
                ))}
            </>
          )}
        </main>
      </div>

      {/* Right-click / More Context Menu */}
      {contextMenu && (
        <div
          className="fixed z-50 w-[204px] bg-[#1D2023] border border-white/[0.1] rounded-lg shadow-2xl p-1 text-xs animate-modal-in"
          style={{ left: contextMenu.x, top: contextMenu.y }}
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            onClick={() => navigate('game', { gameId: contextMenu.game.id })}
            className="w-full text-left px-3 py-1.5 rounded hover:bg-[#2C3036] text-[#F0F2F4] cursor-pointer"
          >
            Open Details
          </button>
          <button
            type="button"
            onClick={() => openLogSession(contextMenu.game)}
            className="w-full text-left px-3 py-1.5 rounded hover:bg-[#2C3036] text-[#D1D5DB] cursor-pointer"
          >
            Log Session
          </button>
          <button
            type="button"
            onClick={() => void handleToggleFavorite(contextMenu.game)}
            className="w-full text-left px-3 py-1.5 rounded hover:bg-[#2C3036] text-[#E3B864] cursor-pointer"
          >
            {contextMenu.game.isFavorite ? 'Remove Favorite' : 'Add to Favorites'}
          </button>
          <button
            type="button"
            onClick={() => openEditGame(contextMenu.game)}
            className="w-full text-left px-3 py-1.5 rounded hover:bg-[#2C3036] text-[#D1D5DB] cursor-pointer"
          >
            Edit Game
          </button>
          <button
            type="button"
            onClick={() => void handleDuplicateGame(contextMenu.game)}
            className="w-full text-left px-3 py-1.5 rounded hover:bg-[#2C3036] text-[#D1D5DB] cursor-pointer"
          >
            Duplicate Entry
          </button>
          <button
            type="button"
            onClick={() => void handleCopyTitle(contextMenu.game.title)}
            className="w-full text-left px-3 py-1.5 rounded hover:bg-[#2C3036] text-[#9CA3AC] cursor-pointer"
          >
            Copy Title
          </button>
          <div className="my-1 border-t border-white/[0.08]" />
          <div className="px-3 py-1 text-[10px] text-[#6E7681]">Set Status</div>
          {STATUS_ORDER.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => void handleQuickStatus(contextMenu.game, s)}
              className={`w-full text-left px-3 py-1.5 rounded hover:bg-[#2C3036] cursor-pointer ${
                contextMenu.game.status === s
                  ? `${STATUS_META[s].textClass} font-medium`
                  : 'text-[#9CA3AC]'
              }`}
            >
              {STATUS_META[s].label}
            </button>
          ))}
          {customLists.length > 0 && (
            <>
              <div className="my-1 border-t border-white/[0.08]" />
              <div className="px-3 py-1 text-[10px] text-[#6E7681]">Custom Lists</div>
              {customLists.slice(0, 6).map((lst) => {
                const inList = lst.gameIds.includes(contextMenu.game.id);
                return (
                  <button
                    key={lst.id}
                    type="button"
                    onClick={() => {
                      void handleToggleListMembership(lst.id, contextMenu.game.id);
                      setContextMenu(null);
                    }}
                    className="w-full flex items-center justify-between gap-2 text-left px-3 py-1.5 rounded hover:bg-[#2C3036] text-[#9CA3AC] hover:text-[#F0F2F4] cursor-pointer"
                  >
                    <span className="truncate">{lst.name}</span>
                    {inList && <Check className="w-3 h-3 text-[#7AB0F5] shrink-0" />}
                  </button>
                );
              })}
            </>
          )}
          <div className="my-1 border-t border-white/[0.08]" />
          <button
            type="button"
            onClick={() => requestDeleteGame(contextMenu.game)}
            className="w-full text-left px-3 py-1.5 rounded hover:bg-[#D96B6B]/15 text-[#E89B9B] cursor-pointer"
          >
            Delete Game
          </button>
        </div>
      )}

      {/* Random Backlog Picker Modal */}
      {pickedBacklogGame && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPickedBacklogGame(null);
          }}
        >
          <div className="w-full max-w-md bg-[#1D2023] border border-white/[0.1] rounded-lg p-6 shadow-2xl space-y-5 animate-modal-in">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[#F0F2F4]">
                Backlog Suggestion
              </h2>
              <button
                type="button"
                onClick={() => setPickedBacklogGame(null)}
                aria-label="Close"
                className="p-1 text-[#6E7681] hover:text-[#F0F2F4] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex items-center gap-4">
              <CoverArt
                title={pickedBacklogGame.title}
                src={pickedBacklogGame.cover}
                className="w-20 aspect-[2/3] rounded-md border border-white/[0.1] shrink-0"
              />
              <div className="min-w-0 space-y-1.5">
                <div className="text-base font-semibold text-[#F0F2F4] truncate">
                  {pickedBacklogGame.title}
                </div>
                <div className="text-xs text-[#9CA3AC]">
                  {[
                    pickedBacklogGame.releaseYear,
                    pickedBacklogGame.developer,
                    pickedBacklogGame.platforms.join(', '),
                  ]
                    .filter(Boolean)
                    .join(' · ') || 'Queued in your backlog'}
                </div>
                {pickedBacklogGame.notes && (
                  <p className="text-xs text-[#6E7681] line-clamp-2 leading-5">
                    {pickedBacklogGame.notes}
                  </p>
                )}
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-white/[0.08]">
              <button
                type="button"
                onClick={pickRandomBacklog}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md text-xs font-medium bg-[#24282C] hover:bg-[#2C3036] text-[#F0F2F4] cursor-pointer"
              >
                <Shuffle className="w-3.5 h-3.5" />
                Pick Another
              </button>
              <button
                type="button"
                onClick={() => {
                  const id = pickedBacklogGame.id;
                  setPickedBacklogGame(null);
                  navigate('game', { gameId: id });
                }}
                className="px-4 py-2 rounded-md text-xs font-semibold btn-primary cursor-pointer"
              >
                Open Details
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Merge / Replace Import Modal */}
      {importPrompt && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setImportPrompt(null);
          }}
        >
          <div className="w-full max-w-md bg-[#1D2023] border border-white/[0.1] rounded-lg p-6 shadow-2xl space-y-4 animate-modal-in">
            <h2 className="text-sm font-semibold text-[#F0F2F4]">Import Backup</h2>
            <p className="text-xs text-[#9CA3AC] leading-6">
              Backup contains{' '}
              <strong className="text-[#F0F2F4] font-num">
                {formatNumber(importPrompt.games.length)}
              </strong>{' '}
              games,{' '}
              <strong className="text-[#F0F2F4] font-num">
                {formatNumber(importPrompt.experiences.length)}
              </strong>{' '}
              sessions, and{' '}
              <strong className="text-[#F0F2F4] font-num">
                {formatNumber(importPrompt.ips.length)}
              </strong>{' '}
              collections, and{' '}
              <strong className="text-[#F0F2F4] font-num">
                {formatNumber(importPrompt.customLists.length)}
              </strong>{' '}
              lists. How would you like to import it?
            </p>
            <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-white/[0.08]">
              <button
                type="button"
                onClick={() => setImportPrompt(null)}
                className="px-3.5 py-2 rounded-md text-xs text-[#9CA3AC] hover:text-[#F0F2F4] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void executeImport('merge')}
                className="px-4 py-2 rounded-md text-xs font-medium bg-[#24282C] hover:bg-[#2C3036] text-[#F0F2F4] border border-white/[0.08] cursor-pointer"
              >
                Merge with Current
              </button>
              <button
                type="button"
                onClick={() => void executeImport('replace')}
                className="px-4 py-2 rounded-md text-xs font-semibold btn-primary cursor-pointer"
              >
                Replace All
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modals */}
      <GameModal
        isOpen={gameModalOpen}
        game={editingGame}
        ips={ips}
        presetIpId={presetIpId}
        onClose={() => setGameModalOpen(false)}
        onSave={handleSaveGame}
      />
      <IpModal
        isOpen={ipModalOpen}
        ip={editingIp}
        onClose={() => setIpModalOpen(false)}
        onSave={handleSaveIp}
      />
      <CustomListModal
        isOpen={listModalOpen}
        list={editingList}
        onClose={() => setListModalOpen(false)}
        onSave={handleSaveCustomList}
      />
      {bulkImportOpen && (
        <Suspense fallback={null}>
          <BulkImportModal
            isOpen={bulkImportOpen}
            existingTitles={existingTitleKeys}
            ips={ips}
            onClose={() => setBulkImportOpen(false)}
            onImport={handleBulkImportGames}
          />
        </Suspense>
      )}
      <ExperienceModal
        isOpen={expModalOpen}
        game={expTargetGame}
        experience={editingExp}
        onClose={() => {
          setExpModalOpen(false);
          setEditingExp(null);
        }}
        onSave={handleSaveExperience}
      />
      {paletteOpen && (
        <Suspense fallback={null}>
          <CommandPalette
            isOpen={paletteOpen}
            games={games}
            ips={ips}
            customLists={customLists}
            onClose={() => setPaletteOpen(false)}
            onNavigate={(r, opts) => navigate(r, opts)}
            onAddGame={() => openAddGame()}
            onAddIp={openAddIp}
            onAddList={openAddList}
            onShowShortcuts={() => setShortcutsOpen(true)}
            onPickRandomBacklog={pickRandomBacklog}
          />
        </Suspense>
      )}

      {/* Keyboard Shortcuts Cheat Sheet */}
      {shortcutsOpen && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/70 p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShortcutsOpen(false);
          }}
        >
          <div className="w-full max-w-sm bg-[#1D2023] border border-white/[0.1] rounded-lg shadow-2xl overflow-hidden animate-modal-in">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-white/[0.08]">
              <h2 className="text-sm font-semibold text-[#F0F2F4]">Keyboard Shortcuts</h2>
              <button
                type="button"
                onClick={() => setShortcutsOpen(false)}
                aria-label="Close"
                className="p-1 text-[#6E7681] hover:text-[#F0F2F4] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="divide-y divide-white/[0.06] px-5 py-2 text-xs">
              {[
                { key: 'Ctrl + K', desc: 'Focus library search' },
                { key: 'Ctrl + Shift + P', desc: 'Open command palette' },
                { key: 'Alt + N', desc: 'Add new game' },
                { key: '?', desc: 'Toggle shortcuts help' },
                { key: 'Esc', desc: 'Close overlays & menus' },
              ].map((s) => (
                <div key={s.key} className="flex items-center justify-between py-2.5 gap-3">
                  <span className="text-[#9CA3AC]">{s.desc}</span>
                  <kbd className="font-num text-[11px] text-[#F0F2F4] bg-[#16181A] border border-white/[0.1] rounded px-2 py-0.5 shrink-0">
                    {s.key}
                  </kbd>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      <ConfirmModal
        isOpen={Boolean(confirmState)}
        title={confirmState?.title || ''}
        description={confirmState?.description || ''}
        confirmLabel={confirmState?.confirmLabel || 'Confirm'}
        onCancel={() => setConfirmState(null)}
        onConfirm={() => confirmState?.onConfirm()}
      />

      {/* Toasts */}
      {toasts.length > 0 && (
        <div className="fixed bottom-4 right-4 z-[80] flex flex-col gap-2 pointer-events-none">
          {toasts.map((t) => (
            <div
              key={t.id}
              className={`px-4 py-2 rounded-md border text-xs font-medium shadow-xl animate-fade-up ${
                t.tone === 'error'
                  ? 'bg-[#2A1D1D] border-[#D96B6B]/40 text-[#E89B9B]'
                  : 'bg-[#1D2023] border-white/[0.12] text-[#F0F2F4]'
              }`}
            >
              {t.message}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function SidebarSection({
  label,
  collapsed,
  children,
}: {
  label: string;
  collapsed: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-0.5">
      {!collapsed && (
        <div className="px-2.5 pb-1.5 text-[11px] font-medium text-[#6E7681]">
          {label}
        </div>
      )}
      {children}
    </div>
  );
}

function SidebarItem({
  icon: Icon,
  label,
  active,
  collapsed,
  badge,
  onClick,
}: {
  icon: typeof Home;
  label: string;
  active: boolean;
  collapsed: boolean;
  badge?: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={collapsed ? label : undefined}
      className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-md text-xs font-medium transition-colors cursor-pointer ${
        collapsed ? 'justify-center' : ''
      } ${
        active
          ? 'bg-[#1D2023] text-[#F0F2F4]'
          : 'text-[#9CA3AC] hover:text-[#F0F2F4] hover:bg-[#1D2023]/60'
      }`}
    >
      <Icon className="w-4 h-4 shrink-0" />
      {!collapsed && (
        <>
          <span className="flex-1 text-left truncate">{label}</span>
          {badge && (
            <span className="text-[11px] font-num text-[#6E7681] shrink-0">
              {badge}
            </span>
          )}
        </>
      )}
    </button>
  );
}

const GamePosterCard = memo(function GamePosterCard({
  game,
  hours,
  className = '',
  selectMode = false,
  selected = false,
  onOpen,
  onEdit,
  onContextMenu,
}: {
  game: GameRecord;
  hours: number;
  className?: string;
  selectMode?: boolean;
  selected?: boolean;
  onOpen: () => void;
  onEdit: () => void;
  onContextMenu: (e: React.MouseEvent) => void;
}) {
  const meta = STATUS_META[game.status];
  return (
    <div
      onClick={onOpen}
      onContextMenu={onContextMenu}
      className={`group relative cursor-pointer select-none ${className}`}
    >
      <div
        className={`relative rounded-md overflow-hidden border transition-colors bg-[#1D2023] ${
          selected
            ? 'border-[#5B9BF0] ring-1 ring-[#5B9BF0]/40'
            : 'border-white/[0.08] group-hover:border-white/25'
        }`}
      >
        <CoverArt title={game.title} src={game.cover} className="w-full aspect-[2/3]" />

        {selectMode ? (
          <div className="absolute top-2 left-2">
            <div
              className={`w-5 h-5 rounded border flex items-center justify-center ${
                selected
                  ? 'bg-[#5B9BF0] border-[#5B9BF0] text-white'
                  : 'bg-[#16181A]/80 border-white/30'
              }`}
            >
              {selected && <Check className="w-3.5 h-3.5" />}
            </div>
          </div>
        ) : (
          <div className="absolute inset-0 bg-gradient-to-t from-[#16181A]/90 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity flex flex-col justify-between p-2">
            <div className="flex items-center justify-between gap-1">
              <div>
                {game.isFavorite && (
                  <Star className="w-3.5 h-3.5 text-[#E3B864] fill-[#E3B864]" />
                )}
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onEdit();
                  }}
                  title="Edit"
                  aria-label="Edit"
                  className="p-1.5 rounded bg-[#16181A]/90 hover:bg-[#2C3036] text-[#F0F2F4] transition-colors cursor-pointer"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onContextMenu(e);
                  }}
                  title="More"
                  aria-label="More"
                  className="p-1.5 rounded bg-[#16181A]/90 hover:bg-[#2C3036] text-[#F0F2F4] transition-colors cursor-pointer"
                >
                  <MoreHorizontal className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
            {hours > 0 && (
              <div className="text-[11px] font-num text-[#F0F2F4]">
                {formatNumber(hours, 1)}h
              </div>
            )}
          </div>
        )}
      </div>

      <div className="pt-2 space-y-0.5">
        <div className="flex items-center gap-1.5">
          <span className="text-xs font-medium text-[#F0F2F4] truncate flex-1">
            {game.title}
          </span>
          {game.isFavorite && !selectMode && (
            <Star className="w-3 h-3 text-[#E3B864] fill-[#E3B864] shrink-0" />
          )}
        </div>
        <div className="flex items-center justify-between gap-2 text-[11px]">
          <span className={`truncate ${meta.textClass}`}>{meta.label}</span>
          <span className="font-num text-[#9CA3AC] shrink-0">
            {game.personalScore != null
              ? formatNumber(game.personalScore, 1)
              : game.releaseYear
                ? String(game.releaseYear)
                : ''}
          </span>
        </div>
      </div>
    </div>
  );
});

const GameListRow = memo(function GameListRow({
  game,
  hours,
  ipName,
  selectMode = false,
  selected = false,
  onOpen,
  onEdit,
  onContextMenu,
}: {
  game: GameRecord;
  hours: number;
  ipName: string;
  selectMode?: boolean;
  selected?: boolean;
  onOpen: () => void;
  onEdit: () => void;
  onContextMenu: (e: React.MouseEvent) => void;
}) {
  const meta = STATUS_META[game.status];
  return (
    <div
      onClick={onOpen}
      onContextMenu={onContextMenu}
      className={`flex items-center justify-between gap-4 px-4 py-2.5 transition-colors cursor-pointer ${
        selected ? 'bg-[#5B9BF0]/10' : 'hover:bg-[#24282C]/60'
      }`}
    >
      <div className="flex items-center gap-3 min-w-0 flex-1">
        {selectMode && (
          <div
            className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
              selected
                ? 'bg-[#5B9BF0] border-[#5B9BF0] text-white'
                : 'border-white/25'
            }`}
          >
            {selected && <Check className="w-3 h-3" />}
          </div>
        )}
        <CoverArt
          title={game.title}
          src={game.cover}
          className="w-9 h-[50px] rounded shrink-0"
          placeholderTextClass="text-[10px]"
        />
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <span className="text-sm font-medium text-[#F0F2F4] truncate">
              {game.title}
            </span>
            {game.isFavorite && (
              <Star className="w-3 h-3 text-[#E3B864] fill-[#E3B864] shrink-0" />
            )}
            {game.preservation?.verifiedBackup && (
              <span title="Backup verified" className="text-[#7AC491] shrink-0">
                <Check className="w-3 h-3" />
              </span>
            )}
            {(game.dlcs?.length || 0) > 0 && (
              <span className="text-[10px] font-num text-[#6E7681] shrink-0">
                +{game.dlcs!.length} DLC
              </span>
            )}
          </div>
          <div className="text-xs text-[#6E7681] mt-0.5 truncate">
            {[
              game.releaseYear,
              game.developer,
              game.platforms.join(', '),
              game.format,
              ipName,
            ]
              .filter(Boolean)
              .join(' · ') || '—'}
          </div>
        </div>
      </div>

      <div className={`hidden sm:block text-xs w-[96px] shrink-0 ${meta.textClass}`}>
        {meta.label}
      </div>

      <div className="hidden lg:block text-xs font-num text-[#6E7681] w-[68px] text-right shrink-0">
        {game.pricePaid != null ? formatCurrency(game.pricePaid) : '—'}
      </div>

      <div className="hidden md:block text-xs font-num text-[#9CA3AC] w-[64px] text-right shrink-0">
        {hours > 0 ? `${formatNumber(hours, 1)}h` : '—'}
      </div>

      <div className="text-xs font-num text-[#D1D5DB] w-[42px] text-right shrink-0">
        {game.personalScore != null ? formatNumber(game.personalScore, 1) : '—'}
      </div>

      {!selectMode && (
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onEdit();
            }}
            title="Edit"
            className="p-1.5 rounded text-[#6E7681] hover:text-[#F0F2F4] hover:bg-[#2C3036] cursor-pointer"
          >
            <Edit3 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onContextMenu(e);
            }}
            title="More"
            className="p-1.5 rounded text-[#6E7681] hover:text-[#F0F2F4] hover:bg-[#2C3036] cursor-pointer"
          >
            <MoreHorizontal className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
});
