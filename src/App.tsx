/**
 * @file src/App.tsx
 * Main shell and state coordinator for Game Archive (100% offline/local-first, manual catalog).
 *
 * Guide for developers & AI assistants:
 * - Persistence: IndexedDB (`src/lib/localDb.ts`, DB "game-archive" v3) holds games, experiences,
 *   ips, and customLists. `localStorage` holds UI prefs, plugin flags (`ga-plugins-v1`), and
 *   custom suggestions (`ga-custom-suggestions-v1`). Do NOT introduce Firebase or background sync.
 * - Network policy: Zero automatic API calls. External metadata lookup in `server.ts` is strictly
 *   manual on user click and configured via Settings → APIs.
 * - UI conventions: Dark minimal `#090B0E` base / `#111419` surface / `#3B93FF` accent, English
 *   LTR, tabular numerals via `.font-num`.
 * - Key layouts (preserve unless user asks to change):
 *   - Desktop sidebar: collapsible/expandable (`md:w-[224px]` ↔ `md:w-[60px]`), persisted via
 *     `ga-sidebar-collapsed-v1`, toggled from the border-seam handle or `Ctrl/Cmd+B`.
 *   - Dashboard: Epic/Heroic–inspired spotlight hero with right-side switcher rail, attached
 *     clickable stats strip, and Steam-style shelves.
 *   - Settings & Statistics hub: compact two-column VS Code–style layout (top bar + narrow rail).
 *   - Intentionally removed clutter: header Command button & Install App buttons (keep removed).
 * - Shortcuts: `/` focuses search, `Ctrl/Cmd+K` focuses search, `Ctrl/Cmd+Shift+P` opens
 *   CommandPalette, `Ctrl/Cmd+B` toggles sidebar, `Esc` blurs search/fields before closing dialogs,
 *   `[` / `]` navigates Prev/Next in GameDetailView.
 * - Performance: Modals and heavy views are lazy-loaded via `React.lazy`. Card/row handlers passed
 *   to memoized children must stay wrapped in `useCallback`.
 */
import React, {
  Fragment,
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
  ArrowDown,
  AlertCircle,
  ArrowLeft,
  ArrowUp,
  ArrowUpRight,
  ArrowUpDown,
  BarChart3,
  Bookmark,
  Check,
  CheckCircle2,
  CheckSquare,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Cloud,
  Compass,
  Copy,
  Cpu,
  Database,
  Download,
  Edit3,
  ExternalLink,
  FileSpreadsheet,
  FolderOpen,
  FolderPlus,
  Gamepad2,
  Globe,
  HardDrive,
  Home,
  Image as ImageIcon,
  Key,
  Keyboard,
  Layers,
  LayoutGrid,
  List,
  ListPlus,
  Menu,
  Moon,
  MoreHorizontal,
  Palette,
  PanelLeftClose,
  Plus,
  Puzzle,
  RefreshCw,
  Search,
  Settings,
  ShieldCheck,
  Shuffle,
  SlidersHorizontal,
  Sparkles,
  Star,
  Sun,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { ConfirmModal } from './components/ConfirmModal';
import { CoverArt } from './components/CoverArt';
import {
  buildFranchiseSuggestions,
  type FamousDlcEntry,
  type FamousFranchiseEntry,
  type FamousGameEntry,
  loadCustomDlcSuggestions,
  loadCustomSuggestions,
  loadFamousDlcs,
  loadFamousGames,
  saveCustomDlcSuggestions,
  saveCustomSuggestions,
} from './lib/suggestions';
import {
  buildGameFillPatch,
  searchAndEnrichMetadata,
} from './lib/metadataComplete';

const BulkImportModal = lazy(() =>
  import('./components/BulkImportModal').then((m) => ({ default: m.BulkImportModal }))
);
const CommandPalette = lazy(() =>
  import('./components/CommandPalette').then((m) => ({ default: m.CommandPalette }))
);
const CompareView = lazy(() =>
  import('./components/CompareView').then((m) => ({ default: m.CompareView }))
);
const CustomListModal = lazy(() =>
  import('./components/CustomListModal').then((m) => ({ default: m.CustomListModal }))
);
const ExperienceModal = lazy(() =>
  import('./components/ExperienceModal').then((m) => ({ default: m.ExperienceModal }))
);
const GameDetailView = lazy(() =>
  import('./components/GameDetailView').then((m) => ({ default: m.GameDetailView }))
);
const GameModal = lazy(() =>
  import('./components/GameModal').then((m) => ({ default: m.GameModal }))
);
const IpModal = lazy(() =>
  import('./components/IpModal').then((m) => ({ default: m.IpModal }))
);
const StatsView = lazy(() =>
  import('./components/StatsView').then((m) => ({ default: m.StatsView }))
);
import {
  createSampleArchive,
  createSampleLists,
  formatCurrency,
  formatDate,
  DLC_TYPES,
  formatNumber,
  FREE_GAME_APIS,
  getAlphaBucket,
  localTodayIso,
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
  loadLastExportedAt,
  loadPluginState,
  normalizePluginState,
  PLUGIN_DEFINITIONS,
  saveLastExportedAt,
  savePluginState,
} from './lib/plugins';
import {
  AI_IMAGE_APIS,
  applyDisplayPrefs,
  CLOUD_PROVIDER_LABELS,
  type CloudProviderId,
  type CloudSyncPrefs,
  type ColorMode,
  CORNER_PRESETS,
  type CornerStyle,
  DEFAULT_DISPLAY_PREFS,
  type DisplayPrefs,
  loadApiEndpoints,
  loadCloudSyncPrefs,
  loadDisplayPrefs,
  sanitizeEndpointUrl,
  saveApiEndpoints,
  saveCloudSyncPrefs,
  saveDisplayPrefs,
  saveJsonToSyncFile,
  SERVER_ENV_TEMPLATE,
  supportsSyncFilePicker,
  THEME_PRESETS,
  type ThemeId,
} from './lib/prefs';
import {
  ArchiveExportPayload,
  CustomListRecord,
  DlcType,
  ExperienceRecord,
  GameRecord,
  GameStatus,
  IpRecord,
  LibrarySize,
  LibraryView,
  OwnershipFormat,
  PluginState,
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
  'suggestions',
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
  sm: 112,
  md: 146,
  lg: 192,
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

function readInitialSidebarCollapsed(): boolean {
  try {
    return localStorage.getItem('ga-sidebar-collapsed-v1') === '1';
  } catch {
    return false;
  }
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
  plugins?: PluginState;
}

interface ToastItem {
  id: string;
  message: string;
  tone: 'info' | 'success' | 'error';
  actionLabel?: string;
  onAction?: () => void | Promise<void>;
}

const KEYBOARD_SHORTCUTS = [
  { key: '/ or Ctrl + K', desc: 'Focus library search' },
  { key: 'Ctrl + Shift + P', desc: 'Open command palette' },
  { key: 'Ctrl + B', desc: 'Toggle sidebar' },
  { key: 'Alt + N', desc: 'Add new game' },
  { key: '[ / ]', desc: 'Previous / next game' },
  { key: 'Ctrl + Enter', desc: 'Save open note or session' },
  { key: '?', desc: 'Toggle shortcuts help' },
  { key: 'Esc', desc: 'Clear search, blur, or close' },
] as const;

type ApiCheckStatus = 'ready' | 'needs-key' | 'error';

interface ApiCardItem {
  id: string;
  serverKey: string;
  isAi?: boolean;
  name: string;
  authType: 'no-key' | 'free-key';
  bestFor: string;
  endpointPreview: string;
  docsUrl: string;
  envHint?: string;
}

const API_SERVER_KEY_MAP: Record<string, string> = {
  'steam-store': 'steam',
  'gog-catalog': 'gog',
  cheapshark: 'steam',
};

const API_GROUPS: Array<{
  id: string;
  label: string;
  desc: string;
  items: ApiCardItem[];
}> = (() => {
  const byId = new Map(FREE_GAME_APIS.map((a) => [a.id, a]));
  const pickFree = (ids: string[]): ApiCardItem[] =>
    ids
      .map((id) => byId.get(id))
      .filter((a): a is NonNullable<typeof a> => Boolean(a))
      .map((a) => ({
        id: a.id,
        serverKey: API_SERVER_KEY_MAP[a.id] ?? a.id,
        name: a.name,
        authType: a.authType,
        bestFor: a.bestFor,
        endpointPreview: a.endpointPreview,
        docsUrl: a.docsUrl,
        envHint: a.envHint,
      }));

  return [
    {
      id: 'metadata',
      label: 'Game Metadata',
      desc: 'Storefronts, release dates, developers, tags, and pricing catalogs.',
      items: pickFree([
        'steam-store',
        'gog-catalog',
        'igdb',
        'rawg',
        'freetogame',
        'wikidata',
        'mobygames',
        'cheapshark',
      ]),
    },
    {
      id: 'artwork',
      label: 'Artwork & Covers',
      desc: 'High-resolution vertical posters, hero banners, logos, and icons.',
      items: pickFree(['steamgriddb']),
    },
    {
      id: 'ai',
      label: 'AI Image Generation',
      desc: 'Optional providers for generating stylized cover art via your server proxy.',
      items: AI_IMAGE_APIS.map((a) => ({
        id: a.id,
        serverKey: a.serverKey,
        isAi: true,
        name: a.name,
        authType: a.authType,
        bestFor: a.bestFor,
        endpointPreview: a.endpointPreview,
        docsUrl: a.docsUrl,
        envHint: a.envHint,
      })),
    },
    {
      id: 'retro',
      label: 'Retro & Technical',
      desc: 'Classic console box art, achievements, PC engine fixes, and preservation.',
      items: pickFree(['pcgamingwiki', 'thegamesdb', 'retroachievements', 'screenscraper']),
    },
  ];
})();

const CLOUD_PROVIDER_CARDS: Array<{
  id: Exclude<CloudProviderId, 'none'>;
  name: string;
  tagline: string;
  hint: string;
  dotColor: string;
  envVar?: string;
}> = [
  {
    id: 'gdrive',
    name: 'Google Drive',
    tagline: 'Sync via your own Google Drive desktop folder',
    hint: 'Save & restore backups directly inside My Drive.',
    dotColor: '#4285F4',
    envVar: 'GOOGLE_DRIVE_CLIENT_ID',
  },
  {
    id: 'onedrive',
    name: 'Microsoft OneDrive',
    tagline: 'Sync via your own Windows OneDrive folder',
    hint: 'Ideal for Windows PCs with built-in OneDrive sync.',
    dotColor: '#0078D4',
    envVar: 'ONEDRIVE_CLIENT_ID',
  },
  {
    id: 'dropbox',
    name: 'Dropbox',
    tagline: 'Sync via your personal Dropbox directory',
    hint: 'Fast delta sync across desktop and mobile devices.',
    dotColor: '#0061FF',
  },
  {
    id: 'custom',
    name: 'Custom Sync Folder',
    tagline: 'Syncthing, Nextcloud, NAS, or USB drive',
    hint: 'Point to any local folder you mirror yourself.',
    dotColor: '#10B981',
  },
];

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

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(readInitialSidebarCollapsed);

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
  const [presetSuggestion, setPresetSuggestion] = useState<FamousGameEntry | null>(null);

  const [ipModalOpen, setIpModalOpen] = useState(false);
  const [editingIp, setEditingIp] = useState<IpRecord | null>(null);
  const [ipSort, setIpSort] = useState<'count' | 'name' | 'hours' | 'score'>('count');
  const [ipViewMode, setIpViewMode] = useState<'grid' | 'timeline'>('grid');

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
  const [suggestionsKind, setSuggestionsKind] = useState<'games' | 'dlcs' | 'franchises'>('games');
  const [famousListQuery, setFamousListQuery] = useState('');
  const [customSuggestions, setCustomSuggestions] =
    useState<FamousGameEntry[]>(loadCustomSuggestions);
  const [famousCatalog, setFamousCatalog] = useState<FamousGameEntry[]>([]);
  const [suggestionFilter, setSuggestionFilter] = useState<'all' | 'missing' | 'added'>('all');
  const [suggestionsVisibleCount, setSuggestionsVisibleCount] = useState(40);
  const [newSugOpen, setNewSugOpen] = useState(false);
  const [newSugTitle, setNewSugTitle] = useState('');
  const [newSugDev, setNewSugDev] = useState('');
  const [newSugYear, setNewSugYear] = useState('');
  const [dlcListQuery, setDlcListQuery] = useState('');
  const [customDlcSuggestions, setCustomDlcSuggestions] =
    useState<FamousDlcEntry[]>(loadCustomDlcSuggestions);
  const [famousDlcCatalog, setFamousDlcCatalog] = useState<FamousDlcEntry[]>([]);
  const [dlcSuggestionFilter, setDlcSuggestionFilter] = useState<'all' | 'owned' | 'added'>('all');
  const [dlcSuggestionsVisibleCount, setDlcSuggestionsVisibleCount] = useState(40);
  const [newDlcSugOpen, setNewDlcSugOpen] = useState(false);
  const [newDlcSugTitle, setNewDlcSugTitle] = useState('');
  const [newDlcSugParent, setNewDlcSugParent] = useState('');
  const [newDlcSugYear, setNewDlcSugYear] = useState('');
  const [newDlcSugType, setNewDlcSugType] = useState<DlcType>('DLC');
  const [franchiseListQuery, setFranchiseListQuery] = useState('');
  const [franchiseSuggestionFilter, setFranchiseSuggestionFilter] = useState<'all' | 'missing' | 'added'>('all');
  const [franchiseSuggestionsVisibleCount, setFranchiseSuggestionsVisibleCount] = useState(40);
  const [expandedFranchiseKey, setExpandedFranchiseKey] = useState<string | null>(null);
  const [apiAuthFilter, setApiAuthFilter] = useState<'all' | 'no-key' | 'free-key'>('all');
  const [settingsSearch, setSettingsSearch] = useState('');
  const [settingsCategory, setSettingsCategory] = useState<
    'all' | 'display' | 'data' | 'cloud' | 'maintenance' | 'plugins' | 'apis' | 'shortcuts'
  >('display');
  const [displayPrefs, setDisplayPrefs] = useState<DisplayPrefs>(loadDisplayPrefs);
  const [apiEndpoints, setApiEndpoints] = useState<Record<string, string>>(loadApiEndpoints);
  const [apiEndpointDrafts, setApiEndpointDrafts] = useState<Record<string, string>>(loadApiEndpoints);
  const [checkingApiId, setCheckingApiId] = useState<string | null>(null);
  const [apiCheckResults, setApiCheckResults] = useState<Record<string, ApiCheckStatus>>({});
  const [showEnvTemplate, setShowEnvTemplate] = useState(false);
  const [serverApiStatus, setServerApiStatus] = useState<{
    checking: boolean;
    noKeySources: string[];
    configuredKeySources: string[];
    configuredAiSources: string[];
    configuredCloudProviders: string[];
    error: string | null;
    checkedAt: string | null;
  }>({
    checking: false,
    noKeySources: [],
    configuredKeySources: [],
    configuredAiSources: [],
    configuredCloudProviders: [],
    error: null,
    checkedAt: null,
  });
  const [cloudSyncPrefs, setCloudSyncPrefs] = useState<CloudSyncPrefs>(loadCloudSyncPrefs);
  const [syncingCloud, setSyncingCloud] = useState(false);
  const [spotlightGameId, setSpotlightGameId] = useState<string | null>(null);
  const [searchDropdownOpen, setSearchDropdownOpen] = useState(false);
  const [addMenuOpen, setAddMenuOpen] = useState(false);
  const addMenuRef = useRef<HTMLDivElement | null>(null);
  const [homeShelfTab, setHomeShelfTab] = useState<'recent' | 'playing' | 'favorites'>('recent');
  const [homeCollectionFilter, setHomeCollectionFilter] = useState<'all' | 'ranked' | 'shelf'>('all');
  const [plugins, setPlugins] = useState<PluginState>(loadPluginState);
  const [lastExportedAt, setLastExportedAt] = useState<string | null>(loadLastExportedAt);
  const [backlogSort, setBacklogSort] = useState<'recent' | 'shortest'>('recent');
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const [confirmState, setConfirmState] = useState<ConfirmState | null>(null);
  const [importPrompt, setImportPrompt] = useState<ImportPromptState | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [quickLoggingId, setQuickLoggingId] = useState<string | null>(null);
  const [completingGameId, setCompletingGameId] = useState<string | null>(null);
  const [quickLoggedId, setQuickLoggedId] = useState<string | null>(null);

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const searchContainerRef = useRef<HTMLDivElement | null>(null);
  const mainScrollRef = useRef<HTMLElement | null>(null);
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const toastTimersRef = useRef<Map<string, number>>(new Map());
  const quickLogFeedbackTimerRef = useRef<number | null>(null);

  const dismissToast = useCallback((id: string) => {
    const timer = toastTimersRef.current.get(id);
    if (timer != null) {
      window.clearTimeout(timer);
      toastTimersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const showToast = useCallback(
    (
      message: string,
      tone: 'info' | 'success' | 'error' = 'success',
      options?: { actionLabel?: string; onAction?: () => void | Promise<void>; durationMs?: number }
    ) => {
      const id = uid();
      const duration =
        options?.durationMs ?? (options?.onAction || tone === 'error' ? 5600 : 3200);
      setToasts((prev) => {
        const next = [
          ...prev,
          {
            id,
            message,
            tone,
            actionLabel: options?.actionLabel,
            onAction: options?.onAction,
          },
        ];
        if (next.length > 3) {
          const removed = next.slice(0, next.length - 3);
          for (const item of removed) {
            const oldTimer = toastTimersRef.current.get(item.id);
            if (oldTimer != null) {
              window.clearTimeout(oldTimer);
              toastTimersRef.current.delete(item.id);
            }
          }
          return next.slice(next.length - 3);
        }
        return next;
      });
      const timer = window.setTimeout(() => {
        toastTimersRef.current.delete(id);
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, duration);
      toastTimersRef.current.set(id, timer);
    },
    []
  );

  useEffect(() => {
    const timers = toastTimersRef.current;
    return () => {
      timers.forEach((t) => window.clearTimeout(t));
      timers.clear();
      if (quickLogFeedbackTimerRef.current != null) {
        window.clearTimeout(quickLogFeedbackTimerRef.current);
      }
    };
  }, []);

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
    localStorage.setItem('ga-library-size', librarySize);
  }, [librarySize]);

  useEffect(() => {
    try {
      localStorage.setItem('ga-sidebar-collapsed-v1', sidebarCollapsed ? '1' : '0');
    } catch {
      // Ignore storage quota errors
    }
  }, [sidebarCollapsed]);

  useEffect(() => {
    savePluginState(plugins);
    if (!plugins.timeEstimates) {
      setSortBy((prev) => (prev === 'estimate-asc' ? 'updated-desc' : prev));
      setBacklogSort('recent');
    }
  }, [plugins]);

  useEffect(() => {
    if (!addMenuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (addMenuRef.current && !addMenuRef.current.contains(e.target as Node)) {
        setAddMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, [addMenuOpen]);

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
    setPresetSuggestion(null);
    setGameModalOpen(true);
    setContextMenu(null);
  }, []);

  const openAddFromSuggestion = useCallback((entry: FamousGameEntry) => {
    setEditingGame(null);
    setPresetIpId(null);
    setPresetSuggestion(entry);
    setGameModalOpen(true);
    setContextMenu(null);
  }, []);

  const openEditGame = useCallback((game: GameRecord) => {
    setEditingGame(game);
    setPresetIpId(null);
    setPresetSuggestion(null);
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

  const backlogGames = useMemo(() => {
    const base = games.filter((g) => g.status === 'backlog');
    if (plugins.timeEstimates && backlogSort === 'shortest') {
      return [...base].sort((a, b) => {
        const ae = a.timeEstimate?.mainHours ?? a.timeEstimate?.extrasHours ?? 99999;
        const be = b.timeEstimate?.mainHours ?? b.timeEstimate?.extrasHours ?? 99999;
        return ae - be || a.title.localeCompare(b.title, 'en');
      });
    }
    return [...base].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }, [games, plugins.timeEstimates, backlogSort]);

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
      } else if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        setSidebarCollapsed((prev) => !prev);
      } else if (e.altKey && e.key.toLowerCase() === 'n') {
        e.preventDefault();
        openAddGame();
      } else if (e.key === '/' && !inField && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        searchInputRef.current?.focus();
      } else if (e.key === '?' && !inField && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        setShortcutsOpen((prev) => !prev);
      } else if (e.key === 'Escape') {
        if (target === searchInputRef.current) {
          e.preventDefault();
          if (searchDropdownOpen) {
            setSearchDropdownOpen(false);
          } else if (searchQuery) {
            setSearchQuery('');
          }
          searchInputRef.current?.blur();
          return;
        }
        setSearchDropdownOpen(false);
        setAddMenuOpen(false);
        setContextMenu(null);
        setPaletteOpen(false);
        setShortcutsOpen(false);
        setMobileMenuOpen(false);
        setPickedBacklogGame(null);
        setConfirmState(null);
        setImportPrompt(null);
        if (inField) {
          target?.blur();
          return;
        }
        setGameModalOpen(false);
        setIpModalOpen(false);
        setListModalOpen(false);
        setExpModalOpen(false);
        setBulkImportOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [openAddGame, searchQuery, searchDropdownOpen]);

  useEffect(() => {
    if (!searchDropdownOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (
        searchContainerRef.current &&
        !searchContainerRef.current.contains(e.target as Node)
      ) {
        setSearchDropdownOpen(false);
      }
    };
    window.addEventListener('mousedown', onPointerDown);
    return () => window.removeEventListener('mousedown', onPointerDown);
  }, [searchDropdownOpen]);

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

  const customSuggestionKeys = useMemo(() => {
    const set = new Set<string>();
    for (const entry of customSuggestions) {
      set.add(`${entry.title.trim().toLowerCase()}|${entry.releaseYear}`);
    }
    return set;
  }, [customSuggestions]);

  useEffect(() => {
    if (famousCatalog.length > 0) return;
    if (
      route !== 'suggestions' &&
      route !== 'dashboard' &&
      route !== 'lists' &&
      !gameModalOpen &&
      !searchDropdownOpen &&
      searchQuery.trim().length === 0
    ) {
      return;
    }
    let cancelled = false;
    void loadFamousGames().then((list) => {
      if (!cancelled && list.length > 0) setFamousCatalog(list);
    });
    return () => {
      cancelled = true;
    };
  }, [route, gameModalOpen, famousCatalog.length, searchDropdownOpen, searchQuery]);

  const allSuggestions = useMemo(() => {
    const seen = new Set<string>();
    const out: FamousGameEntry[] = [];
    for (const entry of [...customSuggestions, ...famousCatalog]) {
      const key = `${entry.title.trim().toLowerCase()}|${entry.releaseYear}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(entry);
    }
    return out;
  }, [customSuggestions, famousCatalog]);

  const allFranchiseSuggestions = useMemo(
    () => buildFranchiseSuggestions(allSuggestions),
    [allSuggestions]
  );

  const suggestedNextGames = useMemo(
    () =>
      allSuggestions
        .filter((e) => !existingTitleKeys.has(e.title.trim().toLowerCase().replace(/\s+/g, ' ')))
        .slice(0, 4),
    [allSuggestions, existingTitleKeys]
  );

  const gamesByNormalizedTitle = useMemo(() => {
    const map = new Map<string, GameRecord>();
    for (const g of games) {
      const k = g.title.trim().toLowerCase().replace(/\s+/g, ' ');
      if (k && !map.has(k)) map.set(k, g);
    }
    return map;
  }, [games]);

  useEffect(() => {
    applyDisplayPrefs(displayPrefs);
    saveDisplayPrefs(displayPrefs);
  }, [displayPrefs]);

  const customDlcSuggestionKeys = useMemo(() => {
    const set = new Set<string>();
    for (const entry of customDlcSuggestions) {
      set.add(
        `${entry.parentGame.trim().toLowerCase()}|${entry.title.trim().toLowerCase()}|${entry.releaseYear}`
      );
    }
    return set;
  }, [customDlcSuggestions]);

  useEffect(() => {
    if (famousDlcCatalog.length > 0) return;
    if (route !== 'suggestions' && route !== 'game') return;
    let cancelled = false;
    void loadFamousDlcs().then((list) => {
      if (!cancelled && list.length > 0) setFamousDlcCatalog(list);
    });
    return () => {
      cancelled = true;
    };
  }, [route, famousDlcCatalog.length]);

  const allDlcSuggestions = useMemo(() => {
    const seen = new Set<string>();
    const out: FamousDlcEntry[] = [];
    for (const entry of [...customDlcSuggestions, ...famousDlcCatalog]) {
      const key = `${entry.parentGame.trim().toLowerCase()}|${entry.title.trim().toLowerCase()}|${entry.releaseYear}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(entry);
    }
    return out;
  }, [customDlcSuggestions, famousDlcCatalog]);

  const handleAddCustomSuggestion = (e: React.FormEvent) => {
    e.preventDefault();
    const t = newSugTitle.trim();
    const d = newSugDev.trim();
    const y = Math.round(Number(newSugYear));
    if (!t || !d || !Number.isFinite(y) || y < 1950 || y > 2099) {
      showToast('Enter a valid title, developer, and year (1950–2099).', 'error');
      return;
    }
    const key = `${t.toLowerCase()}|${y}`;
    if (
      allSuggestions.some(
        (item) => `${item.title.trim().toLowerCase()}|${item.releaseYear}` === key
      )
    ) {
      showToast('That game is already in the suggestion list.', 'info');
      return;
    }
    const next = [{ title: t, developer: d, releaseYear: y }, ...customSuggestions];
    setCustomSuggestions(next);
    saveCustomSuggestions(next);
    setNewSugTitle('');
    setNewSugDev('');
    setNewSugYear('');
    setNewSugOpen(false);
    showToast(`Added "${t}" to game suggestions.`);
  };

  const handleDeleteCustomSuggestion = (entry: FamousGameEntry) => {
    const next = customSuggestions.filter(
      (item) =>
        !(
          item.title.trim().toLowerCase() === entry.title.trim().toLowerCase() &&
          item.releaseYear === entry.releaseYear
        )
    );
    setCustomSuggestions(next);
    saveCustomSuggestions(next);
    showToast(`Removed "${entry.title}" from game suggestions.`);
  };

  const handleAddCustomDlcSuggestion = (e: React.FormEvent) => {
    e.preventDefault();
    const t = newDlcSugTitle.trim();
    const p = newDlcSugParent.trim();
    const y = Math.round(Number(newDlcSugYear));
    if (!t || !p || !Number.isFinite(y) || y < 1950 || y > 2099) {
      showToast('Enter a valid DLC title, base game, and year (1950–2099).', 'error');
      return;
    }
    const key = `${p.toLowerCase()}|${t.toLowerCase()}|${y}`;
    if (
      allDlcSuggestions.some(
        (item) =>
          `${item.parentGame.trim().toLowerCase()}|${item.title.trim().toLowerCase()}|${item.releaseYear}` ===
          key
      )
    ) {
      showToast('That DLC is already in the DLC suggestion list.', 'info');
      return;
    }
    const next: FamousDlcEntry[] = [
      { title: t, parentGame: p, developer: '', releaseYear: y, type: newDlcSugType },
      ...customDlcSuggestions,
    ];
    setCustomDlcSuggestions(next);
    saveCustomDlcSuggestions(next);
    setNewDlcSugTitle('');
    setNewDlcSugParent('');
    setNewDlcSugYear('');
    setNewDlcSugType('DLC');
    setNewDlcSugOpen(false);
    showToast(`Added "${t}" to DLC suggestions.`);
  };

  const handleAddFranchiseFromSuggestion = async (franchise: FamousFranchiseEntry) => {
    const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');
    const now = new Date().toISOString();
    const fKey = norm(franchise.name);

    let targetIp = ips.find((i) => norm(i.name) === fKey) ?? null;
    const createdNewIp = !targetIp;
    if (!targetIp) {
      targetIp = {
        id: uid(),
        name: franchise.name,
        cover: '',
        background: '',
        description: '',
        createdAt: now,
        updatedAt: now,
      };
      await saveIp(targetIp);
      const savedIp = targetIp;
      setIps((prev) => [...prev, savedIp]);
    }

    const toSave: GameRecord[] = [];
    const createdGames: GameRecord[] = [];
    const updatedMap = new Map<string, GameRecord>();

    for (const entry of franchise.games) {
      const tk = norm(entry.title);
      const existing = gamesByNormalizedTitle.get(tk);
      if (existing) {
        if (!existing.ipId) {
          const linked: GameRecord = {
            ...existing,
            ipId: targetIp.id,
            updatedAt: now,
          };
          toSave.push(linked);
          updatedMap.set(linked.id, linked);
        }
      } else {
        const created = normalizeGame({
          id: uid(),
          title: entry.title,
          cover: '',
          background: '',
          platforms: [],
          edition: '',
          genres: [],
          personalScore: null,
          notes: '',
          developer: entry.developer || '',
          releaseYear: entry.releaseYear || null,
          status: 'backlog',
          ipId: targetIp.id,
          createdAt: now,
          updatedAt: now,
        });
        toSave.push(created);
        createdGames.push(created);
      }
    }

    if (toSave.length > 0) {
      await bulkSaveGames(toSave);
      setGames((prev) => {
        const patched = prev.map((g) => updatedMap.get(g.id) ?? g);
        return createdGames.length > 0 ? [...createdGames, ...patched] : patched;
      });
      void refreshStorageEstimate();
    }

    if (createdNewIp && createdGames.length > 0) {
      showToast(
        `Added "${franchise.name}" with ${createdGames.length} ${createdGames.length === 1 ? 'game' : 'games'}.`
      );
    } else if (createdGames.length > 0 || updatedMap.size > 0) {
      const parts: string[] = [];
      if (createdGames.length > 0) parts.push(`${createdGames.length} added`);
      if (updatedMap.size > 0) parts.push(`${updatedMap.size} linked`);
      showToast(`Updated "${franchise.name}" (${parts.join(', ')}).`);
    } else {
      showToast(`"${franchise.name}" and its games are already in your archive.`, 'info');
    }
  };

  const handleDeleteCustomDlcSuggestion = (entry: FamousDlcEntry) => {
    const next = customDlcSuggestions.filter(
      (item) =>
        !(
          item.parentGame.trim().toLowerCase() === entry.parentGame.trim().toLowerCase() &&
          item.title.trim().toLowerCase() === entry.title.trim().toLowerCase() &&
          item.releaseYear === entry.releaseYear
        )
    );
    setCustomDlcSuggestions(next);
    saveCustomDlcSuggestions(next);
    showToast(`Removed "${entry.title}" from DLC suggestions.`);
  };

  const handleAddDlcFromSuggestion = async (entry: FamousDlcEntry) => {
    const normParent = entry.parentGame.trim().toLowerCase().replace(/\s+/g, ' ');
    const baseGame = gamesByNormalizedTitle.get(normParent);
    if (!baseGame) {
      openAddFromSuggestion({
        title: entry.parentGame,
        developer: entry.developer,
        releaseYear: entry.releaseYear,
      });
      showToast(`Add "${entry.parentGame}" to your library first.`, 'info');
      return;
    }
    const normDlcTitle = entry.title.trim().toLowerCase().replace(/\s+/g, ' ');
    const existingDlcs = baseGame.dlcs || [];
    if (
      existingDlcs.some(
        (d) => d.title.trim().toLowerCase().replace(/\s+/g, ' ') === normDlcTitle
      )
    ) {
      showToast(`"${entry.title}" is already added to ${baseGame.title}.`, 'info');
      return;
    }
    await handleUpdateGameExtras(baseGame.id, {
      dlcs: [
        ...existingDlcs,
        {
          id: uid(),
          title: entry.title,
          type: entry.type,
          status: 'backlog',
          hours: null,
          score: null,
          releaseYear: entry.releaseYear,
          notes: '',
        },
      ],
    });
    showToast(`Added "${entry.title}" to ${baseGame.title}.`);
  };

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
        case 'estimate-asc': {
          const ae = a.timeEstimate?.mainHours ?? a.timeEstimate?.extrasHours ?? 99999;
          const be = b.timeEstimate?.mainHours ?? b.timeEstimate?.extrasHours ?? 99999;
          return ae - be || a.title.localeCompare(b.title, 'en');
        }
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

  const liveSearchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');
    if (!q) {
      return {
        libFranchises: [] as IpRecord[],
        libGames: [] as GameRecord[],
        libGamesTotal: 0,
        sugFranchises: [] as FamousFranchiseEntry[],
        sugGames: [] as FamousGameEntry[],
      };
    }

    const libFranchises = ips
      .filter(
        (ip) =>
          ip.name.toLowerCase().includes(q) ||
          (ip.description || '').toLowerCase().includes(q)
      )
      .slice(0, 3);

    const matchingLibGames = games
      .filter((g) => {
        const ipName = g.ipId ? ipMap.get(g.ipId)?.name || '' : '';
        return (
          g.title.toLowerCase().includes(q) ||
          (g.developer || '').toLowerCase().includes(q) ||
          (g.publisher || '').toLowerCase().includes(q) ||
          ipName.toLowerCase().includes(q) ||
          g.platforms.some((p) => p.toLowerCase().includes(q)) ||
          g.genres.some((gn) => gn.toLowerCase().includes(q)) ||
          (g.tags || []).some((t) => t.toLowerCase().includes(q)) ||
          (g.releaseYear != null && String(g.releaseYear).includes(q))
        );
      })
      .sort((a, b) => {
        const aStarts = a.title.toLowerCase().startsWith(q) ? 0 : 1;
        const bStarts = b.title.toLowerCase().startsWith(q) ? 0 : 1;
        if (aStarts !== bStarts) return aStarts - bStarts;
        return b.updatedAt.localeCompare(a.updatedAt);
      });

    const ipByNormName = new Map(ips.map((i) => [norm(i.name), i]));
    const sugFranchises = allFranchiseSuggestions
      .filter((f) => {
        const matches =
          f.name.toLowerCase().includes(q) ||
          f.games.some((g) => g.title.toLowerCase().includes(q));
        if (!matches) return false;
        const existingIp = ipByNormName.get(norm(f.name));
        if (!existingIp) return true;
        return f.games.some((g) => !gamesByNormalizedTitle.has(norm(g.title)));
      })
      .slice(0, 3);

    const sugGames = allSuggestions
      .filter((entry) => {
        if (existingTitleKeys.has(norm(entry.title))) return false;
        return (
          entry.title.toLowerCase().includes(q) ||
          entry.developer.toLowerCase().includes(q) ||
          (entry.aliases?.some((a) => a.toLowerCase().includes(q)) ?? false)
        );
      })
      .sort((a, b) => {
        const aStarts = a.title.toLowerCase().startsWith(q) ? 0 : 1;
        const bStarts = b.title.toLowerCase().startsWith(q) ? 0 : 1;
        if (aStarts !== bStarts) return aStarts - bStarts;
        return 0;
      })
      .slice(0, 5);

    return {
      libFranchises,
      libGames: matchingLibGames.slice(0, 6),
      libGamesTotal: matchingLibGames.length,
      sugFranchises,
      sugGames,
    };
  }, [
    searchQuery,
    games,
    ips,
    ipMap,
    allFranchiseSuggestions,
    allSuggestions,
    existingTitleKeys,
    gamesByNormalizedTitle,
  ]);

  const spotlightCandidates = useMemo(() => {
    const out: GameRecord[] = [];
    const seen = new Set<string>();
    const playing = [...games]
      .filter((g) => g.status === 'playing')
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    for (const g of [...playing, ...recentGames, ...favoriteGames]) {
      if (seen.has(g.id)) continue;
      seen.add(g.id);
      out.push(g);
      if (out.length >= 5) break;
    }
    return out;
  }, [games, recentGames, favoriteGames]);

  const featuredGame = useMemo(() => {
    if (spotlightGameId) {
      const match = games.find((g) => g.id === spotlightGameId);
      if (match) return match;
    }
    return spotlightCandidates[0] || null;
  }, [games, spotlightGameId, spotlightCandidates]);

  const totalLoggedHours = useMemo(
    () => experiences.reduce((s, e) => s + (e.hours || 0), 0),
    [experiences]
  );

  const avgArchiveScore = useMemo(() => {
    const scored = games.filter((g) => g.personalScore != null);
    if (scored.length === 0) return null;
    return (
      scored.reduce((s, g) => s + (g.personalScore || 0), 0) / scored.length
    );
  }, [games]);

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
    const prevGame = game;
    const updated: GameRecord = {
      ...game,
      isFavorite: !game.isFavorite,
      updatedAt: new Date().toISOString(),
    };
    await saveGame(updated);
    setGames((prev) => prev.map((g) => (g.id === updated.id ? updated : g)));
    setContextMenu(null);
    showToast(
      updated.isFavorite ? 'Added to Favorites.' : 'Removed from Favorites.',
      'success',
      {
        actionLabel: 'Undo',
        onAction: async () => {
          await saveGame(prevGame);
          setGames((prev) => prev.map((g) => (g.id === prevGame.id ? prevGame : g)));
        },
      }
    );
  };

  const handleQuickStatus = async (game: GameRecord, nextStatus: GameStatus) => {
    if (game.status === nextStatus) {
      setContextMenu(null);
      return;
    }
    const prevGame = game;
    const updated: GameRecord = {
      ...game,
      status: nextStatus,
      updatedAt: new Date().toISOString(),
    };
    await saveGame(updated);
    setGames((prev) => prev.map((g) => (g.id === updated.id ? updated : g)));
    setContextMenu(null);
    showToast(`Marked as ${STATUS_META[nextStatus].label}.`, 'success', {
      actionLabel: 'Undo',
      onAction: async () => {
        await saveGame(prevGame);
        setGames((prev) => prev.map((g) => (g.id === prevGame.id ? prevGame : g)));
      },
    });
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
    const prevGame = target;
    const updated: GameRecord = {
      ...target,
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    await saveGame(updated);
    setGames((prev) => prev.map((g) => (g.id === updated.id ? updated : g)));
    void refreshStorageEstimate();
    const keys = Object.keys(patch);
    let message = 'Entry updated.';
    let withUndo = false;
    if (keys.length === 1 && patch.status !== undefined) {
      message = `Marked as ${STATUS_META[patch.status].label}.`;
      withUndo = true;
    } else if (keys.length === 1 && 'personalScore' in patch) {
      message =
        patch.personalScore == null
          ? 'Score cleared.'
          : `Score set to ${formatNumber(patch.personalScore, patch.personalScore % 1 === 0 ? 0 : 1)} / 10.`;
      withUndo = true;
    }
    showToast(
      message,
      'success',
      withUndo
        ? {
            actionLabel: 'Undo',
            onAction: async () => {
              await saveGame(prevGame);
              setGames((prev) => prev.map((g) => (g.id === prevGame.id ? prevGame : g)));
            },
          }
        : undefined
    );
  };

  const handleCompleteGameInfo = async (game: GameRecord) => {
    if (completingGameId === game.id) return;
    setCompletingGameId(game.id);
    try {
      const resp = await searchAndEnrichMetadata(game.title, {
        source: 'all',
        knownYear: game.releaseYear ?? undefined,
        suggestions: allSuggestions,
      });
      if (!resp.merged) {
        showToast(
          resp.warnings.length > 0
            ? 'No matching game info found right now.'
            : 'No matching game info found online.',
          'info'
        );
        return;
      }
      const { patch, filledFields } = buildGameFillPatch(game, resp.merged, false);
      if (filledFields.length === 0) {
        showToast('All available info is already filled.', 'info');
        return;
      }
      const prevGame = game;
      const updated: GameRecord = {
        ...game,
        ...patch,
        updatedAt: new Date().toISOString(),
      };
      await saveGame(updated);
      setGames((prev) => prev.map((g) => (g.id === updated.id ? updated : g)));
      void refreshStorageEstimate();
      showToast(`Completed: ${filledFields.join(', ')}.`, 'success', {
        actionLabel: 'Undo',
        onAction: async () => {
          await saveGame(prevGame);
          setGames((prev) => prev.map((g) => (g.id === prevGame.id ? prevGame : g)));
        },
      });
    } catch {
      showToast('Offline or lookup service unavailable.', 'error');
    } finally {
      setCompletingGameId(null);
    }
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
  const selectedIdSet = useMemo(() => new Set(selectedIds), [selectedIds]);

  const toggleSelected = useCallback((id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }, []);

  const handleOpenGameCard = useCallback(
    (game: GameRecord) => {
      navigate('game', { gameId: game.id });
    },
    [navigate]
  );

  const handleOpenLibraryCard = useCallback(
    (game: GameRecord) => {
      if (selectMode) {
        toggleSelected(game.id);
      } else {
        navigate('game', { gameId: game.id });
      }
    },
    [selectMode, toggleSelected, navigate]
  );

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
      title: 'Delete Collection',
      description: `Delete "${list.name}"? Your games will remain safely in the library.`,
      confirmLabel: 'Delete',
      onConfirm: async () => {
        await deleteCustomList(list.id);
        setCustomLists((prev) => prev.filter((item) => item.id !== list.id));
        setConfirmState(null);
        if (route === 'list' && selectedListId === list.id) navigate('dashboard');
        showToast('Collection deleted.');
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

  const handleQuickLogHour = async (game: GameRecord) => {
    if (quickLoggingId === game.id) return;
    setQuickLoggingId(game.id);
    const prevGame = game;
    const now = new Date().toISOString();
    const exp: ExperienceRecord = {
      id: uid(),
      gameId: game.id,
      startedAt: localTodayIso(),
      finishedAt: null,
      hours: 1,
      isReplay: false,
      notes: '',
      createdAt: now,
    };
    try {
      await saveExperience(exp);
      setExperiences((prev) => [exp, ...prev]);
      const updatedGame: GameRecord = { ...game, updatedAt: now };
      await saveGame(updatedGame);
      setGames((prev) => prev.map((g) => (g.id === updatedGame.id ? updatedGame : g)));
      void refreshStorageEstimate();
      setQuickLoggedId(game.id);
      if (quickLogFeedbackTimerRef.current != null) {
        window.clearTimeout(quickLogFeedbackTimerRef.current);
      }
      quickLogFeedbackTimerRef.current = window.setTimeout(() => {
        setQuickLoggedId((curr) => (curr === game.id ? null : curr));
      }, 1100);
      showToast(`Logged +1h for ${game.title}.`, 'success', {
        actionLabel: 'Undo',
        onAction: async () => {
          await deleteExperience(exp.id);
          await saveGame(prevGame);
          setExperiences((prev) => prev.filter((e) => e.id !== exp.id));
          setGames((prev) => prev.map((g) => (g.id === prevGame.id ? prevGame : g)));
          void refreshStorageEstimate();
        },
      });
    } finally {
      setQuickLoggingId((curr) => (curr === game.id ? null : curr));
    }
  };

  const handleFilterLibrary = (filter: { query?: string; platform?: string }) => {
    setStatusFilter('all');
    setFormatFilter('all');
    setTagFilter('all');
    setArchiveCheckFilter('all');
    if (filter.platform) {
      setPlatformFilter(filter.platform);
      setSearchQuery('');
    } else {
      setPlatformFilter('all');
      setSearchQuery(filter.query || '');
    }
    navigate('library');
  };

  const handleDeleteExperience = async (expId: string) => {
    const removed = experiences.find((e) => e.id === expId);
    await deleteExperience(expId);
    setExperiences((prev) => prev.filter((e) => e.id !== expId));
    void refreshStorageEstimate();
    showToast('Session deleted.', 'success', removed
      ? {
          actionLabel: 'Undo',
          onAction: async () => {
            await saveExperience(removed);
            setExperiences((prev) =>
              prev.some((e) => e.id === removed.id) ? prev : [removed, ...prev]
            );
            void refreshStorageEstimate();
          },
        }
      : undefined
    );
  };

  const handleTogglePlugin = (id: keyof PluginState) => {
    setPlugins((prev) => {
      const next = { ...prev, [id]: !prev[id] };
      const label = PLUGIN_DEFINITIONS.find((p) => p.id === id)?.name || id;
      showToast(`${label} plugin ${next[id] ? 'enabled' : 'disabled'}.`, 'info');
      return next;
    });
  };

  // Export / Import
  const handleExportJson = async () => {
    const exportedAt = new Date().toISOString();
    const payload: ArchiveExportPayload = {
      version: 5,
      exportedAt,
      games,
      experiences,
      ips,
      customLists,
      plugins,
    };
    const ok = await saveTextFileLocally(
      `game-archive-backup-${exportedAt.slice(0, 10)}.json`,
      JSON.stringify(payload, null, 2),
      'application/json',
      '.json',
      'Game Archive Portable Backup (JSON)'
    );
    if (ok) {
      saveLastExportedAt(exportedAt);
      setLastExportedAt(exportedAt);
      showToast('Portable JSON backup saved.');
    }
  };

  const evaluateApiStatus = (
    item: ApiCardItem,
    data: {
      noKeySources?: string[];
      configuredKeySources?: string[];
      configuredAiSources?: string[];
    }
  ): ApiCheckStatus => {
    if (item.authType === 'no-key') return 'ready';
    if (item.isAi) {
      return Array.isArray(data.configuredAiSources) &&
        data.configuredAiSources.includes(item.serverKey)
        ? 'ready'
        : 'needs-key';
    }
    return Array.isArray(data.configuredKeySources) &&
      data.configuredKeySources.includes(item.serverKey)
      ? 'ready'
      : 'needs-key';
  };

  const fetchServerApiStatusPayload = async () => {
    const res = await fetch('/api/metadata/status', { signal: AbortSignal.timeout(5000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return (await res.json()) as {
      noKeySources?: string[];
      configuredKeySources?: string[];
      configuredAiSources?: string[];
      configuredCloudProviders?: string[];
    };
  };

  const handleCheckServerApiStatus = async () => {
    setServerApiStatus((prev) => ({ ...prev, checking: true, error: null }));
    try {
      const data = await fetchServerApiStatusPayload();
      const nextResults: Record<string, ApiCheckStatus> = {};
      for (const group of API_GROUPS) {
        for (const item of group.items) {
          nextResults[item.id] = evaluateApiStatus(item, data);
        }
      }
      setApiCheckResults(nextResults);
      setServerApiStatus({
        checking: false,
        noKeySources: Array.isArray(data.noKeySources) ? data.noKeySources : [],
        configuredKeySources: Array.isArray(data.configuredKeySources) ? data.configuredKeySources : [],
        configuredAiSources: Array.isArray(data.configuredAiSources) ? data.configuredAiSources : [],
        configuredCloudProviders: Array.isArray(data.configuredCloudProviders)
          ? data.configuredCloudProviders
          : [],
        error: null,
        checkedAt: new Date().toISOString(),
      });
      showToast('All API statuses refreshed.');
    } catch {
      const errResults: Record<string, ApiCheckStatus> = {};
      for (const group of API_GROUPS) {
        for (const item of group.items) {
          errResults[item.id] = item.authType === 'no-key' ? 'ready' : 'error';
        }
      }
      setApiCheckResults(errResults);
      setServerApiStatus((prev) => ({
        ...prev,
        checking: false,
        error: 'Local proxy server not reachable (normal in pure offline mode).',
      }));
    }
  };

  const handleCheckSingleApi = async (item: ApiCardItem) => {
    setCheckingApiId(item.id);
    try {
      const data = await fetchServerApiStatusPayload();
      setServerApiStatus({
        checking: false,
        noKeySources: Array.isArray(data.noKeySources) ? data.noKeySources : [],
        configuredKeySources: Array.isArray(data.configuredKeySources) ? data.configuredKeySources : [],
        configuredAiSources: Array.isArray(data.configuredAiSources) ? data.configuredAiSources : [],
        configuredCloudProviders: Array.isArray(data.configuredCloudProviders)
          ? data.configuredCloudProviders
          : [],
        error: null,
        checkedAt: new Date().toISOString(),
      });
      const status = evaluateApiStatus(item, data);
      setApiCheckResults((prev) => ({ ...prev, [item.id]: status }));
      showToast(
        status === 'ready'
          ? `${item.name} is ready.`
          : `${item.name} needs ${item.envHint || 'a server .env key'}.`,
        status === 'ready' ? 'success' : 'info'
      );
    } catch {
      setApiCheckResults((prev) => ({ ...prev, [item.id]: 'error' }));
      setServerApiStatus((prev) => ({
        ...prev,
        error: 'Local proxy server not reachable (normal in pure offline mode).',
      }));
      showToast(`Could not reach proxy to check ${item.name}.`, 'error');
    } finally {
      setCheckingApiId((curr) => (curr === item.id ? null : curr));
    }
  };

  const handleSaveApiEndpoint = (apiId: string, apiName: string) => {
    const raw = (apiEndpointDrafts[apiId] || '').trim();
    if (!raw) {
      const next = { ...apiEndpoints };
      delete next[apiId];
      setApiEndpoints(next);
      saveApiEndpoints(next);
      showToast(`Cleared custom URL for ${apiName}.`);
      return;
    }
    const clean = sanitizeEndpointUrl(raw);
    if (!clean) {
      showToast('Endpoint URL must start with http:// or https://.', 'error');
      return;
    }
    const next = { ...apiEndpoints, [apiId]: clean };
    setApiEndpoints(next);
    setApiEndpointDrafts((prev) => ({ ...prev, [apiId]: clean }));
    saveApiEndpoints(next);
    showToast(`Saved custom endpoint for ${apiName}.`);
  };

  const handleClearApiEndpoint = (apiId: string, apiName: string) => {
    const next = { ...apiEndpoints };
    delete next[apiId];
    setApiEndpoints(next);
    setApiEndpointDrafts((prev) => {
      const copy = { ...prev };
      delete copy[apiId];
      return copy;
    });
    saveApiEndpoints(next);
    showToast(`Reset ${apiName} to default endpoint.`);
  };

  const handleUpdateCloudSyncPrefs = (patch: Partial<CloudSyncPrefs>) => {
    const next: CloudSyncPrefs = { ...cloudSyncPrefs, ...patch };
    setCloudSyncPrefs(next);
    saveCloudSyncPrefs(next);
  };

  const handleSyncToCloudFolder = async () => {
    setSyncingCloud(true);
    try {
      const exportedAt = new Date().toISOString();
      const payload: ArchiveExportPayload = {
        version: 5,
        exportedAt,
        games,
        experiences,
        ips,
        customLists,
        plugins,
      };
      const json = JSON.stringify(payload, null, 2);
      const targetName = cloudSyncPrefs.fileName.trim().endsWith('.json')
        ? cloudSyncPrefs.fileName.trim()
        : `${cloudSyncPrefs.fileName.trim() || 'game-archive-backup'}.json`;
      const result = await saveJsonToSyncFile(json, targetName);
      if (result.saved) {
        saveLastExportedAt(exportedAt);
        setLastExportedAt(exportedAt);
        handleUpdateCloudSyncPrefs({ fileName: result.fileName, lastSyncedAt: exportedAt });
        showToast(
          `Saved backup to ${
            cloudSyncPrefs.provider === 'none'
              ? result.fileName
              : `${CLOUD_PROVIDER_LABELS[cloudSyncPrefs.provider]} folder`
          }.`
        );
      } else if (result.fallback) {
        const ok = await saveTextFileLocally(
          targetName,
          json,
          'application/json',
          '.json',
          'Game Archive Sync Backup (JSON)'
        );
        if (ok) {
          saveLastExportedAt(exportedAt);
          setLastExportedAt(exportedAt);
          handleUpdateCloudSyncPrefs({ fileName: targetName, lastSyncedAt: exportedAt });
          showToast('Backup downloaded — save it inside your Drive or OneDrive sync folder.');
        }
      }
    } finally {
      setSyncingCloud(false);
    }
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
      'Main Hours',
      'Extras Hours',
      '100% Hours',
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
        esc(g.timeEstimate?.mainHours ?? ''),
        esc(g.timeEstimate?.extrasHours ?? ''),
        esc(g.timeEstimate?.completionistHours ?? ''),
        esc(g.notes),
        esc(g.createdAt),
      ].join(',')
    );
    const bom = '\uFEFF';
    const ok = await saveTextFileLocally(
      `game-archive-${localTodayIso()}.csv`,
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
        plugins: parsed.plugins ? normalizePluginState(parsed.plugins) : undefined,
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
      if (importPrompt.plugins) setPlugins(importPrompt.plugins);
      showToast('Backup restored (replaced).');
    } else {
      await mergeArchiveData(importPrompt);
      const reloaded = await loadAllArchiveData();
      setGames(reloaded.games.map(normalizeGame));
      setExperiences(reloaded.experiences);
      setIps(reloaded.ips);
      setCustomLists(reloaded.customLists || []);
      if (importPrompt.plugins) setPlugins(importPrompt.plugins);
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

  const handleContextMenu = useCallback((e: React.MouseEvent, game: GameRecord) => {
    e.preventDefault();
    e.stopPropagation();
    const menuW = 204;
    const menuH = 360;
    const x = Math.min(e.clientX, window.innerWidth - menuW - 8);
    const y = Math.min(e.clientY, window.innerHeight - menuH - 8);
    setContextMenu({ x: Math.max(8, x), y: Math.max(8, y), game });
  }, []);

  const selectedGame = selectedGameId ? gameMap.get(selectedGameId) || null : null;
  const selectedGameExperiences = useMemo(
    () => (selectedGame ? experiences.filter((e) => e.gameId === selectedGame.id) : []),
    [experiences, selectedGame]
  );
  const selectedIp = selectedIpId ? ipMap.get(selectedIpId) || null : null;
  const selectedList = selectedListId ? listMap.get(selectedListId) || null : null;
  const alphaMode = sortBy === 'title-asc' || sortBy === 'title-desc';

  const activePageTitle =
    route === 'dashboard' || route === 'lists'
      ? 'Home'
      : route === 'library'
        ? 'Library'
        : route === 'favorites'
          ? 'Favorites'
          : route === 'ips'
            ? 'Franchises'
            : route === 'ip'
              ? selectedIp?.name || 'Franchise'
              : route === 'list'
                ? selectedList?.name || 'Collection'
                  : route === 'backlog'
                    ? 'Backlog'
                    : route === 'history'
                      ? 'History'
                      : route === 'statistics'
                        ? 'Statistics'
                        : route === 'compare'
                          ? 'Compare'
                          : route === 'suggestions'
                            ? 'Suggestions'
                            : route === 'settings'
                              ? 'Settings'
                              : selectedGame?.title || 'Game';

  return (
    <div className="h-screen w-screen flex launcher-ambient text-[var(--text-primary)] overflow-hidden">
      {/* Mobile Drawer Backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/70 backdrop-blur-[2px] md:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Flagship Glass Launcher Sidebar */}
      <aside
        className={`fixed md:relative inset-y-0 left-0 z-40 flex flex-col bg-[var(--bg-sidebar)]/95 backdrop-blur-xl border-r border-[var(--border-subtle)] transition-[transform,width] duration-200 shrink-0 w-[228px] ${
          sidebarCollapsed ? 'md:w-[64px]' : 'md:w-[228px]'
        } ${mobileMenuOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'}`}
      >
        <div
          className={`h-[58px] flex items-center border-b border-[var(--border-subtle)] shrink-0 ${
            sidebarCollapsed
              ? 'px-3.5 md:px-0 md:justify-center justify-between'
              : 'px-3.5 justify-between gap-2'
          }`}
        >
          <button
            type="button"
            onClick={() => {
              if (sidebarCollapsed) {
                setSidebarCollapsed(false);
              } else {
                navigate('dashboard');
              }
            }}
            aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Game Archive'}
            title={sidebarCollapsed ? 'Expand sidebar (Ctrl+B)' : 'Game Archive'}
            className={`group flex items-center gap-2.5 min-w-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] rounded-lg ${
              sidebarCollapsed ? 'md:justify-center' : ''
            }`}
          >
            <span
              className="w-8 h-8 rounded-[10px] flex items-center justify-center shrink-0 transition-transform duration-200 group-hover:scale-[1.04]"
              style={{
                background: 'linear-gradient(135deg, var(--accent) 0%, var(--accent-end) 100%)',
                boxShadow:
                  '0 4px 14px -4px var(--accent-soft), inset 0 1px 0 rgba(255,255,255,0.28)',
              }}
            >
              <svg
                viewBox="0 0 24 24"
                className="w-[18px] h-[18px]"
                fill="none"
                aria-hidden="true"
              >
                <path
                  d="M7 4.5H17C18.1 4.5 19 5.4 19 6.5V8H5V6.5C5 5.4 5.9 4.5 7 4.5Z"
                  fill="white"
                  fillOpacity="0.48"
                />
                <rect x="4" y="8.5" width="16" height="11" rx="2.6" fill="white" />
                <path d="M10.1 11.4L14.8 14L10.1 16.6V11.4Z" fill="var(--accent-end)" />
              </svg>
            </span>
            <span
              className={`min-w-0 flex items-baseline gap-[3px] whitespace-nowrap leading-none ${
                sidebarCollapsed ? 'md:hidden' : ''
              }`}
            >
              <span className="font-display text-[15px] font-bold tracking-[-0.03em] text-[var(--text-primary)]">
                Game
              </span>
              <span className="font-display text-[15px] font-medium tracking-[-0.02em] text-[var(--text-secondary)]">
                Archive
              </span>
            </span>
          </button>

          {!sidebarCollapsed && (
            <button
              type="button"
              onClick={() => setSidebarCollapsed(true)}
              title="Collapse sidebar (Ctrl+B)"
              aria-label="Collapse sidebar"
              aria-expanded={true}
              className="hidden md:inline-flex items-center justify-center h-7 w-7 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
            >
              <PanelLeftClose className="w-4 h-4" />
            </button>
          )}

          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            className="md:hidden p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] cursor-pointer shrink-0"
            aria-label="Close menu"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <nav className={`flex-1 overflow-y-auto py-3 space-y-4 ${sidebarCollapsed ? 'px-2.5 md:px-2' : 'px-2.5'}`}>
          <div className="space-y-0.5">
            <SidebarItem
              icon={Home}
              label="Home"
              collapsed={sidebarCollapsed}
              active={route === 'dashboard' || route === 'lists' || route === 'list'}
              onClick={() => navigate('dashboard')}
            />
            <SidebarItem
              icon={Gamepad2}
              label="Library"
              collapsed={sidebarCollapsed}
              active={route === 'library' || route === 'game'}
              badge={games.length > 0 ? formatNumber(games.length) : undefined}
              onClick={() => navigate('library')}
            />
            <SidebarItem
              icon={Star}
              label="Favorites"
              collapsed={sidebarCollapsed}
              active={route === 'favorites'}
              badge={favoriteGames.length > 0 ? formatNumber(favoriteGames.length) : undefined}
              onClick={() => navigate('favorites')}
            />
            <SidebarItem
              icon={Layers}
              label="Franchises"
              collapsed={sidebarCollapsed}
              active={route === 'ips' || route === 'ip'}
              badge={ips.length > 0 ? formatNumber(ips.length) : undefined}
              onClick={() => navigate('ips')}
            />
          </div>

          <div className="border-t border-[var(--border-subtle)] pt-3 space-y-0.5">
            <SidebarItem
              icon={Clock}
              label="Backlog"
              collapsed={sidebarCollapsed}
              active={route === 'backlog'}
              badge={backlogGames.length > 0 ? formatNumber(backlogGames.length) : undefined}
              onClick={() => navigate('backlog')}
            />
            <SidebarItem
              icon={BarChart3}
              label="Statistics"
              collapsed={sidebarCollapsed}
              active={route === 'statistics' || route === 'history' || route === 'compare'}
              onClick={() => navigate('statistics')}
            />
            <SidebarItem
              icon={Compass}
              label="Suggestions"
              collapsed={sidebarCollapsed}
              active={route === 'suggestions'}
              onClick={() => navigate('suggestions')}
            />
          </div>
        </nav>

        <div className={`border-t border-[var(--border-subtle)] shrink-0 space-y-2 py-2.5 ${sidebarCollapsed ? 'px-2.5 md:px-2' : 'px-2.5'}`}>
          <div
            className={`px-2.5 flex items-center justify-between text-[11px] font-num text-[var(--text-muted)] ${
              sidebarCollapsed ? 'md:hidden' : ''
            }`}
          >
            <span>{formatNumber(games.length)} games</span>
            <span>{formatNumber(totalLoggedHours, 0)}h</span>
          </div>
          <SidebarItem
            icon={Settings}
            label="Settings"
            collapsed={sidebarCollapsed}
            active={route === 'settings'}
            onClick={() => navigate('settings')}
          />
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
        <header className="relative h-[58px] px-4 sm:px-6 flex items-center justify-between gap-4 bg-[var(--bg-base)]/80 backdrop-blur-xl border-b border-[var(--border-subtle)] shrink-0 z-20">
          <div className="flex items-center gap-2 min-w-0 shrink-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="md:hidden h-8 w-8 -ml-1 inline-flex items-center justify-center rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
              aria-label="Open menu"
            >
              <Menu className="w-4 h-4" />
            </button>
            <span className="hidden md:inline-block font-display text-[15px] font-semibold tracking-tight text-[var(--text-primary)] whitespace-nowrap truncate max-w-[220px]">
              {activePageTitle}
            </span>
          </div>

          <div ref={searchContainerRef} className="relative flex-1 min-w-0 max-w-lg z-40">
            <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              ref={searchInputRef}
              type="text"
              value={searchQuery}
              onFocus={() => setSearchDropdownOpen(true)}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setSearchDropdownOpen(true);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && searchQuery.trim()) {
                  e.preventDefault();
                  setSearchDropdownOpen(false);
                  navigate('library');
                }
              }}
              placeholder="Search games, franchises, or add new..."
              className="w-full h-9 bg-[var(--bg-surface)]/80 hover:bg-[var(--bg-surface)] focus:bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-xl pl-10 pr-9 text-xs text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none focus:border-[var(--accent)] transition-colors"
            />
            {searchQuery ? (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  searchInputRef.current?.focus();
                }}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            ) : (
              <kbd className="hidden sm:inline-flex items-center justify-center absolute right-2.5 top-1/2 -translate-y-1/2 px-1.5 py-0.5 text-[10px] font-num text-[var(--text-muted)] border border-[var(--border-subtle)] rounded-md pointer-events-none">
                /
              </kbd>
            )}

            {/* Floating Live Search Panel: Library matches above, Suggestions below */}
            {searchDropdownOpen && searchQuery.trim().length > 0 && (() => {
              const {
                libFranchises,
                libGames,
                libGamesTotal,
                sugFranchises,
                sugGames,
              } = liveSearchResults;
              const hasLibResults = libFranchises.length > 0 || libGames.length > 0;
              const hasSugResults = sugFranchises.length > 0 || sugGames.length > 0;

              return (
                <div
                  role="listbox"
                  aria-label="Search results"
                  className="absolute left-0 right-0 top-[calc(100%+8px)] rounded-xl bg-[var(--bg-surface)] border border-[var(--border-strong)] shadow-2xl overflow-hidden max-h-[min(72vh,520px)] overflow-y-auto animate-fade-up"
                >
                  {!hasLibResults && !hasSugResults ? (
                    <div className="px-4 py-7 text-center space-y-2">
                      <p className="text-xs text-[var(--text-muted)]">
                        No matching games or franchises for “{searchQuery.trim()}”.
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setSearchDropdownOpen(false);
                          openAddGame();
                        }}
                        className="inline-flex items-center gap-1 text-xs font-medium text-[var(--accent)] hover:underline cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Add manually
                      </button>
                    </div>
                  ) : (
                    <div className="divide-y divide-[var(--border-subtle)]">
                      {/* Library Matches */}
                      {hasLibResults && (
                        <div className="p-2 space-y-0.5">
                          <div className="flex items-center justify-between px-2.5 py-1">
                            <span className="text-[11px] font-medium text-[var(--text-muted)]">
                              In Your Library
                            </span>
                            {libGamesTotal > libGames.length && (
                              <button
                                type="button"
                                onClick={() => {
                                  setSearchDropdownOpen(false);
                                  navigate('library');
                                }}
                                className="text-[11px] text-[var(--accent)] hover:underline cursor-pointer"
                              >
                                View all {formatNumber(libGamesTotal)}
                              </button>
                            )}
                          </div>

                          {libFranchises.map((ip) => {
                            const count = games.filter((g) => g.ipId === ip.id).length;
                            return (
                              <button
                                key={`sr-ip-${ip.id}`}
                                type="button"
                                onClick={() => {
                                  setSearchDropdownOpen(false);
                                  navigate('ip', { ipId: ip.id });
                                }}
                                className="w-full flex items-center justify-between gap-3 px-2.5 py-2 rounded-lg hover:bg-[var(--bg-hover)] text-left transition-colors cursor-pointer"
                              >
                                <div className="flex items-center gap-2.5 min-w-0">
                                  <div className="w-7 h-7 rounded-md bg-[var(--bg-elevated)] border border-[var(--border-subtle)] flex items-center justify-center shrink-0">
                                    <Layers className="w-3.5 h-3.5 text-[var(--accent)]" />
                                  </div>
                                  <div className="min-w-0">
                                    <div className="text-xs font-medium text-[var(--text-primary)] truncate">
                                      {ip.name}
                                    </div>
                                    <div className="text-[11px] text-[var(--text-muted)] font-num">
                                      Franchise · {count} {count === 1 ? 'title' : 'titles'}
                                    </div>
                                  </div>
                                </div>
                                <ChevronRight className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
                              </button>
                            );
                          })}

                          {libGames.map((g) => {
                            const hrs = gameHoursMap.get(g.id) || 0;
                            return (
                              <button
                                key={`sr-game-${g.id}`}
                                type="button"
                                onClick={() => {
                                  setSearchDropdownOpen(false);
                                  navigate('game', { gameId: g.id });
                                }}
                                className="w-full flex items-center justify-between gap-3 px-2.5 py-1.5 rounded-lg hover:bg-[var(--bg-hover)] text-left transition-colors cursor-pointer"
                              >
                                <div className="flex items-center gap-2.5 min-w-0">
                                  <CoverArt
                                    title={g.title}
                                    src={g.cover}
                                    className="w-7 h-9 card-corner-sm shrink-0"
                                    placeholderTextClass="text-[8px]"
                                  />
                                  <div className="min-w-0">
                                    <div className="text-xs font-medium text-[var(--text-primary)] truncate">
                                      {g.title}
                                    </div>
                                    <div className="text-[11px] text-[var(--text-muted)] truncate">
                                      {STATUS_META[g.status].label}
                                      {g.releaseYear ? ` · ${g.releaseYear}` : ''}
                                    </div>
                                  </div>
                                </div>
                                <div className="text-right font-num text-[11px] text-[var(--text-secondary)] shrink-0">
                                  {g.personalScore != null
                                    ? `${formatNumber(g.personalScore, 1)}`
                                    : hrs > 0
                                    ? `${formatNumber(hrs, hrs >= 10 ? 0 : 1)}h`
                                    : ''}
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      )}

                      {/* Suggestions Matches */}
                      {hasSugResults && (
                        <div className="p-2 space-y-0.5 bg-[var(--bg-base)]/40">
                          <div className="flex items-center justify-between px-2.5 py-1">
                            <span className="text-[11px] font-medium text-[var(--text-muted)]">
                              Add from Suggestions
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                setFamousListQuery(searchQuery.trim());
                                setSuggestionsKind('games');
                                setSearchDropdownOpen(false);
                                navigate('suggestions');
                              }}
                              className="text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                            >
                              Browse all
                            </button>
                          </div>

                          {sugFranchises.map((f) => {
                            const yearSpan =
                              f.yearFrom > 0
                                ? f.yearFrom === f.yearTo
                                  ? String(f.yearFrom)
                                  : `${f.yearFrom}–${f.yearTo}`
                                : '';
                            return (
                              <div
                                key={`sr-sug-f-${f.name}`}
                                className="flex items-center justify-between gap-3 px-2.5 py-2 rounded-lg hover:bg-[var(--bg-hover)] transition-colors"
                              >
                                <div className="flex items-center gap-2.5 min-w-0">
                                  <div className="w-7 h-7 rounded-md bg-[var(--bg-surface)] border border-[var(--border-subtle)] flex items-center justify-center shrink-0">
                                    <Layers className="w-3.5 h-3.5 text-[var(--text-secondary)]" />
                                  </div>
                                  <div className="min-w-0">
                                    <div className="text-xs font-medium text-[var(--text-primary)] truncate">
                                      {f.name}
                                    </div>
                                    <div className="text-[11px] text-[var(--text-muted)] font-num truncate">
                                      Franchise · {f.games.length} games
                                      {yearSpan ? ` · ${yearSpan}` : ''}
                                    </div>
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => {
                                    void handleAddFranchiseFromSuggestion(f);
                                    setSearchDropdownOpen(false);
                                  }}
                                  className="px-2.5 py-1 rounded-md text-[11px] font-medium text-[var(--accent)] hover:bg-[var(--accent-soft)] transition-colors cursor-pointer shrink-0 whitespace-nowrap"
                                >
                                  + Add All
                                </button>
                              </div>
                            );
                          })}

                          {sugGames.map((entry) => (
                            <div
                              key={`sr-sug-g-${entry.title}-${entry.releaseYear}`}
                              className="flex items-center justify-between gap-3 px-2.5 py-1.5 rounded-lg hover:bg-[var(--bg-hover)] transition-colors"
                            >
                              <div className="min-w-0 flex-1 pl-0.5">
                                <div className="text-xs font-medium text-[var(--text-primary)] truncate">
                                  {entry.title}
                                </div>
                                <div className="text-[11px] text-[var(--text-muted)] truncate">
                                  {entry.developer} ·{' '}
                                  <span className="font-num">{entry.releaseYear}</span>
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() => {
                                  setSearchDropdownOpen(false);
                                  openAddFromSuggestion(entry);
                                }}
                                className="px-2.5 py-1 rounded-md text-[11px] font-medium text-[var(--accent)] hover:bg-[var(--accent-soft)] transition-colors cursor-pointer shrink-0 whitespace-nowrap"
                              >
                                + Add
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })()}
          </div>

          <div ref={addMenuRef} className="relative flex items-center gap-2 shrink-0">
            <button
              type="button"
              aria-haspopup="menu"
              aria-expanded={addMenuOpen}
              onClick={() => setAddMenuOpen((prev) => !prev)}
              title="Add new item"
              className="h-9 inline-flex items-center gap-1.5 px-4 rounded-xl text-xs font-semibold btn-primary cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Add</span>
              <ChevronDown
                className={`w-3.5 h-3.5 opacity-80 transition-transform ${
                  addMenuOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            {addMenuOpen && (
              <div
                role="menu"
                className="absolute right-0 top-full mt-2 z-50 w-44 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] shadow-2xl py-1.5 animate-fade-up"
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setAddMenuOpen(false);
                    openAddGame();
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2 text-left text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
                >
                  <Gamepad2 className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
                  <span>Game</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setAddMenuOpen(false);
                    openAddIp();
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2 text-left text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
                >
                  <FolderPlus className="w-3.5 h-3.5 text-[var(--text-secondary)] shrink-0" />
                  <span>Franchise</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setAddMenuOpen(false);
                    openAddList();
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2 text-left text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
                >
                  <ListPlus className="w-3.5 h-3.5 text-[var(--text-secondary)] shrink-0" />
                  <span>Collection</span>
                </button>
              </div>
            )}
          </div>
        </header>

        <main
          ref={mainScrollRef}
          className="flex-1 overflow-y-auto px-4 sm:px-5 py-4"
        >
          {loading ? (
            <div
              aria-busy="true"
              aria-label="Loading archive"
              className="max-w-[1360px] mx-auto flex gap-4 animate-fade-up"
            >
              <div className="hidden lg:block w-[212px] h-[420px] shrink-0 rounded-lg bg-[#121416] border border-white/[0.06]" />
              <div className="flex-1 min-w-0 space-y-4">
                <div className="h-[208px] rounded-lg bg-[#111419] border border-white/[0.06]" />
                <div className="flex gap-3 overflow-hidden">
                  <div className="w-[256px] h-[174px] shrink-0 rounded-md bg-[#111419] border border-white/[0.06]" />
                  {[0, 1, 2, 3].map((i) => (
                    <div
                      key={i}
                      className="w-[116px] h-[174px] shrink-0 rounded-md bg-[#111419] border border-white/[0.06]"
                    />
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <>
              {/* HOME / DASHBOARD — Tidy Editorial Archive Home + Merged Collections */}
              {(route === 'dashboard' || route === 'lists') && (() => {
                const shelfGames =
                  homeShelfTab === 'playing'
                    ? games
                        .filter((g) => g.status === 'playing')
                        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
                        .slice(0, 8)
                    : homeShelfTab === 'favorites'
                    ? favoriteGames.slice(0, 8)
                    : recentGames.slice(0, 8);

                const filteredCollections = customLists.filter((lst) => {
                  if (homeCollectionFilter === 'ranked') return lst.isRanked;
                  if (homeCollectionFilter === 'shelf') return !lst.isRanked;
                  return true;
                });

                return (
                  <div className="animate-fade-up max-w-[1280px] mx-auto px-1 sm:px-3 pt-3 pb-14 space-y-8">
                    {games.length === 0 ? (
                      <section className="py-20 max-w-md mx-auto text-center space-y-5">
                        <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-[-0.03em] text-[var(--text-primary)]">
                          Game Archive
                        </h1>
                        <div className="flex flex-wrap items-center justify-center gap-2.5">
                          <button
                            type="button"
                            onClick={() => openAddGame()}
                            className="h-9 inline-flex items-center gap-1.5 px-4 rounded-lg text-xs font-semibold btn-primary cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            Add Game
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleLoadSample()}
                            className="h-9 px-4 rounded-lg text-xs font-medium text-[var(--text-primary)] bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] border border-[var(--border-subtle)] transition-colors cursor-pointer"
                          >
                            Load Sample
                          </button>
                          <button
                            type="button"
                            onClick={() => navigate('suggestions')}
                            className="h-9 px-3 text-xs font-medium text-[var(--accent)] hover:underline cursor-pointer"
                          >
                            Suggestions
                          </button>
                        </div>
                      </section>
                    ) : (
                      <>
                        {/* Band 1: Clean Asymmetric Spotlight */}
                        {featuredGame && (
                          <section className="space-y-5">
                            <div className="grid grid-cols-1 lg:grid-cols-[1fr_340px] xl:grid-cols-[1fr_420px] gap-6 items-stretch">
                              <div className="flex flex-col justify-between gap-5 py-1 min-w-0">
                                <div className="space-y-3">
                                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[var(--text-secondary)]">
                                    <span className="font-medium text-[var(--accent)]">
                                      {STATUS_META[featuredGame.status].label}
                                    </span>
                                    {featuredGame.releaseYear && (
                                      <>
                                        <span className="text-[var(--text-muted)]" aria-hidden="true">·</span>
                                        <span className="font-num">{featuredGame.releaseYear}</span>
                                      </>
                                    )}
                                    {featuredGame.developer && (
                                      <>
                                        <span className="text-[var(--text-muted)]" aria-hidden="true">·</span>
                                        <span className="truncate max-w-[200px]">
                                          {featuredGame.developer}
                                        </span>
                                      </>
                                    )}
                                  </div>

                                  <h1 className="font-display text-3xl sm:text-4xl lg:text-[40px] font-bold tracking-[-0.03em] leading-[1.06] text-[var(--text-primary)]">
                                    <button
                                      type="button"
                                      onClick={() => navigate('game', { gameId: featuredGame.id })}
                                      className="text-left hover:text-[var(--accent)] transition-colors line-clamp-2 cursor-pointer"
                                    >
                                      {featuredGame.title}
                                    </button>
                                  </h1>

                                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-num text-[var(--text-secondary)]">
                                    <span className="text-[var(--text-primary)] font-medium">
                                      {formatNumber(gameHoursMap.get(featuredGame.id) || 0, 1)}h
                                    </span>
                                    {featuredGame.personalScore != null && (
                                      <>
                                        <span className="text-[var(--text-muted)]" aria-hidden="true">·</span>
                                        <span className="text-[var(--text-primary)] font-medium">
                                          {formatNumber(featuredGame.personalScore, 1)}/10
                                        </span>
                                      </>
                                    )}
                                  </div>
                                </div>

                                <div className="flex flex-wrap items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={() => navigate('game', { gameId: featuredGame.id })}
                                    className="h-9 inline-flex items-center gap-1.5 px-4 rounded-lg text-xs font-semibold btn-primary cursor-pointer whitespace-nowrap"
                                  >
                                    Open
                                    <ArrowUpRight className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => openLogSession(featuredGame)}
                                    className="h-9 inline-flex items-center gap-1.5 px-3.5 rounded-lg text-xs font-medium text-[var(--text-primary)] bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] border border-[var(--border-subtle)] transition-colors cursor-pointer whitespace-nowrap"
                                  >
                                    <Plus className="w-3.5 h-3.5" />
                                    Log
                                  </button>
                                  <button
                                    type="button"
                                    disabled={quickLoggingId === featuredGame.id}
                                    onClick={() => void handleQuickLogHour(featuredGame)}
                                    title="Quick log +1h today"
                                    className={`h-9 inline-flex items-center gap-1 px-3 rounded-lg text-xs font-num font-medium border transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap ${
                                      quickLoggedId === featuredGame.id
                                        ? 'bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--accent)]'
                                        : 'bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] border-[var(--border-subtle)]'
                                    }`}
                                  >
                                    {quickLoggedId === featuredGame.id ? (
                                      <>
                                        <Check className="w-3.5 h-3.5" />
                                        +1h
                                      </>
                                    ) : (
                                      '+1h'
                                    )}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => void handleToggleFavorite(featuredGame)}
                                    aria-label={featuredGame.isFavorite ? 'Remove from Favorites' : 'Add to Favorites'}
                                    title={featuredGame.isFavorite ? 'Remove from Favorites' : 'Add to Favorites'}
                                    className={`h-9 w-9 inline-flex items-center justify-center rounded-lg border transition-colors cursor-pointer ${
                                      featuredGame.isFavorite
                                        ? 'bg-[#E3B864]/15 border-[#E3B864]/45 text-[#E3B864]'
                                        : 'bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)] border-[var(--border-subtle)]'
                                    }`}
                                  >
                                    <Star className={`w-3.5 h-3.5 ${featuredGame.isFavorite ? 'fill-[#E3B864]' : ''}`} />
                                  </button>
                                </div>
                              </div>

                              <button
                                type="button"
                                onClick={() => navigate('game', { gameId: featuredGame.id })}
                                aria-label={`Open ${featuredGame.title}`}
                                className="group relative card-corner overflow-hidden border border-[var(--border-subtle)] bg-[var(--bg-surface)] min-h-[210px] lg:min-h-[250px] lg:h-full cursor-pointer text-left"
                              >
                                {featuredGame.background || featuredGame.cover ? (
                                  <img
                                    key={featuredGame.id}
                                    src={featuredGame.background || featuredGame.cover}
                                    alt={featuredGame.title}
                                    decoding="async"
                                    referrerPolicy="no-referrer"
                                    className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                                  />
                                ) : (
                                  <CoverArt
                                    title={featuredGame.title}
                                    className="w-full h-full"
                                    placeholderTextClass="text-2xl"
                                  />
                                )}
                              </button>
                            </div>

                            {spotlightCandidates.length > 1 && (
                              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
                                {spotlightCandidates.map((cand) => {
                                  const isActive = cand.id === featuredGame.id;
                                  const hrs = gameHoursMap.get(cand.id) || 0;
                                  return (
                                    <button
                                      key={`spot-${cand.id}`}
                                      type="button"
                                      onClick={() => setSpotlightGameId(cand.id)}
                                      onDoubleClick={() => navigate('game', { gameId: cand.id })}
                                      className={`flex items-center gap-2.5 p-1.5 rounded-lg text-left border transition-colors cursor-pointer ${
                                        isActive
                                          ? 'bg-[var(--bg-surface)] border-[var(--accent)]/60 text-[var(--text-primary)]'
                                          : 'bg-transparent border-[var(--border-subtle)] hover:bg-[var(--bg-surface)]/60 text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                                      }`}
                                    >
                                      <CoverArt
                                        title={cand.title}
                                        src={cand.cover}
                                        className="w-8 h-11 card-corner-sm shrink-0"
                                        placeholderTextClass="text-[8px]"
                                      />
                                      <div className="min-w-0 flex-1 space-y-0.5">
                                        <div className="text-[11px] font-medium truncate">
                                          {cand.title}
                                        </div>
                                        <div className="text-[11px] font-num text-[var(--text-muted)] truncate">
                                          {hrs > 0
                                            ? `${formatNumber(hrs, hrs >= 10 ? 0 : 1)}h`
                                            : STATUS_META[cand.status].label}
                                        </div>
                                      </div>
                                    </button>
                                  );
                                })}
                              </div>
                            )}
                          </section>
                        )}

                        {/* Band 2: Clean Hairline Archive Metrics Strip */}
                        <section className="border-y border-[var(--border-subtle)] py-4 flex flex-wrap items-center justify-between gap-5">
                          <div className="grid grid-cols-2 sm:grid-cols-5 gap-x-8 gap-y-3 flex-1 min-w-0">
                            <button
                              type="button"
                              onClick={() => {
                                setStatusFilter('all');
                                navigate('library');
                              }}
                              className="text-left group cursor-pointer"
                            >
                              <div className="font-num text-xl font-semibold text-[var(--text-primary)] group-hover:text-[var(--accent)] transition-colors">
                                {formatNumber(games.length)}
                              </div>
                              <div className="text-[11px] text-[var(--text-muted)]">Titles</div>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setStatusFilter('completed');
                                navigate('library');
                              }}
                              className="text-left group cursor-pointer"
                            >
                              <div className="font-num text-xl font-semibold text-[var(--text-primary)] group-hover:text-[var(--accent)] transition-colors">
                                {formatNumber(statusCounts.completed)}
                              </div>
                              <div className="text-[11px] text-[var(--text-muted)]">Completed</div>
                            </button>
                            <button
                              type="button"
                              onClick={() => navigate('backlog')}
                              className="text-left group cursor-pointer"
                            >
                              <div className="font-num text-xl font-semibold text-[var(--text-primary)] group-hover:text-[var(--accent)] transition-colors">
                                {formatNumber(backlogGames.length)}
                              </div>
                              <div className="text-[11px] text-[var(--text-muted)]">Backlog</div>
                            </button>
                            <button
                              type="button"
                              onClick={() => navigate('history')}
                              className="text-left group cursor-pointer"
                            >
                              <div className="font-num text-xl font-semibold text-[var(--text-primary)] group-hover:text-[var(--accent)] transition-colors">
                                {formatNumber(totalLoggedHours, 0)}h
                              </div>
                              <div className="text-[11px] text-[var(--text-muted)]">Hours</div>
                            </button>
                            <button
                              type="button"
                              onClick={() => navigate('statistics')}
                              className="text-left group cursor-pointer"
                            >
                              <div className="font-num text-xl font-semibold text-[var(--text-primary)] group-hover:text-[var(--accent)] transition-colors">
                                {avgArchiveScore != null
                                  ? formatNumber(avgArchiveScore, 1)
                                  : '—'}
                              </div>
                              <div className="text-[11px] text-[var(--text-muted)]">Avg</div>
                            </button>
                          </div>

                          {backlogGames.length > 0 && (
                            <button
                              type="button"
                              onClick={pickRandomBacklog}
                              className="h-8 inline-flex items-center gap-1.5 px-3.5 rounded-lg text-xs font-medium text-[var(--text-primary)] bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] border border-[var(--border-subtle)] transition-colors cursor-pointer shrink-0 whitespace-nowrap"
                            >
                              <Shuffle className="w-3.5 h-3.5 text-[var(--accent)]" />
                              Random
                            </button>
                          )}
                        </section>

                        {/* Band 3: Shelf (8 cols) + Activity Ledger (4 cols) */}
                        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
                          <section className="lg:col-span-8 space-y-4">
                            <div className="flex items-center justify-between gap-4 border-b border-[var(--border-subtle)]">
                              <div className="flex items-center gap-5 -mb-px">
                                {(
                                  [
                                    { id: 'recent', label: 'Recent' },
                                    { id: 'playing', label: 'Playing' },
                                    { id: 'favorites', label: 'Favorites' },
                                  ] as const
                                ).map((tab) => {
                                  const active = homeShelfTab === tab.id;
                                  return (
                                    <button
                                      key={tab.id}
                                      type="button"
                                      onClick={() => setHomeShelfTab(tab.id)}
                                      className={`pb-2 text-xs font-medium border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
                                        active
                                          ? 'border-[var(--accent)] text-[var(--text-primary)]'
                                          : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                                      }`}
                                    >
                                      {tab.label}
                                    </button>
                                  );
                                })}
                              </div>
                              <button
                                type="button"
                                onClick={() =>
                                  homeShelfTab === 'favorites'
                                    ? navigate('favorites')
                                    : navigate('library')
                                }
                                className="pb-2 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer whitespace-nowrap"
                              >
                                All
                              </button>
                            </div>

                            {shelfGames.length === 0 ? (
                              <p className="py-8 text-center text-xs text-[var(--text-muted)]">
                                None yet.
                              </p>
                            ) : (
                              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3.5">
                                {shelfGames.map((g) => (
                                  <GamePosterCard
                                    key={`home-${homeShelfTab}-${g.id}`}
                                    game={g}
                                    hours={gameHoursMap.get(g.id) || 0}
                                    onOpenGame={handleOpenGameCard}
                                    onEditGame={openEditGame}
                                    onContextMenuGame={handleContextMenu}
                                  />
                                ))}
                              </div>
                            )}
                          </section>

                          <section className="lg:col-span-4 space-y-3">
                            <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-2">
                              <h2 className="font-display text-xs font-semibold text-[var(--text-primary)]">
                                Activity
                              </h2>
                              <button
                                type="button"
                                onClick={() => navigate('history')}
                                className="text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer whitespace-nowrap"
                              >
                                All
                              </button>
                            </div>

                            {sortedExperiences.length === 0 ? (
                              <p className="py-6 text-xs text-[var(--text-muted)]">
                                None yet.
                              </p>
                            ) : (
                              <div className="divide-y divide-[var(--border-subtle)]">
                                {sortedExperiences.slice(0, 6).map((exp) => {
                                  const g = gameMap.get(exp.gameId);
                                  if (!g) return null;
                                  return (
                                    <button
                                      key={exp.id}
                                      type="button"
                                      onClick={() => navigate('game', { gameId: g.id })}
                                      className="w-full py-2 flex items-center justify-between gap-3 hover:bg-[var(--bg-surface)]/55 rounded-md px-1.5 -mx-1.5 text-left transition-colors cursor-pointer"
                                    >
                                      <div className="flex items-center gap-2.5 min-w-0">
                                        <CoverArt
                                          title={g.title}
                                          src={g.cover}
                                          className="w-7 h-10 card-corner-sm shrink-0"
                                          placeholderTextClass="text-[8px]"
                                        />
                                        <div className="min-w-0">
                                          <div className="text-xs font-medium text-[var(--text-primary)] truncate">
                                            {g.title}
                                          </div>
                                          <div className="text-[11px] text-[var(--text-muted)] truncate">
                                            {exp.notes || timeAgo(exp.startedAt || exp.createdAt)}
                                          </div>
                                        </div>
                                      </div>
                                      <div className="text-right shrink-0">
                                        <div className="text-xs font-num text-[var(--text-primary)]">
                                          {exp.hours != null
                                            ? `${formatNumber(exp.hours, 1)}h`
                                            : '—'}
                                        </div>
                                        {exp.notes && (
                                          <div className="text-[11px] text-[var(--text-muted)]">
                                            {timeAgo(exp.startedAt || exp.createdAt)}
                                          </div>
                                        )}
                                      </div>
                                    </button>
                                  );
                                })}
                              </div>
                            )}
                          </section>
                        </div>

                        {/* Band 4: Merged Collections */}
                        <section
                          id="home-collections"
                          className="border-t border-[var(--border-subtle)] pt-6 space-y-4"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-3">
                            <div className="flex flex-wrap items-center gap-4">
                              <div className="flex items-baseline gap-2">
                                <h2 className="font-display text-base font-bold tracking-tight text-[var(--text-primary)]">
                                  Collections
                                </h2>
                                <span className="text-xs font-num text-[var(--text-muted)]">
                                  {formatNumber(customLists.length)}
                                </span>
                              </div>

                              {customLists.length > 0 && (
                                <div className="flex items-center gap-1">
                                  {(
                                    [
                                      { id: 'all', label: 'All' },
                                      { id: 'ranked', label: 'Ranked' },
                                      { id: 'shelf', label: 'Shelves' },
                                    ] as const
                                  ).map((f) => (
                                    <button
                                      key={f.id}
                                      type="button"
                                      onClick={() => setHomeCollectionFilter(f.id)}
                                      className={`px-2 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                                        homeCollectionFilter === f.id
                                          ? 'bg-[var(--bg-surface)] text-[var(--text-primary)]'
                                          : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                                      }`}
                                    >
                                      {f.label}
                                    </button>
                                  ))}
                                </div>
                              )}
                            </div>

                            <button
                              type="button"
                              onClick={openAddList}
                              className="h-8 inline-flex items-center gap-1.5 px-3.5 rounded-lg text-xs font-semibold btn-primary cursor-pointer whitespace-nowrap"
                            >
                              <Plus className="w-3.5 h-3.5" />
                              New
                            </button>
                          </div>

                          {customLists.length === 0 ? (
                            <div className="py-6 flex items-center justify-between gap-4 border border-dashed border-[var(--border-subtle)] rounded-xl px-4">
                              <span className="text-xs text-[var(--text-muted)]">
                                No collections yet.
                              </span>
                              <button
                                type="button"
                                onClick={openAddList}
                                className="text-xs font-medium text-[var(--accent)] hover:underline cursor-pointer whitespace-nowrap"
                              >
                                + Create
                              </button>
                            </div>
                          ) : filteredCollections.length === 0 ? (
                            <p className="py-4 text-xs text-[var(--text-muted)]">
                              None match.
                            </p>
                          ) : (
                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                              {filteredCollections.map((lst) => {
                                const listGames = lst.gameIds
                                  .map((id) => gameMap.get(id))
                                  .filter((g): g is GameRecord => Boolean(g));
                                const doneCount = listGames.filter(
                                  (g) => g.status === 'completed'
                                ).length;
                                return (
                                  <div
                                    key={lst.id}
                                    role="button"
                                    tabIndex={0}
                                    onClick={() => navigate('list', { listId: lst.id })}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter' || e.key === ' ') {
                                        e.preventDefault();
                                        navigate('list', { listId: lst.id });
                                      }
                                    }}
                                    className="group rounded-xl bg-[var(--bg-surface)]/80 hover:bg-[var(--bg-surface)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] p-3.5 flex flex-col justify-between gap-3 transition-colors cursor-pointer"
                                  >
                                    <div className="space-y-1">
                                      <div className="flex items-start justify-between gap-2">
                                        <h3 className="text-sm font-semibold text-[var(--text-primary)] truncate group-hover:text-[var(--accent)] transition-colors">
                                          {lst.name}
                                        </h3>
                                        <button
                                          type="button"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            openEditList(lst);
                                          }}
                                          aria-label={`Edit ${lst.name}`}
                                          className="p-1 -m-1 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] opacity-0 group-hover:opacity-100 focus-visible:opacity-100 transition-opacity cursor-pointer shrink-0"
                                        >
                                          <Edit3 className="w-3.5 h-3.5" />
                                        </button>
                                      </div>
                                      <div className="text-[11px] text-[var(--text-muted)] font-num">
                                        {lst.isRanked ? 'Ranked' : 'Shelf'} ·{' '}
                                        {formatNumber(listGames.length)}
                                        {listGames.length > 0 && doneCount > 0
                                          ? ` · ${doneCount}/${listGames.length}`
                                          : ''}
                                      </div>
                                    </div>

                                    {listGames.length > 0 && (
                                      <div className="flex items-center -space-x-2">
                                        {listGames.slice(0, 5).map((g) => (
                                          <CoverArt
                                            key={g.id}
                                            title={g.title}
                                            src={g.cover}
                                            className="w-8 h-12 card-corner-sm border border-[var(--bg-base)]"
                                            placeholderTextClass="text-[8px]"
                                          />
                                        ))}
                                      </div>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </section>

                        {/* Band 5: Quiet Discover Strip */}
                        {suggestedNextGames.length > 0 && (
                          <section className="border-t border-[var(--border-subtle)] pt-6 space-y-3">
                            <div className="flex items-center justify-between gap-2">
                              <h2 className="font-display text-xs font-semibold text-[var(--text-primary)]">
                                Discover
                              </h2>
                              <button
                                type="button"
                                onClick={() => navigate('suggestions')}
                                className="text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer whitespace-nowrap"
                              >
                                All
                              </button>
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-x-6">
                              {suggestedNextGames.map((entry) => (
                                <div
                                  key={`dash-sug-${entry.title}-${entry.releaseYear}`}
                                  className="py-2 flex items-center justify-between gap-3 border-b border-[var(--border-subtle)]"
                                >
                                  <div className="min-w-0 flex items-baseline gap-2">
                                    <span className="text-xs font-medium text-[var(--text-primary)] truncate">
                                      {entry.title}
                                    </span>
                                    <span className="text-[11px] font-num text-[var(--text-muted)] shrink-0">
                                      {entry.releaseYear}
                                    </span>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => openAddFromSuggestion(entry)}
                                    className="shrink-0 text-xs font-medium text-[var(--accent)] hover:underline cursor-pointer whitespace-nowrap"
                                  >
                                    + Add
                                  </button>
                                </div>
                              ))}
                            </div>
                          </section>
                        )}
                      </>
                    )}
                  </div>
                );
              })()}

              {/* LIBRARY */}
              {route === 'library' && (
                <div className="animate-fade-up space-y-3.5 pb-12 max-w-[1320px] mx-auto">
                  {/* Single compact icon-first toolbar row */}
                  <div className="flex flex-wrap lg:flex-nowrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-2">
                    <div
                      role="tablist"
                      aria-label="Library status filter"
                      className="flex items-center gap-3.5 sm:gap-4 overflow-x-auto min-w-0"
                    >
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
                            role="tab"
                            aria-selected={active}
                            onClick={() => setStatusFilter(tab.id)}
                            className={`relative py-1 text-xs font-medium whitespace-nowrap flex items-center gap-1 transition-colors cursor-pointer ${
                              active
                                ? 'text-[var(--text-primary)]'
                                : 'text-[var(--text-muted)] hover:text-[var(--text-secondary)]'
                            }`}
                          >
                            <span>{tab.label}</span>
                            <span className="text-[11px] font-num text-[var(--text-muted)]">
                              {formatNumber(statusCounts[tab.id])}
                            </span>
                            {active && (
                              <span className="absolute left-0 right-0 -bottom-[9px] h-[1.5px] bg-[var(--accent)]" />
                            )}
                          </button>
                        );
                      })}
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {(activeFilterCount > 0 ||
                        searchQuery.trim() !== '' ||
                        statusFilter !== 'all') &&
                        games.length > 0 && (
                          <span className="hidden xl:inline-block pr-1 text-[11px] font-num text-[var(--text-muted)] whitespace-nowrap">
                            {formatNumber(libraryGames.length)}/{formatNumber(games.length)}
                          </span>
                        )}

                      <button
                        type="button"
                        aria-pressed={showFilters}
                        aria-label="Filters"
                        title="Filters"
                        onClick={() => setShowFilters((p) => !p)}
                        className={`h-7 inline-flex items-center justify-center gap-1 px-2 rounded-lg border text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                          showFilters || activeFilterCount > 0
                            ? 'bg-[var(--bg-elevated)] border-[var(--accent)]/50 text-[var(--accent)]'
                            : 'bg-[var(--bg-surface)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-strong)]'
                        }`}
                      >
                        <SlidersHorizontal className="w-3.5 h-3.5" />
                        {activeFilterCount > 0 && (
                          <span className="font-num leading-none">{activeFilterCount}</span>
                        )}
                      </button>

                      <div
                        title="Sort library"
                        className="relative h-7 inline-flex items-center"
                      >
                        <ArrowUpDown className="w-3.5 h-3.5 text-[var(--text-muted)] pointer-events-none absolute left-2" />
                        <select
                          aria-label="Sort library"
                          value={sortBy}
                          onChange={(e) => setSortBy(e.target.value as SortOption)}
                          className="h-7 bg-[var(--bg-surface)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] rounded-lg pl-7 pr-2 text-[11px] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)] cursor-pointer max-w-[132px]"
                        >
                          <option value="updated-desc">Updated</option>
                          <option value="updated-asc">Oldest</option>
                          <option value="added-desc">Added</option>
                          <option value="title-asc">A–Z</option>
                          <option value="title-desc">Z–A</option>
                          <option value="year-desc">Year ↓</option>
                          <option value="year-asc">Year ↑</option>
                          <option value="score-desc">Score ↓</option>
                          <option value="score-asc">Score ↑</option>
                          <option value="hours-desc">Hours</option>
                          <option value="price-desc">Price</option>
                          {plugins.timeEstimates && (
                            <option value="estimate-asc">Estimate</option>
                          )}
                        </select>
                      </div>

                      <button
                        type="button"
                        aria-pressed={selectMode}
                        aria-label={selectMode ? 'Done selecting' : 'Select games'}
                        title={selectMode ? 'Done selecting' : 'Select games'}
                        onClick={() => {
                          setSelectMode((p) => !p);
                          setSelectedIds([]);
                        }}
                        className={`h-7 w-7 inline-flex items-center justify-center rounded-lg border transition-colors cursor-pointer ${
                          selectMode
                            ? 'bg-[var(--bg-elevated)] border-[var(--accent)]/50 text-[var(--accent)]'
                            : 'bg-[var(--bg-surface)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-strong)]'
                        }`}
                      >
                        <CheckSquare className="w-3.5 h-3.5" />
                      </button>

                      <div className="h-7 flex items-center bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-lg p-0.5">
                        <button
                          type="button"
                          onClick={() => setLibraryView('grid')}
                          title="Grid view"
                          aria-label="Grid view"
                          aria-pressed={libraryView === 'grid'}
                          className={`h-full w-6 inline-flex items-center justify-center rounded-md cursor-pointer transition-colors ${
                            libraryView === 'grid'
                              ? 'bg-[var(--bg-hover)] text-[var(--text-primary)]'
                              : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                          }`}
                        >
                          <LayoutGrid className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setLibraryView('list')}
                          title="List view"
                          aria-label="List view"
                          aria-pressed={libraryView === 'list'}
                          className={`h-full w-6 inline-flex items-center justify-center rounded-md cursor-pointer transition-colors ${
                            libraryView === 'list'
                              ? 'bg-[var(--bg-hover)] text-[var(--text-primary)]'
                              : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                          }`}
                        >
                          <List className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Multi-Facet Filter Bar */}
                  {showFilters && (
                    <div className="flex flex-wrap items-center gap-2.5 p-2.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] animate-fade-up">
                      <label className="flex items-center gap-1.5 text-xs text-[var(--text-secondary)]">
                        <span>Platform</span>
                        <select
                          value={platformFilter}
                          onChange={(e) => setPlatformFilter(e.target.value)}
                          className="bg-[var(--bg-elevated)] border border-[var(--border-subtle)] rounded-md px-2 py-1 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                        >
                          <option value="all">All</option>
                          {availablePlatforms.map((p) => (
                            <option key={p} value={p}>
                              {p}
                            </option>
                          ))}
                        </select>
                      </label>

                      <label className="flex items-center gap-1.5 text-xs text-[var(--text-secondary)]">
                        <span>Format</span>
                        <select
                          value={formatFilter}
                          onChange={(e) =>
                            setFormatFilter(e.target.value as OwnershipFormat | 'all')
                          }
                          className="bg-[var(--bg-elevated)] border border-[var(--border-subtle)] rounded-md px-2 py-1 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                        >
                          <option value="all">All</option>
                          {OWNERSHIP_FORMATS.filter(Boolean).map((f) => (
                            <option key={f} value={f}>
                              {f}
                            </option>
                          ))}
                        </select>
                      </label>

                      <label className="flex items-center gap-1.5 text-xs text-[var(--text-secondary)]">
                        <span>Genre / Tag</span>
                        <select
                          value={tagFilter}
                          onChange={(e) => setTagFilter(e.target.value)}
                          className="bg-[var(--bg-elevated)] border border-[var(--border-subtle)] rounded-md px-2 py-1 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                        >
                          <option value="all">All</option>
                          {availableTags.map((t) => (
                            <option key={t} value={t}>
                              {t}
                            </option>
                          ))}
                        </select>
                      </label>

                      <label className="flex items-center gap-1.5 text-xs text-[var(--text-secondary)]">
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
                          className="bg-[var(--bg-elevated)] border border-[var(--border-subtle)] rounded-md px-2 py-1 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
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
                          className="text-xs text-[var(--accent)] hover:underline ml-auto cursor-pointer whitespace-nowrap"
                        >
                          Reset filters
                        </button>
                      )}
                    </div>
                  )}

                  {/* Active Filter Summary (when drawer is closed) */}
                  {!showFilters &&
                    (activeFilterCount > 0 || searchQuery.trim() !== '') && (
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 px-0.5 text-[11px] text-[#9CA3AC] animate-fade-up">
                        <span className="text-[#6E7681]">Active filters:</span>
                        {searchQuery.trim() !== '' && (
                          <button
                            type="button"
                            onClick={() => setSearchQuery('')}
                            className="inline-flex items-center gap-1 text-[#D1D5DB] hover:text-white bg-[#111419] border border-white/[0.08] hover:border-white/20 rounded px-2 py-0.5 cursor-pointer"
                          >
                            <span className="truncate max-w-[160px]">
                              Search: {searchQuery.trim()}
                            </span>
                            <X className="w-3 h-3 text-[#6E7681]" />
                          </button>
                        )}
                        {platformFilter !== 'all' && (
                          <button
                            type="button"
                            onClick={() => setPlatformFilter('all')}
                            className="inline-flex items-center gap-1 text-[#D1D5DB] hover:text-white bg-[#111419] border border-white/[0.08] hover:border-white/20 rounded px-2 py-0.5 cursor-pointer"
                          >
                            <span>Platform: {platformFilter}</span>
                            <X className="w-3 h-3 text-[#6E7681]" />
                          </button>
                        )}
                        {formatFilter !== 'all' && (
                          <button
                            type="button"
                            onClick={() => setFormatFilter('all')}
                            className="inline-flex items-center gap-1 text-[#D1D5DB] hover:text-white bg-[#111419] border border-white/[0.08] hover:border-white/20 rounded px-2 py-0.5 cursor-pointer"
                          >
                            <span>Format: {formatFilter}</span>
                            <X className="w-3 h-3 text-[#6E7681]" />
                          </button>
                        )}
                        {tagFilter !== 'all' && (
                          <button
                            type="button"
                            onClick={() => setTagFilter('all')}
                            className="inline-flex items-center gap-1 text-[#D1D5DB] hover:text-white bg-[#111419] border border-white/[0.08] hover:border-white/20 rounded px-2 py-0.5 cursor-pointer"
                          >
                            <span>Tag: {tagFilter}</span>
                            <X className="w-3 h-3 text-[#6E7681]" />
                          </button>
                        )}
                        {archiveCheckFilter !== 'all' && (
                          <button
                            type="button"
                            onClick={() => setArchiveCheckFilter('all')}
                            className="inline-flex items-center gap-1 text-[#D1D5DB] hover:text-white bg-[#111419] border border-white/[0.08] hover:border-white/20 rounded px-2 py-0.5 cursor-pointer"
                          >
                            <span>
                              Check: {archiveCheckFilter.replace('-', ' ')}
                            </span>
                            <X className="w-3 h-3 text-[#6E7681]" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setSearchQuery('');
                            setPlatformFilter('all');
                            setFormatFilter('all');
                            setTagFilter('all');
                            setArchiveCheckFilter('all');
                          }}
                          className="text-[#78B9FF] hover:underline ml-1 cursor-pointer whitespace-nowrap"
                        >
                          Reset all
                        </button>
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
                          className="w-7 h-7 rounded-md bg-[#111419] hover:bg-[#1F252F] border border-white/[0.06] text-xs font-medium text-[#9CA3AC] hover:text-[#F0F2F4] cursor-pointer"
                        >
                          {letter}
                        </button>
                      ))}
                    </div>
                  )}

                  {libraryGames.length === 0 ? (
                    <div className="bg-[#111419] border border-white/[0.08] rounded-lg py-16 px-6 text-center space-y-4">
                      <p className="text-xs text-[#9CA3AC]">
                        {games.length === 0
                          ? 'Your library is empty.'
                          : 'No games match the current search or filters.'}
                      </p>
                      <div className="flex flex-wrap items-center justify-center gap-2.5">
                        {games.length > 0 &&
                          (activeFilterCount > 0 ||
                            searchQuery.trim() !== '' ||
                            statusFilter !== 'all') && (
                            <button
                              type="button"
                              onClick={() => {
                                setSearchQuery('');
                                setStatusFilter('all');
                                setPlatformFilter('all');
                                setFormatFilter('all');
                                setTagFilter('all');
                                setArchiveCheckFilter('all');
                              }}
                              className="px-4 py-2 rounded-md text-xs font-medium bg-[#171B22] hover:bg-[#1F252F] text-[#F0F2F4] border border-white/[0.08] cursor-pointer"
                            >
                              Clear Filters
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
                  ) : alphaMode ? (
                    <div className="space-y-5">
                      {alphaGroups.map(([letter, items]) => (
                        <div key={letter} id={`alpha-${letter}`} className="space-y-2.5">
                          <div className="flex items-center gap-2 border-b border-white/[0.08] pb-1">
                            <span className="text-xs font-semibold text-[#F0F2F4]">
                              {letter}
                            </span>
                            <span className="text-[11px] text-[#6E7681] font-num">
                              {formatNumber(items.length)}
                            </span>
                          </div>
                          {libraryView === 'grid' ? (
                            <div
                              className="grid gap-3"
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
                                  selected={selectedIdSet.has(g.id)}
                                  onOpenGame={handleOpenLibraryCard}
                                  onEditGame={openEditGame}
                                  onContextMenuGame={handleContextMenu}
                                />
                              ))}
                            </div>
                          ) : (
                            <div className="bg-[#111419] border border-white/[0.08] rounded-lg overflow-hidden divide-y divide-white/[0.06]">
                              {items.map((g) => (
                                <GameListRow
                                  key={g.id}
                                  game={g}
                                  hours={gameHoursMap.get(g.id) || 0}
                                  ipName={g.ipId ? ipMap.get(g.ipId)?.name || '' : ''}
                                  selectMode={selectMode}
                                  selected={selectedIdSet.has(g.id)}
                                  onOpenGame={handleOpenLibraryCard}
                                  onEditGame={openEditGame}
                                  onContextMenuGame={handleContextMenu}
                                />
                              ))}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  ) : libraryView === 'grid' ? (
                    <div
                      className="grid gap-3"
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
                          selected={selectedIdSet.has(g.id)}
                          onOpenGame={handleOpenLibraryCard}
                          onEditGame={openEditGame}
                          onContextMenuGame={handleContextMenu}
                        />
                      ))}
                    </div>
                  ) : (
                    <div className="bg-[#111419] border border-white/[0.08] rounded-lg overflow-hidden">
                      <div className="flex items-center justify-between gap-3 px-3.5 py-2 border-b border-white/[0.08] bg-[#0B0D11] text-[11px] font-medium text-[#6C7480]">
                        <div className="flex-1 min-w-0">Title</div>
                        <div className="hidden sm:block w-[96px] shrink-0">Status</div>
                        <div className="hidden lg:block w-[68px] text-right shrink-0">Price</div>
                        <div className="hidden md:block w-[64px] text-right shrink-0">Hours</div>
                        <div className="w-[42px] text-right shrink-0">Score</div>
                        {!selectMode && <div className="w-[56px] shrink-0" />}
                      </div>
                      <div className="divide-y divide-white/[0.06]">
                        {libraryGames.map((g) => (
                          <GameListRow
                            key={g.id}
                            game={g}
                            hours={gameHoursMap.get(g.id) || 0}
                            ipName={g.ipId ? ipMap.get(g.ipId)?.name || '' : ''}
                            selectMode={selectMode}
                            selected={selectedIdSet.has(g.id)}
                            onOpenGame={handleOpenLibraryCard}
                            onEditGame={openEditGame}
                            onContextMenuGame={handleContextMenu}
                          />
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Bulk Edit Action Bar */}
                  {selectMode && selectedIds.length > 0 && (
                    <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-40 flex flex-wrap items-center gap-2 px-3.5 py-2.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-strong)] shadow-2xl text-xs animate-fade-up max-w-[calc(100vw-2rem)]">
                      <span className="font-num font-semibold text-[var(--text-primary)] mr-1 whitespace-nowrap">
                        {selectedIds.length} selected
                      </span>
                      <select
                        defaultValue=""
                        aria-label="Set status for selected games"
                        onChange={(e) => {
                          const v = e.target.value as GameStatus;
                          e.currentTarget.value = '';
                          if (v) void handleBulkStatus(v);
                        }}
                        className="bg-[var(--bg-elevated)] border border-[var(--border-subtle)] rounded-md px-2 py-1 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)] cursor-pointer"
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
                      <select
                        defaultValue=""
                        aria-label="Move selected games to franchise"
                        onChange={(e) => {
                          const v = e.target.value;
                          e.currentTarget.value = '';
                          if (!v) return;
                          if (v === '__new__') {
                            openAddIp();
                            return;
                          }
                          void handleBulkAssignFranchise(v === '__clear__' ? null : v);
                        }}
                        className="bg-[var(--bg-elevated)] border border-[var(--border-subtle)] rounded-md px-2 py-1 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)] cursor-pointer"
                      >
                        <option value="" disabled>
                          Move to franchise...
                        </option>
                        {ips
                          .slice()
                          .sort((a, b) => a.name.localeCompare(b.name, 'en'))
                          .map((ip) => (
                            <option key={ip.id} value={ip.id}>
                              {ip.name}
                            </option>
                          ))}
                        <option value="__new__">+ New franchise...</option>
                        {ips.length > 0 && (
                          <option value="__clear__">Remove from franchise</option>
                        )}
                      </select>
                      {customLists.length > 0 && (
                        <select
                          defaultValue=""
                          aria-label="Add selected games to collection"
                          onChange={(e) => {
                            const v = e.target.value;
                            e.currentTarget.value = '';
                            if (v) void handleBulkAddToList(v);
                          }}
                          className="bg-[var(--bg-elevated)] border border-[var(--border-subtle)] rounded-md px-2 py-1 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)] cursor-pointer"
                        >
                          <option value="" disabled>
                            Add to collection...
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
                        className="px-2.5 py-1 rounded-md bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] border border-[var(--border-subtle)] text-[#E3B864] cursor-pointer whitespace-nowrap"
                      >
                        Favorite
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleBulkFavorite(false)}
                        className="px-2.5 py-1 rounded-md bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer whitespace-nowrap"
                      >
                        Unstar
                      </button>
                      <button
                        type="button"
                        onClick={handleBulkDelete}
                        className="px-2.5 py-1 rounded-md bg-[#D96B6B]/15 hover:bg-[#D96B6B]/25 text-[#D96B6B] cursor-pointer whitespace-nowrap"
                      >
                        Delete
                      </button>
                      <button
                        type="button"
                        aria-label="Cancel selection"
                        title="Cancel selection"
                        onClick={() => {
                          setSelectedIds([]);
                          setSelectMode(false);
                        }}
                        className="p-1 rounded-md text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* FAVORITES */}
              {route === 'favorites' && (
                <div className="animate-fade-up space-y-3.5 pb-10 max-w-[1320px] mx-auto">
                  {favoriteGames.length > 0 && (
                    <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-2">
                      <span className="text-xs text-[var(--text-muted)] font-num">
                        {formatNumber(favoriteGames.length)}{' '}
                        {favoriteGames.length === 1 ? 'title' : 'titles'}
                      </span>
                    </div>
                  )}
                  {favoriteGames.length === 0 ? (
                    <div className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-lg py-10 text-center space-y-3">
                      <p className="text-xs text-[var(--text-secondary)]">
                        No favorite games yet. Star a title from its details page or right-click menu.
                      </p>
                      <button
                        type="button"
                        onClick={() => navigate('library')}
                        className="px-3 py-1.5 rounded-md text-xs font-medium bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-[var(--text-primary)] border border-[var(--border-subtle)] cursor-pointer"
                      >
                        Browse Library
                      </button>
                    </div>
                  ) : (
                    <div
                      className="grid gap-3"
                      style={{
                        gridTemplateColumns: `repeat(auto-fill, minmax(${LIBRARY_SIZE_PX[librarySize]}px, 1fr))`,
                      }}
                    >
                      {favoriteGames.map((g) => (
                        <GamePosterCard
                          key={g.id}
                          game={g}
                          hours={gameHoursMap.get(g.id) || 0}
                          onOpenGame={handleOpenGameCard}
                          onEditGame={openEditGame}
                          onContextMenuGame={handleContextMenu}
                        />
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* FRANCHISES GRID — 2:3 game-matched poster covers, fully theme-aware */}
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
                  .sort((a, b) => {
                    if (ipSort === 'name') return a.ip.name.localeCompare(b.ip.name, 'en');
                    if (ipSort === 'hours') return b.hours - a.hours;
                    if (ipSort === 'score') return (b.avg ?? -1) - (a.avg ?? -1);
                    return b.linked.length - a.linked.length || a.ip.name.localeCompare(b.ip.name, 'en');
                  });

                const totalLinkedTitles = enriched.reduce((s, e) => s + e.linked.length, 0);
                const totalIpHours = enriched.reduce((s, e) => s + e.hours, 0);

                return (
                  <div className="animate-fade-up space-y-3.5 pb-10 max-w-[1320px] mx-auto">
                    {ips.length > 0 && (
                      <div className="flex items-center justify-between gap-3 border-b border-[var(--border-subtle)] pb-2">
                        <div className="flex items-center gap-2 text-xs text-[var(--text-muted)] font-num min-w-0">
                          <span>{formatNumber(ips.length)}</span>
                          <span aria-hidden="true">·</span>
                          <span>
                            {formatNumber(totalLinkedTitles)}{' '}
                            {totalLinkedTitles === 1 ? 'game' : 'games'}
                          </span>
                          {totalIpHours > 0 && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>{formatNumber(totalIpHours, 0)}h</span>
                            </>
                          )}
                        </div>
                        <div title="Sort" className="relative h-7 inline-flex items-center shrink-0">
                          <ArrowUpDown className="w-3.5 h-3.5 text-[var(--text-muted)] pointer-events-none absolute left-2" />
                          <select
                            aria-label="Sort"
                            value={ipSort}
                            onChange={(e) =>
                              setIpSort(e.target.value as 'count' | 'name' | 'hours' | 'score')
                            }
                            className="h-7 bg-[var(--bg-surface)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] rounded-lg pl-7 pr-2 text-[11px] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)] cursor-pointer"
                          >
                            <option value="count">Most titles</option>
                            <option value="name">A–Z</option>
                            <option value="hours">Hours</option>
                            <option value="score">Score</option>
                          </select>
                        </div>
                      </div>
                    )}

                    {ips.length === 0 ? (
                      <div className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-xl py-10 text-center">
                        <p className="text-xs text-[var(--text-secondary)]">No franchises yet.</p>
                      </div>
                    ) : (
                      <div
                        className="grid gap-3"
                        style={{
                          gridTemplateColumns: `repeat(auto-fill, minmax(${LIBRARY_SIZE_PX[librarySize]}px, 1fr))`,
                        }}
                      >
                        {enriched.map(({ ip, linked, completed, avg, yearSpan }) => {
                          const pct =
                            linked.length > 0
                              ? Math.round((completed / linked.length) * 100)
                              : 0;
                          const fallbackCover = linked.find((g) => g.cover)?.cover || '';
                          const coverSrc = ip.cover || fallbackCover || ip.background;
                          return (
                            <div
                              key={ip.id}
                              role="button"
                              tabIndex={0}
                              onClick={() => navigate('ip', { ipId: ip.id })}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                  e.preventDefault();
                                  navigate('ip', { ipId: ip.id });
                                }
                              }}
                              className="group cursor-pointer select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] card-corner"
                            >
                              <div className="relative aspect-[2/3] w-full card-corner overflow-hidden bg-[var(--bg-surface)] border border-[var(--border-subtle)] group-hover:border-[var(--border-strong)] card-lift">
                                <CoverArt
                                  title={ip.name}
                                  src={coverSrc}
                                  className="poster-img w-full h-full"
                                />
                                <div className="poster-scrim absolute inset-0">
                                  <div className="absolute top-2 right-2 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity duration-200">
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        openEditIp(ip);
                                      }}
                                      aria-label={`Edit ${ip.name}`}
                                      className="scrim-btn p-1.5 rounded-lg backdrop-blur-sm border transition-colors cursor-pointer"
                                    >
                                      <Edit3 className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                  {linked.length > 0 && (
                                    <div className="absolute bottom-0 inset-x-0 h-[3px] bg-black/45">
                                      <div
                                        className="h-full bg-[#34C77B] transition-all duration-200"
                                        style={{ width: `${pct}%` }}
                                      />
                                    </div>
                                  )}
                                </div>
                              </div>
                              <div className="pt-2 space-y-0.5">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-xs font-semibold text-[var(--text-primary)] truncate group-hover:text-[var(--accent)] transition-colors">
                                    {ip.name}
                                  </span>
                                  {avg != null && (
                                    <span className="poster-score text-[11px] font-num text-[var(--text-secondary)] shrink-0">
                                      {formatNumber(avg, 1)}
                                    </span>
                                  )}
                                </div>
                                <div className="poster-meta flex items-center justify-between gap-2 text-[11px] font-num text-[var(--text-muted)]">
                                  <span className="truncate">
                                    {formatNumber(linked.length)}{' '}
                                    {linked.length === 1 ? 'title' : 'titles'}
                                  </span>
                                  {yearSpan && <span className="shrink-0">{yearSpan}</span>}
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* FRANCHISE DETAIL — Theme-aware light/dark hero with matching 2:3 cover */}
              {route === 'ip' && (
                <div className="animate-fade-up pb-12 max-w-[1200px] mx-auto">
                  {!selectedIp ? (
                    <div className="py-16 text-center space-y-3">
                      <p className="text-xs text-[var(--text-secondary)]">Franchise not found.</p>
                      <button
                        type="button"
                        onClick={() => navigate('ips')}
                        className="px-4 py-2 rounded-md text-xs bg-[var(--bg-elevated)] text-[var(--text-primary)] border border-[var(--border-subtle)] cursor-pointer"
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
                      const heroCover =
                        selectedIp.cover || linked.find((g) => g.cover)?.cover || '';
                      const heroBg = selectedIp.background || heroCover;

                      return (
                        <div className="space-y-6">
                          <div className="hero-surface relative overflow-hidden -mx-4 sm:-mx-5 -mt-4 px-4 sm:px-7 pt-5 pb-7 border-b border-[var(--border-subtle)]">
                            {heroBg && (
                              <img
                                src={heroBg}
                                alt=""
                                aria-hidden="true"
                                decoding="async"
                                referrerPolicy="no-referrer"
                                className="absolute inset-0 w-full h-full object-cover opacity-20 pointer-events-none"
                              />
                            )}
                            <div className="hero-overlay-t absolute inset-0" />
                            <div className="hero-overlay-r absolute inset-0" />
                            <div className="relative space-y-4">
                              <button
                                type="button"
                                onClick={() => navigate('ips')}
                                className="inline-flex items-center gap-1.5 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                              >
                                <ArrowLeft className="w-3.5 h-3.5" />
                                Franchises
                              </button>

                              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-5">
                                <div className="flex items-end gap-5 min-w-0">
                                  <CoverArt
                                    title={selectedIp.name}
                                    src={heroCover}
                                    className="hidden sm:block w-[126px] md:w-[144px] aspect-[2/3] card-corner shrink-0 border border-[var(--border-strong)] shadow-lg"
                                  />
                                  <div className="space-y-2 max-w-2xl min-w-0">
                                    <div className="flex flex-wrap items-baseline gap-3">
                                      <h1 className="font-display text-2xl sm:text-3xl font-bold text-[var(--text-primary)]">
                                        {selectedIp.name}
                                      </h1>
                                      {yearSpan && (
                                        <span className="text-sm font-num text-[var(--text-muted)]">
                                          {yearSpan}
                                        </span>
                                      )}
                                    </div>
                                    {selectedIp.description && (
                                      <p className="text-sm text-[var(--text-secondary)] leading-6">
                                        {selectedIp.description}
                                      </p>
                                    )}
                                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-1 text-xs text-[var(--text-secondary)] font-num">
                                      <span>
                                        <strong className="text-[var(--text-primary)]">
                                          {formatNumber(linked.length)}
                                        </strong>{' '}
                                        {linked.length === 1 ? 'title' : 'titles'}
                                      </span>
                                      <span>
                                        <strong className="text-[#2EA868]">
                                          {completedCount}/{linked.length}
                                        </strong>{' '}
                                        ({pct}%)
                                      </span>
                                      <span>
                                        <strong className="text-[var(--text-primary)]">
                                          {formatNumber(hours, 1)}h
                                        </strong>
                                      </span>
                                      {avg != null && (
                                        <span>
                                          Avg{' '}
                                          <strong className="text-[var(--text-primary)]">
                                            {formatNumber(avg, 1)}
                                          </strong>
                                        </span>
                                      )}
                                      {priced.length > 0 && (
                                        <span>
                                          <strong className="text-[var(--text-primary)]">
                                            {formatCurrency(totalSpent)}
                                          </strong>
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                </div>

                                <div className="flex flex-wrap items-center gap-2 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => openEditIp(selectedIp)}
                                    className="px-3.5 py-2 rounded-lg text-xs bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] text-[var(--text-primary)] border border-[var(--border-subtle)] cursor-pointer"
                                  >
                                    Edit
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => requestDeleteIp(selectedIp)}
                                    className="px-3.5 py-2 rounded-lg text-xs text-[#D96B6B] hover:bg-[#D96B6B]/10 cursor-pointer"
                                  >
                                    Delete
                                  </button>
                                </div>
                              </div>
                            </div>
                          </div>

                          {/* Franchise Toolbar: View Toggle */}
                          {linked.length > 0 && (
                            <div className="flex items-center justify-end">
                              <div className="flex items-center bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-lg p-0.5 text-xs">
                                <button
                                  type="button"
                                  onClick={() => setIpViewMode('grid')}
                                  className={`px-3 py-1 rounded-md cursor-pointer transition-colors ${
                                    ipViewMode === 'grid'
                                      ? 'bg-[var(--bg-hover)] text-[var(--text-primary)]'
                                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                                  }`}
                                >
                                  Grid
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setIpViewMode('timeline')}
                                  className={`px-3 py-1 rounded-md cursor-pointer transition-colors ${
                                    ipViewMode === 'timeline'
                                      ? 'bg-[var(--bg-hover)] text-[var(--text-primary)]'
                                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                                  }`}
                                >
                                  Timeline
                                </button>
                              </div>
                            </div>
                          )}

                          {linked.length === 0 ? (
                            <div className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-xl py-12 text-center text-xs text-[var(--text-muted)]">
                              No games linked yet.
                            </div>
                          ) : ipViewMode === 'grid' ? (
                            <div
                              className="grid gap-3"
                              style={{
                                gridTemplateColumns: `repeat(auto-fill, minmax(${LIBRARY_SIZE_PX[librarySize]}px, 1fr))`,
                              }}
                            >
                              {timelineGames.map((g) => (
                                <GamePosterCard
                                  key={g.id}
                                  game={g}
                                  hours={gameHoursMap.get(g.id) || 0}
                                  onOpenGame={handleOpenGameCard}
                                  onEditGame={openEditGame}
                                  onContextMenuGame={handleContextMenu}
                                />
                              ))}
                            </div>
                          ) : (
                            <div className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-xl divide-y divide-[var(--border-subtle)]">
                              {timelineGames.map((g) => {
                                const hrs = gameHoursMap.get(g.id) || 0;
                                return (
                                  <div
                                    key={g.id}
                                    className="flex items-center justify-between gap-4 px-4 py-3 hover:bg-[var(--bg-hover)]/50 transition-colors"
                                  >
                                    <div className="flex items-center gap-4 min-w-0 flex-1">
                                      <div className="w-12 text-xs font-num font-semibold text-[var(--text-secondary)] shrink-0">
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
                                          className="w-9 h-[50px] card-corner-sm shrink-0"
                                          placeholderTextClass="text-[10px]"
                                        />
                                        <div className="min-w-0">
                                          <div className="text-sm font-medium text-[var(--text-primary)] truncate">
                                            {g.title}
                                          </div>
                                          <div className="text-xs text-[var(--text-muted)] mt-0.5 truncate">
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
                                      className="p-1.5 rounded text-[var(--text-muted)] hover:text-[#D96B6B] hover:bg-[#D96B6B]/10 cursor-pointer shrink-0"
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

              {/* CUSTOM LIST DETAIL */}
              {route === 'list' && (
                <div className="animate-fade-up pb-12 max-w-[1040px] mx-auto">
                  {!selectedList ? (
                    <div className="py-16 text-center space-y-3">
                      <p className="text-xs text-[#9CA3AC]">Collection not found.</p>
                      <button
                        type="button"
                        onClick={() => navigate('dashboard')}
                        className="px-4 py-2 rounded-md text-xs bg-[#171B22] text-[#F0F2F4] cursor-pointer"
                      >
                        Back to Home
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
                              onClick={() => navigate('dashboard')}
                              className="inline-flex items-center gap-1.5 text-xs text-[#9CA3AC] hover:text-[#F0F2F4] cursor-pointer"
                            >
                              <ArrowLeft className="w-3.5 h-3.5" />
                              Home
                            </button>

                            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                              <div className="space-y-1.5 max-w-2xl">
                                <div className="flex items-center gap-2.5">
                                  <h1 className="text-2xl sm:text-3xl font-bold text-[#F0F2F4]">
                                    {selectedList.name}
                                  </h1>
                                  {selectedList.isRanked && (
                                    <span className="text-xs text-[#78B9FF]">Ranked</span>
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
                                  className="px-3.5 py-2 rounded-md text-xs bg-[#171B22] hover:bg-[#1F252F] text-[#F0F2F4] border border-white/[0.08] cursor-pointer"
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
                                  className="bg-[#111419] border border-white/[0.08] rounded-md px-3 py-1.5 text-xs text-[#F0F2F4] min-w-[220px] focus:outline-none focus:border-[#3B93FF]"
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
                            <div className="bg-[#111419] border border-white/[0.08] rounded-lg py-14 text-center text-xs text-[#6E7681]">
                              No games in this list yet. Add a title using the selector above or from any game detail page.
                            </div>
                          ) : (
                            <div className="bg-[#111419] border border-white/[0.08] rounded-lg divide-y divide-white/[0.06]">
                              {listGames.map((g, idx) => (
                                <div
                                  key={g.id}
                                  className="flex items-center justify-between gap-4 px-4 py-3 hover:bg-[#171B22]/40 transition-colors"
                                >
                                  <div className="flex items-center gap-3.5 min-w-0 flex-1">
                                    {selectedList.isRanked && (
                                      <span className="w-8 text-xs font-num font-semibold text-[#78B9FF] shrink-0">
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
                                        className="w-9 h-[50px] card-corner-sm shrink-0"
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
                                          className="p-1.5 rounded text-[#6E7681] hover:text-[#F0F2F4] hover:bg-[#1F252F] disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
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
                                          className="p-1.5 rounded text-[#6E7681] hover:text-[#F0F2F4] hover:bg-[#1F252F] disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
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

              {/* UNIFIED HUB: borderless two-column layout matching Settings */}
              {(route === 'statistics' ||
                route === 'history' ||
                route === 'backlog' ||
                route === 'compare' ||
                route === 'suggestions') && (() => {
                const statsSections = [
                  { id: 'statistics', label: 'Analytics', icon: BarChart3, count: null },
                  { id: 'history', label: 'History', icon: Clock, count: experiences.length },
                  { id: 'backlog', label: 'Backlog', icon: Bookmark, count: backlogGames.length },
                  { id: 'compare', label: 'Compare', icon: Layers, count: null },
                  { id: 'suggestions', label: 'Suggestions', icon: Sparkles, count: null },
                ] as const;

                const activeSugSearch =
                  suggestionsKind === 'games'
                    ? famousListQuery
                    : suggestionsKind === 'dlcs'
                    ? dlcListQuery
                    : franchiseListQuery;
                const setActiveSugSearch = (val: string) => {
                  if (suggestionsKind === 'games') {
                    setFamousListQuery(val);
                    setSuggestionsVisibleCount(40);
                  } else if (suggestionsKind === 'dlcs') {
                    setDlcListQuery(val);
                    setDlcSuggestionsVisibleCount(40);
                  } else {
                    setFranchiseListQuery(val);
                    setFranchiseSuggestionsVisibleCount(40);
                  }
                };

                return (
                <div className="animate-fade-up pb-8 max-w-[1080px] mx-auto space-y-4">
                  {/* Two-column Borderless Layout matching Settings */}
                  <div className="flex flex-col sm:flex-row gap-6 items-start pt-1">
                    <aside className="w-full sm:w-[168px] shrink-0 space-y-2.5">
                      {route === 'suggestions' && (
                        <div className="relative">
                          <Search className="w-3 h-3 text-[var(--text-muted)] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                          <input
                            type="text"
                            value={activeSugSearch}
                            onChange={(e) => setActiveSugSearch(e.target.value)}
                            placeholder={
                              suggestionsKind === 'games'
                                ? 'Search games...'
                                : suggestionsKind === 'dlcs'
                                ? 'Search DLCs...'
                                : 'Search franchises...'
                            }
                            aria-label="Search suggestions"
                            className="w-full bg-[var(--bg-surface)]/70 border border-[var(--border-subtle)] rounded-md pl-7 pr-6 py-1 text-[11px] text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none focus:border-[var(--accent)]"
                          />
                          {activeSugSearch && (
                            <button
                              type="button"
                              onClick={() => setActiveSugSearch('')}
                              aria-label="Clear suggestions search"
                              className="absolute right-1.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      )}

                      <nav
                        aria-label="Archive sections"
                        className="w-full flex sm:flex-col gap-0.5 overflow-x-auto sm:overflow-visible border-b sm:border-b-0 border-[var(--border-subtle)] pb-2 sm:pb-0"
                      >
                        {statsSections.map((tab) => {
                          const Icon = tab.icon;
                          const active = route === tab.id;
                          return (
                            <button
                              key={tab.id}
                              type="button"
                              onClick={() => navigate(tab.id)}
                              className={`relative flex items-center justify-between gap-2 text-left px-2.5 py-2 text-xs rounded-md whitespace-nowrap transition-colors cursor-pointer ${
                                active
                                  ? 'text-[var(--text-primary)] bg-[var(--bg-surface)]/80 font-medium'
                                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)]/45'
                              }`}
                            >
                              {active && (
                                <span className="hidden sm:block absolute left-0 top-1.5 bottom-1.5 w-[2.5px] rounded-full bg-[var(--accent)]" />
                              )}
                              <span className="flex items-center gap-2 min-w-0">
                                <Icon
                                  className={`w-3.5 h-3.5 shrink-0 ${
                                    active ? 'text-[var(--accent)]' : 'text-[var(--text-muted)]'
                                  }`}
                                />
                                <span className="truncate">{tab.label}</span>
                              </span>
                              {tab.count != null && (
                                <span className="text-[10px] font-num text-[var(--text-muted)] shrink-0">
                                  {formatNumber(tab.count)}
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </nav>
                    </aside>

                    <div className="flex-1 min-w-0 w-full space-y-4">
                  {/* ANALYTICS TAB */}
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
                        timeEstimatesEnabled={plugins.timeEstimates}
                        onOpenIp={(ipId) => navigate('ip', { ipId })}
                        onOpenGame={(gameId) => navigate('game', { gameId })}
                      />
                    </Suspense>
                  )}

                  {/* COMPARE TAB */}
                  {route === 'compare' && (
                    <Suspense
                      fallback={
                        <div className="py-16 text-center text-xs text-[#6E7681]">
                          Loading view...
                        </div>
                      }
                    >
                      <CompareView
                        games={games}
                        gameHoursMap={gameHoursMap}
                        timeEstimatesEnabled={plugins.timeEstimates}
                        onOpenGame={(gameId) => navigate('game', { gameId })}
                      />
                    </Suspense>
                  )}

                  {/* HISTORY TAB */}
                  {route === 'history' && (
                    <div>
                      {sortedExperiences.length === 0 ? (
                        <div className="py-12 text-center text-xs text-[var(--text-muted)]">
                          No sessions logged yet.
                        </div>
                      ) : (
                        <div className="divide-y divide-[var(--border-subtle)]">
                          {sortedExperiences.map((exp) => {
                            const g = gameMap.get(exp.gameId);
                            if (!g) return null;
                            return (
                              <div
                                key={exp.id}
                                className="flex items-start justify-between gap-3 py-2.5 px-2 -mx-2 rounded-md hover:bg-[var(--bg-surface)]/50 transition-colors"
                              >
                                <button
                                  type="button"
                                  onClick={() => navigate('game', { gameId: g.id })}
                                  className="flex items-start gap-2.5 text-left min-w-0 flex-1 cursor-pointer"
                                >
                                  <CoverArt
                                    title={g.title}
                                    src={g.cover}
                                    className="w-8 h-10 card-corner-sm shrink-0"
                                    placeholderTextClass="text-[9px]"
                                  />
                                  <div className="min-w-0 space-y-0.5">
                                    <div className="text-xs font-semibold text-[var(--text-primary)] truncate">
                                      {g.title}
                                    </div>
                                    <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-[var(--text-secondary)]">
                                      <span className="font-num">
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
                                      <p className="text-[11px] text-[var(--text-secondary)] leading-4 line-clamp-1">
                                        {exp.notes}
                                      </p>
                                    )}
                                  </div>
                                </button>
                                <div className="flex items-center gap-0.5 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => openEditSession(g, exp)}
                                    title="Edit session"
                                    aria-label="Edit session"
                                    className="p-1.5 rounded-md text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] cursor-pointer"
                                  >
                                    <Edit3 className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => void handleDeleteExperience(exp.id)}
                                    title="Delete session"
                                    aria-label="Delete session"
                                    className="p-1.5 rounded-md text-[var(--text-muted)] hover:text-[#D96B6B] hover:bg-[#D96B6B]/10 cursor-pointer"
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

                  {/* BACKLOG TAB */}
                  {route === 'backlog' && (
                    <div className="space-y-3.5">
                      {backlogGames.length > 0 && (
                        <div className="flex flex-wrap items-center justify-end gap-2">
                          {plugins.timeEstimates && backlogGames.length > 1 && (
                            <select
                              value={backlogSort}
                              onChange={(e) =>
                                setBacklogSort(e.target.value as 'recent' | 'shortest')
                              }
                              aria-label="Sort backlog"
                              className="bg-[var(--bg-surface)]/70 border border-[var(--border-subtle)] rounded-md px-2.5 py-1.5 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                            >
                              <option value="recent">Recently updated</option>
                              <option value="shortest">Shortest estimate</option>
                            </select>
                          )}
                          <button
                            type="button"
                            onClick={pickRandomBacklog}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium bg-[var(--bg-surface)]/70 hover:bg-[var(--bg-hover)] text-[var(--text-primary)] border border-[var(--border-subtle)] cursor-pointer transition-colors"
                          >
                            <Shuffle className="w-3.5 h-3.5" />
                            Pick Random
                          </button>
                        </div>
                      )}

                      {backlogGames.length === 0 ? (
                        <div className="py-12 text-center text-xs text-[var(--text-muted)]">
                          Your backlog is empty.
                        </div>
                      ) : (
                        <div
                          className="grid gap-3"
                          style={{
                            gridTemplateColumns: `repeat(auto-fill, minmax(${LIBRARY_SIZE_PX[librarySize]}px, 1fr))`,
                          }}
                        >
                          {backlogGames.map((g) => (
                            <GamePosterCard
                              key={g.id}
                              game={g}
                              hours={gameHoursMap.get(g.id) || 0}
                              onOpenGame={handleOpenGameCard}
                              onEditGame={openEditGame}
                              onContextMenuGame={handleContextMenu}
                            />
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {/* SUGGESTIONS TAB — Games, DLCs & Franchises */}
                  {route === 'suggestions' && (() => {
                    const isGamesTab = suggestionsKind === 'games';
                    const isDlcsTab = suggestionsKind === 'dlcs';
                    const isFranchisesTab = suggestionsKind === 'franchises';
                    const normText = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');

                    // Games data
                    const gameQuery = famousListQuery.trim().toLowerCase();
                    const filteredGames = allSuggestions.filter((entry) => {
                      const inLib = existingTitleKeys.has(normText(entry.title));
                      if (suggestionFilter === 'missing' && inLib) return false;
                      if (suggestionFilter === 'added' && !inLib) return false;
                      if (!gameQuery) return true;
                      return (
                        entry.title.toLowerCase().includes(gameQuery) ||
                        entry.developer.toLowerCase().includes(gameQuery) ||
                        String(entry.releaseYear).includes(gameQuery) ||
                        (entry.aliases?.some((a) => a.toLowerCase().includes(gameQuery)) ?? false)
                      );
                    });
                    const visibleGames = filteredGames.slice(0, suggestionsVisibleCount);
                    const hasMoreGames = filteredGames.length > visibleGames.length;
                    const addedGamesCount = allSuggestions.filter((entry) =>
                      existingTitleKeys.has(normText(entry.title))
                    ).length;

                    // DLCs data
                    const dlcQuery = dlcListQuery.trim().toLowerCase();
                    const getDlcStatus = (entry: FamousDlcEntry) => {
                      const baseGame = gamesByNormalizedTitle.get(normText(entry.parentGame));
                      const dlcAdded = baseGame
                        ? (baseGame.dlcs || []).some(
                            (d) => normText(d.title) === normText(entry.title)
                          )
                        : false;
                      return { baseGame, dlcAdded };
                    };
                    const ownedBaseDlcCount = allDlcSuggestions.filter(
                      (entry) => Boolean(gamesByNormalizedTitle.get(normText(entry.parentGame)))
                    ).length;
                    const addedDlcCount = allDlcSuggestions.filter(
                      (entry) => getDlcStatus(entry).dlcAdded
                    ).length;
                    const filteredDlcs = allDlcSuggestions.filter((entry) => {
                      const { baseGame, dlcAdded } = getDlcStatus(entry);
                      if (dlcSuggestionFilter === 'owned' && !baseGame) return false;
                      if (dlcSuggestionFilter === 'added' && !dlcAdded) return false;
                      if (!dlcQuery) return true;
                      return (
                        entry.title.toLowerCase().includes(dlcQuery) ||
                        entry.parentGame.toLowerCase().includes(dlcQuery) ||
                        entry.type.toLowerCase().includes(dlcQuery) ||
                        String(entry.releaseYear).includes(dlcQuery) ||
                        (entry.aliases?.some((a) => a.toLowerCase().includes(dlcQuery)) ?? false)
                      );
                    });
                    const visibleDlcs = filteredDlcs.slice(0, dlcSuggestionsVisibleCount);
                    const hasMoreDlcs = filteredDlcs.length > visibleDlcs.length;

                    // Franchises data (derived purely from existing game suggestions)
                    const franchiseQuery = franchiseListQuery.trim().toLowerCase();
                    const ipByNormName = new Map(ips.map((i) => [normText(i.name), i]));
                    const getFranchiseStatus = (franchise: FamousFranchiseEntry) => {
                      const existingIp = ipByNormName.get(normText(franchise.name)) ?? null;
                      let ownedCount = 0;
                      let needsLinkCount = 0;
                      for (const g of franchise.games) {
                        const existingGame = gamesByNormalizedTitle.get(normText(g.title));
                        if (existingGame) {
                          ownedCount++;
                          if (!existingGame.ipId) needsLinkCount++;
                        }
                      }
                      const allAdded =
                        Boolean(existingIp) &&
                        ownedCount === franchise.games.length &&
                        needsLinkCount === 0;
                      return { existingIp, ownedCount, needsLinkCount, allAdded };
                    };
                    const addedFranchisesCount = allFranchiseSuggestions.filter(
                      (f) => getFranchiseStatus(f).allAdded
                    ).length;
                    const filteredFranchises = allFranchiseSuggestions.filter((franchise) => {
                      const { allAdded } = getFranchiseStatus(franchise);
                      if (franchiseSuggestionFilter === 'missing' && allAdded) return false;
                      if (franchiseSuggestionFilter === 'added' && !allAdded) return false;
                      if (!franchiseQuery) return true;
                      return (
                        franchise.name.toLowerCase().includes(franchiseQuery) ||
                        franchise.games.some((g) =>
                          g.title.toLowerCase().includes(franchiseQuery)
                        )
                      );
                    });
                    const visibleFranchises = filteredFranchises.slice(
                      0,
                      franchiseSuggestionsVisibleCount
                    );
                    const hasMoreFranchises =
                      filteredFranchises.length > visibleFranchises.length;

                    return (
                      <div className="space-y-3">
                        {/* Single clean top bar: Games/DLCs/Franchises switcher + filter + Add button */}
                        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)]">
                          <div className="flex items-center gap-5 -mb-px">
                            <button
                              type="button"
                              onClick={() => setSuggestionsKind('games')}
                              className={`pb-2.5 text-xs font-medium transition-colors cursor-pointer border-b-2 whitespace-nowrap ${
                                isGamesTab
                                  ? 'border-[var(--accent)] text-[var(--text-primary)]'
                                  : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                              }`}
                            >
                              Games
                              <span className="ml-1.5 font-num text-[11px] opacity-70">
                                {formatNumber(allSuggestions.length)}
                              </span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setSuggestionsKind('dlcs')}
                              className={`pb-2.5 text-xs font-medium transition-colors cursor-pointer border-b-2 whitespace-nowrap ${
                                isDlcsTab
                                  ? 'border-[var(--accent)] text-[var(--text-primary)]'
                                  : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                              }`}
                            >
                              DLCs
                              <span className="ml-1.5 font-num text-[11px] opacity-70">
                                {formatNumber(allDlcSuggestions.length)}
                              </span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setSuggestionsKind('franchises')}
                              className={`pb-2.5 text-xs font-medium transition-colors cursor-pointer border-b-2 whitespace-nowrap ${
                                isFranchisesTab
                                  ? 'border-[var(--accent)] text-[var(--text-primary)]'
                                  : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                              }`}
                            >
                              Franchises
                              <span className="ml-1.5 font-num text-[11px] opacity-70">
                                {formatNumber(allFranchiseSuggestions.length)}
                              </span>
                            </button>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 pb-1.5">
                            {isGamesTab ? (
                              <>
                                <div className="flex items-center gap-0.5">
                                  {(
                                    [
                                      { id: 'all', label: 'All' },
                                      { id: 'missing', label: 'Missing' },
                                      { id: 'added', label: `Added (${addedGamesCount})` },
                                    ] as const
                                  ).map((f) => (
                                    <button
                                      key={f.id}
                                      type="button"
                                      onClick={() => {
                                        setSuggestionFilter(f.id);
                                        setSuggestionsVisibleCount(40);
                                      }}
                                      className={`px-2 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                                        suggestionFilter === f.id
                                          ? 'bg-[var(--bg-surface)]/90 text-[var(--text-primary)]'
                                          : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)]/45'
                                      }`}
                                    >
                                      {f.label}
                                    </button>
                                  ))}
                                </div>
                                <button
                                  type="button"
                                  onClick={() => setNewSugOpen((prev) => !prev)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold btn-primary cursor-pointer"
                                >
                                  <Plus className="w-3.5 h-3.5" />
                                  {newSugOpen ? 'Close' : 'Add'}
                                </button>
                              </>
                            ) : isDlcsTab ? (
                              <>
                                <div className="flex items-center gap-0.5">
                                  {(
                                    [
                                      { id: 'all', label: 'All' },
                                      { id: 'owned', label: `Mine (${ownedBaseDlcCount})` },
                                      { id: 'added', label: `Added (${addedDlcCount})` },
                                    ] as const
                                  ).map((f) => (
                                    <button
                                      key={f.id}
                                      type="button"
                                      onClick={() => {
                                        setDlcSuggestionFilter(f.id);
                                        setDlcSuggestionsVisibleCount(40);
                                      }}
                                      className={`px-2 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                                        dlcSuggestionFilter === f.id
                                          ? 'bg-[var(--bg-surface)]/90 text-[var(--text-primary)]'
                                          : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)]/45'
                                      }`}
                                    >
                                      {f.label}
                                    </button>
                                  ))}
                                </div>
                                <button
                                  type="button"
                                  onClick={() => setNewDlcSugOpen((prev) => !prev)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold btn-primary cursor-pointer"
                                >
                                  <Plus className="w-3.5 h-3.5" />
                                  {newDlcSugOpen ? 'Close' : 'Add'}
                                </button>
                              </>
                            ) : (
                              <div className="flex items-center gap-0.5">
                                {(
                                  [
                                    { id: 'all', label: 'All' },
                                    { id: 'missing', label: 'Missing' },
                                    { id: 'added', label: `Added (${addedFranchisesCount})` },
                                  ] as const
                                ).map((f) => (
                                  <button
                                    key={f.id}
                                    type="button"
                                    onClick={() => {
                                      setFranchiseSuggestionFilter(f.id);
                                      setFranchiseSuggestionsVisibleCount(40);
                                    }}
                                    className={`px-2 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                                      franchiseSuggestionFilter === f.id
                                        ? 'bg-[var(--bg-surface)]/90 text-[var(--text-primary)]'
                                        : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)]/45'
                                    }`}
                                  >
                                    {f.label}
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>
                        </div>

                        {isGamesTab ? (
                          <>
                            {newSugOpen && (
                              <form
                                onSubmit={handleAddCustomSuggestion}
                                className="py-3 border-b border-[var(--border-subtle)] grid grid-cols-1 sm:grid-cols-4 gap-3 items-end"
                              >
                                <div className="sm:col-span-2">
                                  <label className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">
                                    Game Title *
                                  </label>
                                  <input
                                    type="text"
                                    required
                                    value={newSugTitle}
                                    onChange={(e) => setNewSugTitle(e.target.value)}
                                    placeholder="e.g. Hades II"
                                    className="w-full bg-[var(--bg-surface)]/70 border border-[var(--border-subtle)] rounded-md px-3 py-1.5 text-xs text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none focus:border-[var(--accent)]"
                                  />
                                </div>
                                <div>
                                  <label className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">
                                    Developer *
                                  </label>
                                  <input
                                    type="text"
                                    required
                                    value={newSugDev}
                                    onChange={(e) => setNewSugDev(e.target.value)}
                                    placeholder="e.g. Supergiant Games"
                                    className="w-full bg-[var(--bg-surface)]/70 border border-[var(--border-subtle)] rounded-md px-3 py-1.5 text-xs text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none focus:border-[var(--accent)]"
                                  />
                                </div>
                                <div className="flex items-end gap-2">
                                  <div className="flex-1 min-w-0">
                                    <label className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">
                                      Year *
                                    </label>
                                    <input
                                      type="number"
                                      required
                                      min={1950}
                                      max={2099}
                                      value={newSugYear}
                                      onChange={(e) => setNewSugYear(e.target.value)}
                                      placeholder="2025"
                                      className="w-full bg-[var(--bg-surface)]/70 border border-[var(--border-subtle)] rounded-md px-3 py-1.5 text-xs font-num text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none focus:border-[var(--accent)]"
                                    />
                                  </div>
                                  <button
                                    type="submit"
                                    className="px-3.5 py-1.5 rounded-md text-xs font-semibold btn-primary shrink-0 cursor-pointer"
                                  >
                                    Save
                                  </button>
                                </div>
                              </form>
                            )}

                            <div className="max-h-[520px] overflow-y-auto">
                              <table className="w-full text-left border-collapse">
                                <thead className="sticky top-0 bg-[var(--bg-base)] border-b border-[var(--border-subtle)] z-10">
                                  <tr className="text-[11px] text-[var(--text-muted)] font-medium">
                                    <th className="py-2 px-2">Title</th>
                                    <th className="py-2 px-2">Developer</th>
                                    <th className="py-2 px-2 text-right w-20">Year</th>
                                    <th className="py-2 px-2 text-right w-24" />
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-[var(--border-subtle)] text-xs">
                                  {visibleGames.length === 0 ? (
                                    <tr>
                                      <td
                                        colSpan={4}
                                        className="py-10 text-center text-xs text-[var(--text-muted)]"
                                      >
                                        No matching games.
                                      </td>
                                    </tr>
                                  ) : (
                                    visibleGames.map((entry) => {
                                      const entryKey = `${entry.title.trim().toLowerCase()}|${entry.releaseYear}`;
                                      const isCustom = customSuggestionKeys.has(entryKey);
                                      const inLibrary = existingTitleKeys.has(normText(entry.title));
                                      return (
                                        <tr
                                          key={entryKey}
                                          className="hover:bg-[var(--bg-surface)]/50 transition-colors"
                                        >
                                          <td className="py-2.5 px-2 text-[var(--text-primary)] font-medium">
                                            {entry.title}
                                            {entry.aliases && entry.aliases.length > 0 && (
                                              <span className="ml-2 text-[11px] font-normal text-[var(--text-muted)]">
                                                {entry.aliases.slice(0, 2).join(', ')}
                                              </span>
                                            )}
                                          </td>
                                          <td className="py-2.5 px-2 text-[var(--text-secondary)]">
                                            {entry.developer}
                                          </td>
                                          <td className="py-2.5 px-2 text-right font-num text-[var(--text-secondary)]">
                                            {entry.releaseYear}
                                          </td>
                                          <td className="py-2.5 px-2 text-right">
                                            <div className="inline-flex items-center gap-3">
                                              {isCustom && (
                                                <button
                                                  type="button"
                                                  onClick={() => handleDeleteCustomSuggestion(entry)}
                                                  className="text-[11px] text-[var(--text-muted)] hover:text-[#D96B6B] cursor-pointer"
                                                >
                                                  Remove
                                                </button>
                                              )}
                                              {inLibrary ? (
                                                <span className="text-[11px] text-[#7AC491]">
                                                  Added
                                                </span>
                                              ) : (
                                                <button
                                                  type="button"
                                                  onClick={() => openAddFromSuggestion(entry)}
                                                  className="text-[11px] font-medium text-[var(--accent)] hover:underline cursor-pointer whitespace-nowrap"
                                                >
                                                  + Add
                                                </button>
                                              )}
                                            </div>
                                          </td>
                                        </tr>
                                      );
                                    })
                                  )}
                                </tbody>
                              </table>
                            </div>

                            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--border-subtle)] text-xs text-[var(--text-muted)]">
                              <span className="font-num">
                                {visibleGames.length} / {filteredGames.length}
                              </span>
                              <div className="flex items-center gap-2">
                                {hasMoreGames && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setSuggestionsVisibleCount((prev) => prev + 50)
                                    }
                                    className="px-3 py-1.5 rounded-md bg-[var(--bg-surface)]/70 hover:bg-[var(--bg-hover)] text-[var(--text-primary)] border border-[var(--border-subtle)] cursor-pointer transition-colors"
                                  >
                                    Show 50 More
                                  </button>
                                )}
                                {visibleGames.length > 40 && (
                                  <button
                                    type="button"
                                    onClick={() => setSuggestionsVisibleCount(40)}
                                    className="px-3 py-1.5 rounded-md bg-[var(--bg-surface)]/70 hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] border border-[var(--border-subtle)] cursor-pointer transition-colors"
                                  >
                                    Show Less
                                  </button>
                                )}
                              </div>
                            </div>
                          </>
                        ) : isDlcsTab ? (
                          <>
                            {newDlcSugOpen && (
                              <form
                                onSubmit={handleAddCustomDlcSuggestion}
                                className="py-3 border-b border-[var(--border-subtle)] grid grid-cols-1 sm:grid-cols-6 gap-3 items-end"
                              >
                                <div className="sm:col-span-2">
                                  <label className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">
                                    DLC Title *
                                  </label>
                                  <input
                                    type="text"
                                    required
                                    value={newDlcSugTitle}
                                    onChange={(e) => setNewDlcSugTitle(e.target.value)}
                                    placeholder="e.g. Shadow of the Erdtree"
                                    className="w-full bg-[var(--bg-surface)]/70 border border-[var(--border-subtle)] rounded-md px-3 py-1.5 text-xs text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none focus:border-[var(--accent)]"
                                  />
                                </div>
                                <div className="sm:col-span-2">
                                  <label className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">
                                    Base Game *
                                  </label>
                                  <input
                                    type="text"
                                    required
                                    value={newDlcSugParent}
                                    onChange={(e) => setNewDlcSugParent(e.target.value)}
                                    placeholder="e.g. Elden Ring"
                                    className="w-full bg-[var(--bg-surface)]/70 border border-[var(--border-subtle)] rounded-md px-3 py-1.5 text-xs text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none focus:border-[var(--accent)]"
                                  />
                                </div>
                                <div>
                                  <label className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">
                                    Type
                                  </label>
                                  <select
                                    value={newDlcSugType}
                                    onChange={(e) => setNewDlcSugType(e.target.value as DlcType)}
                                    className="w-full bg-[var(--bg-surface)]/70 border border-[var(--border-subtle)] rounded-md px-3 py-1.5 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                                  >
                                    {DLC_TYPES.map((t) => (
                                      <option key={t} value={t}>
                                        {t}
                                      </option>
                                    ))}
                                  </select>
                                </div>
                                <div className="flex items-end gap-2">
                                  <div className="flex-1 min-w-0">
                                    <label className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">
                                      Year *
                                    </label>
                                    <input
                                      type="number"
                                      required
                                      min={1950}
                                      max={2099}
                                      value={newDlcSugYear}
                                      onChange={(e) => setNewDlcSugYear(e.target.value)}
                                      placeholder="2024"
                                      className="w-full bg-[var(--bg-surface)]/70 border border-[var(--border-subtle)] rounded-md px-3 py-1.5 text-xs font-num text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none focus:border-[var(--accent)]"
                                    />
                                  </div>
                                  <button
                                    type="submit"
                                    className="px-3.5 py-1.5 rounded-md text-xs font-semibold btn-primary shrink-0 cursor-pointer"
                                  >
                                    Save
                                  </button>
                                </div>
                              </form>
                            )}

                            <div className="max-h-[520px] overflow-y-auto">
                              <table className="w-full text-left border-collapse">
                                <thead className="sticky top-0 bg-[var(--bg-base)] border-b border-[var(--border-subtle)] z-10">
                                  <tr className="text-[11px] text-[var(--text-muted)] font-medium">
                                    <th className="py-2 px-2">DLC Title</th>
                                    <th className="py-2 px-2">Base Game</th>
                                    <th className="py-2 px-2 w-24">Type</th>
                                    <th className="py-2 px-2 text-right w-16">Year</th>
                                    <th className="py-2 px-2 text-right w-28" />
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-[var(--border-subtle)] text-xs">
                                  {visibleDlcs.length === 0 ? (
                                    <tr>
                                      <td
                                        colSpan={5}
                                        className="py-10 text-center text-xs text-[var(--text-muted)]"
                                      >
                                        No matching DLCs.
                                      </td>
                                    </tr>
                                  ) : (
                                    visibleDlcs.map((entry) => {
                                      const entryKey = `${entry.parentGame.trim().toLowerCase()}|${entry.title.trim().toLowerCase()}|${entry.releaseYear}`;
                                      const isCustom = customDlcSuggestionKeys.has(entryKey);
                                      const { baseGame, dlcAdded } = getDlcStatus(entry);
                                      return (
                                        <tr
                                          key={entryKey}
                                          className="hover:bg-[var(--bg-surface)]/50 transition-colors"
                                        >
                                          <td className="py-2.5 px-2 text-[var(--text-primary)] font-medium">
                                            {entry.title}
                                            {entry.aliases && entry.aliases.length > 0 && (
                                              <span className="ml-2 text-[11px] font-normal text-[var(--text-muted)]">
                                                {entry.aliases.slice(0, 2).join(', ')}
                                              </span>
                                            )}
                                          </td>
                                          <td className="py-2.5 px-2">
                                            {baseGame ? (
                                              <button
                                                type="button"
                                                onClick={() => navigate('game', { gameId: baseGame.id })}
                                                className="text-[var(--accent)] hover:underline cursor-pointer text-left"
                                              >
                                                {entry.parentGame}
                                              </button>
                                            ) : (
                                              <span className="text-[var(--text-secondary)]">
                                                {entry.parentGame}
                                              </span>
                                            )}
                                          </td>
                                          <td className="py-2.5 px-2 text-[var(--text-secondary)]">
                                            {entry.type}
                                          </td>
                                          <td className="py-2.5 px-2 text-right font-num text-[var(--text-secondary)]">
                                            {entry.releaseYear}
                                          </td>
                                          <td className="py-2.5 px-2 text-right">
                                            <div className="inline-flex items-center gap-3">
                                              {isCustom && (
                                                <button
                                                  type="button"
                                                  onClick={() => handleDeleteCustomDlcSuggestion(entry)}
                                                  className="text-[11px] text-[var(--text-muted)] hover:text-[#D96B6B] cursor-pointer"
                                                >
                                                  Remove
                                                </button>
                                              )}
                                              {dlcAdded ? (
                                                <span className="text-[11px] text-[#7AC491]">
                                                  Added
                                                </span>
                                              ) : baseGame ? (
                                                <button
                                                  type="button"
                                                  onClick={() => void handleAddDlcFromSuggestion(entry)}
                                                  className="text-[11px] font-medium text-[var(--accent)] hover:underline cursor-pointer whitespace-nowrap"
                                                >
                                                  + Add DLC
                                                </button>
                                              ) : (
                                                <button
                                                  type="button"
                                                  onClick={() => void handleAddDlcFromSuggestion(entry)}
                                                  className="text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:underline cursor-pointer whitespace-nowrap"
                                                >
                                                  + Base Game
                                                </button>
                                              )}
                                            </div>
                                          </td>
                                        </tr>
                                      );
                                    })
                                  )}
                                </tbody>
                              </table>
                            </div>

                            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--border-subtle)] text-xs text-[var(--text-muted)]">
                              <span className="font-num">
                                {visibleDlcs.length} / {filteredDlcs.length}
                              </span>
                              <div className="flex items-center gap-2">
                                {hasMoreDlcs && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setDlcSuggestionsVisibleCount((prev) => prev + 50)
                                    }
                                    className="px-3 py-1.5 rounded-md bg-[var(--bg-surface)]/70 hover:bg-[var(--bg-hover)] text-[var(--text-primary)] border border-[var(--border-subtle)] cursor-pointer transition-colors"
                                  >
                                    Show 50 More
                                  </button>
                                )}
                                {visibleDlcs.length > 40 && (
                                  <button
                                    type="button"
                                    onClick={() => setDlcSuggestionsVisibleCount(40)}
                                    className="px-3 py-1.5 rounded-md bg-[var(--bg-surface)]/70 hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] border border-[var(--border-subtle)] cursor-pointer transition-colors"
                                  >
                                    Show Less
                                  </button>
                                )}
                              </div>
                            </div>
                          </>
                        ) : (
                          <>
                            <div className="max-h-[520px] overflow-y-auto">
                              <table className="w-full text-left border-collapse">
                                <thead className="sticky top-0 bg-[var(--bg-base)] border-b border-[var(--border-subtle)] z-10">
                                  <tr className="text-[11px] text-[var(--text-muted)] font-medium">
                                    <th className="py-2 px-2">Franchise</th>
                                    <th className="py-2 px-2 text-right w-24">Games</th>
                                    <th className="py-2 px-2 text-right w-28">Years</th>
                                    <th className="py-2 px-2 text-right w-28" />
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-[var(--border-subtle)] text-xs">
                                  {visibleFranchises.length === 0 ? (
                                    <tr>
                                      <td
                                        colSpan={4}
                                        className="py-10 text-center text-xs text-[var(--text-muted)]"
                                      >
                                        No matching franchises.
                                      </td>
                                    </tr>
                                  ) : (
                                    visibleFranchises.map((franchise) => {
                                      const fKey = normText(franchise.name);
                                      const isExpanded = expandedFranchiseKey === fKey;
                                      const { existingIp, ownedCount, allAdded } =
                                        getFranchiseStatus(franchise);
                                      const yearLabel =
                                        franchise.yearFrom > 0
                                          ? franchise.yearFrom === franchise.yearTo
                                            ? String(franchise.yearFrom)
                                            : `${franchise.yearFrom}–${franchise.yearTo}`
                                          : '—';
                                      return (
                                        <Fragment key={fKey}>
                                          <tr className="hover:bg-[var(--bg-surface)]/50 transition-colors">
                                            <td className="py-2.5 px-2">
                                              <button
                                                type="button"
                                                onClick={() =>
                                                  setExpandedFranchiseKey((prev) =>
                                                    prev === fKey ? null : fKey
                                                  )
                                                }
                                                className="inline-flex items-center gap-2 text-left text-[var(--text-primary)] font-medium hover:text-[var(--accent)] transition-colors cursor-pointer"
                                              >
                                                {isExpanded ? (
                                                  <ChevronDown className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
                                                ) : (
                                                  <ChevronRight className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
                                                )}
                                                <span>{franchise.name}</span>
                                              </button>
                                            </td>
                                            <td className="py-2.5 px-2 text-right font-num text-[var(--text-secondary)]">
                                              {ownedCount > 0 && ownedCount < franchise.games.length
                                                ? `${ownedCount} / ${franchise.games.length}`
                                                : franchise.games.length}
                                            </td>
                                            <td className="py-2.5 px-2 text-right font-num text-[var(--text-secondary)]">
                                              {yearLabel}
                                            </td>
                                            <td className="py-2.5 px-2 text-right">
                                              {allAdded ? (
                                                existingIp ? (
                                                  <button
                                                    type="button"
                                                    onClick={() =>
                                                      navigate('ip', { ipId: existingIp.id })
                                                    }
                                                    className="text-[11px] text-[#7AC491] hover:underline cursor-pointer whitespace-nowrap"
                                                  >
                                                    Added
                                                  </button>
                                                ) : (
                                                  <span className="text-[11px] text-[#7AC491]">
                                                    Added
                                                  </span>
                                                )
                                              ) : (
                                                <button
                                                  type="button"
                                                  onClick={() =>
                                                    void handleAddFranchiseFromSuggestion(franchise)
                                                  }
                                                  className="text-[11px] font-medium text-[var(--accent)] hover:underline cursor-pointer whitespace-nowrap"
                                                >
                                                  {ownedCount > 0 ? '+ Add Missing' : '+ Add'}
                                                </button>
                                              )}
                                            </td>
                                          </tr>
                                          {isExpanded && (
                                            <tr className="bg-[var(--bg-surface)]/30">
                                              <td colSpan={4} className="py-2 pl-8 pr-3">
                                                <div className="divide-y divide-[var(--border-subtle)]/70">
                                                  {franchise.games.map((g) => {
                                                    const existingGame =
                                                      gamesByNormalizedTitle.get(
                                                        normText(g.title)
                                                      );
                                                    return (
                                                      <div
                                                        key={`${g.title}|${g.releaseYear}`}
                                                        className="py-1.5 flex items-center justify-between gap-3 text-[11px]"
                                                      >
                                                        <span className="text-[var(--text-primary)] truncate">
                                                          {g.title}
                                                        </span>
                                                        <div className="flex items-center gap-3 shrink-0">
                                                          <span className="font-num text-[var(--text-muted)]">
                                                            {g.releaseYear}
                                                          </span>
                                                          {existingGame ? (
                                                            <span className="text-[#7AC491] w-12 text-right">
                                                              Added
                                                            </span>
                                                          ) : (
                                                            <span className="text-[var(--text-muted)] w-12 text-right">
                                                              Missing
                                                            </span>
                                                          )}
                                                        </div>
                                                      </div>
                                                    );
                                                  })}
                                                </div>
                                              </td>
                                            </tr>
                                          )}
                                        </Fragment>
                                      );
                                    })
                                  )}
                                </tbody>
                              </table>
                            </div>

                            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--border-subtle)] text-xs text-[var(--text-muted)]">
                              <span className="font-num">
                                {visibleFranchises.length} / {filteredFranchises.length}
                              </span>
                              <div className="flex items-center gap-2">
                                {hasMoreFranchises && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setFranchiseSuggestionsVisibleCount((prev) => prev + 50)
                                    }
                                    className="px-3 py-1.5 rounded-md bg-[var(--bg-surface)]/70 hover:bg-[var(--bg-hover)] text-[var(--text-primary)] border border-[var(--border-subtle)] cursor-pointer transition-colors"
                                  >
                                    Show 50 More
                                  </button>
                                )}
                                {visibleFranchises.length > 40 && (
                                  <button
                                    type="button"
                                    onClick={() => setFranchiseSuggestionsVisibleCount(40)}
                                    className="px-3 py-1.5 rounded-md bg-[var(--bg-surface)]/70 hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] border border-[var(--border-subtle)] cursor-pointer transition-colors"
                                  >
                                    Show Less
                                  </button>
                                )}
                              </div>
                            </div>
                          </>
                        )}
                      </div>
                    );
                  })()}
                    </div>
                  </div>
                </div>
                );
              })()}

              {/* SETTINGS — categorized preferences */}
              {route === 'settings' && (() => {
                const q = settingsSearch.trim().toLowerCase();
                const isSearching = q.length > 0;
                const matchText = (text: string) =>
                  !isSearching || text.toLowerCase().includes(q);
                const showCat = (
                  cat: 'display' | 'data' | 'cloud' | 'maintenance' | 'plugins' | 'apis' | 'shortcuts'
                ) => isSearching || settingsCategory === 'all' || settingsCategory === cat;

                const showDisplayMode =
                  showCat('display') &&
                  matchText('display color mode dark light theme appearance palette obsidian ocean forest sunset rose');
                const showDisplayGrid =
                  showCat('display') &&
                  matchText('display poster grid size density compact medium large library');
                const showDisplayCards =
                  showCat('display') &&
                  matchText('display card corner radius sharp rounded soft poster metadata score year overlay reduced motion animation');
                const showDisplayStorage =
                  showCat('display') &&
                  matchText('display storage local indexeddb portable archive usage backup');

                const showDataExport =
                  showCat('data') &&
                  matchText('data backup export json csv spreadsheet portable v5');
                const showDataImport =
                  showCat('data') &&
                  matchText('data backup import restore json csv bulk list merge replace');
                const showDataSample =
                  showCat('data') &&
                  matchText('data backup sample demo reset replace load');
                const showDataClear =
                  showCat('data') &&
                  matchText('data backup clear archive delete remove wipe');

                const showCloudSync =
                  showCat('cloud') &&
                  matchText('cloud sync google drive onedrive dropbox custom folder backup restore account');

                const showMaintAudit =
                  showCat('maintenance') &&
                  matchText('maintenance audit missing cover year dev price unverified');
                const showMaintDupes =
                  showCat('maintenance') &&
                  matchText('maintenance duplicates copies titles');

                const visiblePlugins = showCat('plugins')
                  ? PLUGIN_DEFINITIONS.filter((p) =>
                      matchText(`plugins ${p.name} ${p.detail} ${p.description}`)
                    )
                  : [];
                const showMetaAuto =
                  showCat('plugins') &&
                  matchText('plugins metadata automation auto sync disabled');

                const visibleApiGroups = showCat('apis')
                  ? API_GROUPS.map((group) => ({
                      ...group,
                      items: group.items.filter((item) => {
                        if (apiAuthFilter !== 'all' && item.authType !== apiAuthFilter) return false;
                        return matchText(
                          `api apis ${group.label} ${item.name} ${item.bestFor} ${item.endpointPreview} ${item.envHint || ''}`
                        );
                      }),
                    })).filter((g) => g.items.length > 0)
                  : [];
                const showApisSection = showCat('apis') && (visibleApiGroups.length > 0 || !isSearching);

                const showShortcuts =
                  showCat('shortcuts') &&
                  matchText(
                    `keyboard shortcuts hotkeys keys windows ${KEYBOARD_SHORTCUTS.map((s) => `${s.key} ${s.desc}`).join(' ')}`
                  );

                const anyVisible =
                  showDisplayMode ||
                  showDisplayGrid ||
                  showDisplayCards ||
                  showDisplayStorage ||
                  showDataExport ||
                  showDataImport ||
                  showDataSample ||
                  showDataClear ||
                  showCloudSync ||
                  showMaintAudit ||
                  showMaintDupes ||
                  visiblePlugins.length > 0 ||
                  showMetaAuto ||
                  visibleApiGroups.length > 0 ||
                  showShortcuts;

                const categories = [
                  { id: 'display', label: 'Display', icon: Palette },
                  { id: 'data', label: 'Data', icon: Database },
                  { id: 'cloud', label: 'Cloud Sync', icon: Cloud },
                  { id: 'maintenance', label: 'Maintenance', icon: ShieldCheck },
                  { id: 'plugins', label: 'Plugins', icon: Puzzle },
                  { id: 'apis', label: 'APIs', icon: Globe },
                  { id: 'shortcuts', label: 'Shortcuts', icon: Keyboard },
                ] as const;

                const totalApiCount = API_GROUPS.reduce((sum, g) => sum + g.items.length, 0);
                const noKeyApiCount = API_GROUPS.reduce(
                  (sum, g) => sum + g.items.filter((i) => i.authType === 'no-key').length,
                  0
                );
                const keyedApiCount = totalApiCount - noKeyApiCount;

                return (
                  <div className="animate-fade-up pb-10 max-w-[960px] mx-auto space-y-4">
                    <input
                      ref={importInputRef}
                      type="file"
                      accept=".json,application/json"
                      onChange={(e) => void handleImportFile(e)}
                      className="hidden"
                    />
                    {/* Two-column Borderless Layout */}
                    <div className="flex flex-col sm:flex-row gap-6 items-start pt-1">
                      <aside className="w-full sm:w-[172px] shrink-0 space-y-2.5">
                        <div className="relative">
                          <Search className="w-3 h-3 text-[var(--text-muted)] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                          <input
                            type="text"
                            value={settingsSearch}
                            onChange={(e) => setSettingsSearch(e.target.value)}
                            placeholder="Search..."
                            aria-label="Search settings"
                            className="w-full bg-[var(--bg-surface)]/70 border border-[var(--border-subtle)] rounded-md pl-7 pr-6 py-1 text-[11px] text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none focus:border-[var(--accent)]"
                          />
                          {settingsSearch && (
                            <button
                              type="button"
                              onClick={() => setSettingsSearch('')}
                              aria-label="Clear settings search"
                              className="absolute right-1.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          )}
                        </div>

                        <nav
                          aria-label="Settings categories"
                          className="w-full flex sm:flex-col gap-0.5 overflow-x-auto sm:overflow-visible border-b sm:border-b-0 border-[var(--border-subtle)] pb-2 sm:pb-0"
                        >
                          {categories.map((cat) => {
                            const Icon = cat.icon;
                            const active = !isSearching && settingsCategory === cat.id;
                            return (
                              <button
                                key={cat.id}
                                type="button"
                                onClick={() => {
                                  setSettingsSearch('');
                                  setSettingsCategory(cat.id);
                                }}
                                className={`relative flex items-center gap-2 text-left px-2.5 py-2 text-xs rounded-md whitespace-nowrap transition-colors cursor-pointer ${
                                  active
                                    ? 'text-[var(--text-primary)] bg-[var(--bg-surface)]/80 font-medium'
                                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)]/45'
                                }`}
                              >
                                {active && (
                                  <span className="hidden sm:block absolute left-0 top-1.5 bottom-1.5 w-[2.5px] rounded-full bg-[var(--accent)]" />
                                )}
                                <Icon
                                  className={`w-3.5 h-3.5 shrink-0 ${
                                    active ? 'text-[var(--accent)]' : 'text-[var(--text-muted)]'
                                  }`}
                                />
                                <span>{cat.label}</span>
                              </button>
                            );
                          })}
                        </nav>
                      </aside>

                      <div className="flex-1 min-w-0 w-full divide-y divide-[var(--border-subtle)]">
                        {!anyVisible && (
                          <div className="py-12 text-center text-xs text-[var(--text-muted)]">
                            No settings match &ldquo;{settingsSearch}&rdquo;.
                          </div>
                        )}

                        {/* DISPLAY */}
                        {(showDisplayMode || showDisplayGrid || showDisplayCards || showDisplayStorage) && (
                          <div className="divide-y divide-[var(--border-subtle)]">
                            {showDisplayMode && (
                              <div className="py-4 space-y-4">
                                <div className="flex flex-wrap items-center justify-between gap-3">
                                  <div className="min-w-0 flex-1 space-y-0.5">
                                    <div className="text-[13px] font-medium text-[var(--text-primary)]">
                                      Color Mode
                                    </div>
                                    <p className="text-[11px] text-[var(--text-secondary)] leading-4">
                                      Switch the entire app between Dark and Light appearance.
                                    </p>
                                  </div>
                                  <div className="inline-flex items-center bg-[var(--bg-elevated)] border border-[var(--border-subtle)] rounded-md p-0.5 shrink-0">
                                    {(
                                      [
                                        { id: 'dark', label: 'Dark', icon: Moon },
                                        { id: 'light', label: 'Light', icon: Sun },
                                      ] as Array<{ id: ColorMode; label: string; icon: typeof Moon }>
                                    ).map((m) => {
                                      const Icon = m.icon;
                                      const active = displayPrefs.colorMode === m.id;
                                      return (
                                        <button
                                          key={m.id}
                                          type="button"
                                          onClick={() =>
                                            setDisplayPrefs((p) => ({ ...p, colorMode: m.id }))
                                          }
                                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded text-[11px] font-medium transition-colors cursor-pointer ${
                                            active
                                              ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                                              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                                          }`}
                                        >
                                          <Icon className="w-3.5 h-3.5" />
                                          {m.label}
                                        </button>
                                      );
                                    })}
                                  </div>
                                </div>

                                <div className="space-y-2">
                                  <div className="flex items-baseline justify-between gap-2">
                                    <div>
                                      <div className="text-[13px] font-medium text-[var(--text-primary)]">
                                        Theme
                                      </div>
                                      <p className="text-[11px] text-[var(--text-secondary)] leading-4">
                                        Each theme includes tailored Dark and Light color palettes.
                                      </p>
                                    </div>
                                    <span className="text-[10px] text-[var(--text-muted)] capitalize">
                                      {displayPrefs.colorMode} base
                                    </span>
                                  </div>
                                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                                    {(Object.keys(THEME_PRESETS) as ThemeId[]).map((id) => {
                                      const theme = THEME_PRESETS[id];
                                      const preview = theme[displayPrefs.colorMode];
                                      const active = displayPrefs.theme === id;
                                      return (
                                        <button
                                          key={id}
                                          type="button"
                                          onClick={() =>
                                            setDisplayPrefs((p) => ({ ...p, theme: id }))
                                          }
                                          className={`group rounded-lg border p-2 text-left transition-all cursor-pointer ${
                                            active
                                              ? 'border-[var(--accent)] ring-1 ring-[var(--accent)]/40'
                                              : 'border-[var(--border-subtle)] hover:border-[var(--border-strong)]'
                                          }`}
                                          style={{ backgroundColor: preview.base }}
                                        >
                                          <div
                                            className="h-9 rounded-md overflow-hidden flex border mb-2"
                                            style={{ borderColor: preview.borderSubtle }}
                                          >
                                            <div
                                              className="w-1/4 h-full"
                                              style={{ backgroundColor: preview.sidebar }}
                                            />
                                            <div className="flex-1 p-1.5 flex flex-col justify-between">
                                              <div
                                                className="h-1.5 w-3/4 rounded-full"
                                                style={{ backgroundColor: preview.textPrimary, opacity: 0.7 }}
                                              />
                                              <div className="flex items-center gap-1">
                                                <div
                                                  className="h-2.5 flex-1 rounded-sm"
                                                  style={{ backgroundColor: preview.surface }}
                                                />
                                                <div
                                                  className="h-2.5 w-4 rounded-sm"
                                                  style={{ backgroundColor: preview.accent }}
                                                />
                                              </div>
                                            </div>
                                          </div>
                                          <div className="flex items-center justify-between gap-1">
                                            <span
                                              className="text-[11px] font-medium truncate"
                                              style={{ color: preview.textPrimary }}
                                            >
                                              {theme.label}
                                            </span>
                                            {active && (
                                              <Check
                                                className="w-3 h-3 shrink-0"
                                                style={{ color: preview.accent }}
                                              />
                                            )}
                                          </div>
                                        </button>
                                      );
                                    })}
                                  </div>
                                </div>
                              </div>
                            )}

                            {showDisplayGrid && (
                              <div className="py-3.5 flex flex-wrap items-center justify-between gap-3">
                                <div className="min-w-0 flex-1 space-y-0.5">
                                  <div className="text-[13px] font-medium text-[var(--text-primary)]">
                                    Poster Grid Size
                                  </div>
                                  <p className="text-[11px] text-[var(--text-secondary)] leading-4">
                                    Card density in Library, Favorites, and Backlog.
                                  </p>
                                </div>
                                <div className="inline-flex items-center bg-[var(--bg-elevated)] border border-[var(--border-subtle)] rounded-md p-0.5 shrink-0">
                                  {LIBRARY_SIZE_ORDER.map((sz) => (
                                    <button
                                      key={sz}
                                      type="button"
                                      onClick={() => setLibrarySize(sz)}
                                      className={`px-2.5 py-1 rounded text-[11px] font-medium transition-colors cursor-pointer ${
                                        librarySize === sz
                                          ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                                          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                                      }`}
                                    >
                                      {LIBRARY_SIZE_LABELS[sz]}
                                    </button>
                                  ))}
                                </div>
                              </div>
                            )}

                            {showDisplayCards && (
                              <div className="py-3.5 space-y-3.5">
                                <div className="flex flex-wrap items-center justify-between gap-3">
                                  <div className="min-w-0 flex-1 space-y-0.5">
                                    <div className="text-[13px] font-medium text-[var(--text-primary)]">
                                      Poster Corner Style
                                    </div>
                                    <p className="text-[11px] text-[var(--text-secondary)] leading-4">
                                      Shape of cover art cards throughout shelves and grids.
                                    </p>
                                  </div>
                                  <div className="inline-flex items-center bg-[var(--bg-elevated)] border border-[var(--border-subtle)] rounded-md p-0.5 shrink-0">
                                    {(Object.keys(CORNER_PRESETS) as CornerStyle[]).map((id) => (
                                      <button
                                        key={id}
                                        type="button"
                                        onClick={() =>
                                          setDisplayPrefs((p) => ({ ...p, cornerStyle: id }))
                                        }
                                        className={`px-2.5 py-1 rounded text-[11px] font-medium transition-colors cursor-pointer ${
                                          displayPrefs.cornerStyle === id
                                            ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                                            : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                                        }`}
                                      >
                                        {CORNER_PRESETS[id].label}
                                      </button>
                                    ))}
                                  </div>
                                </div>

                                {(
                                  [
                                    {
                                      key: 'showCardMeta',
                                      title: 'Show Card Status Line',
                                      desc: 'Display status label under each game poster title.',
                                    },
                                    {
                                      key: 'showCardScore',
                                      title: 'Show Card Score / Year',
                                      desc: 'Display personal rating or release year on the poster footer.',
                                    },
                                    {
                                      key: 'reducedMotion',
                                      title: 'Reduced Motion',
                                      desc: 'Minimize hover zoom, lift, and transition animations.',
                                    },
                                  ] as const
                                ).map((opt) => {
                                  const checked = displayPrefs[opt.key];
                                  return (
                                    <div
                                      key={opt.key}
                                      className="flex items-center justify-between gap-4"
                                    >
                                      <div className="min-w-0 flex-1 space-y-0.5">
                                        <div className="text-[13px] font-medium text-[var(--text-primary)]">
                                          {opt.title}
                                        </div>
                                        <p className="text-[11px] text-[var(--text-secondary)] leading-4">
                                          {opt.desc}
                                        </p>
                                      </div>
                                      <button
                                        type="button"
                                        role="switch"
                                        aria-checked={checked}
                                        aria-label={opt.title}
                                        onClick={() =>
                                          setDisplayPrefs((p) => ({ ...p, [opt.key]: !p[opt.key] }))
                                        }
                                        className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors cursor-pointer ${
                                          checked
                                            ? 'border-transparent bg-[var(--accent)]'
                                            : 'bg-[var(--bg-elevated)] border-[var(--border-strong)]'
                                        }`}
                                      >
                                        <span
                                          className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow-sm transition-transform ${
                                            checked ? 'translate-x-[18px]' : 'translate-x-[2px]'
                                          }`}
                                        />
                                      </button>
                                    </div>
                                  );
                                })}

                                <div className="flex justify-end pt-1">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setDisplayPrefs(DEFAULT_DISPLAY_PREFS);
                                      showToast('Display appearance reset to default.');
                                    }}
                                    className="text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                                  >
                                    Reset Appearance
                                  </button>
                                </div>
                              </div>
                            )}

                            {showDisplayStorage && (
                              <div className="py-3.5 flex flex-wrap items-center justify-between gap-3">
                                <div className="min-w-0 flex-1 space-y-0.5">
                                  <div className="text-[13px] font-medium text-[var(--text-primary)] flex items-center gap-1.5">
                                    <HardDrive className="w-3.5 h-3.5 text-[var(--text-muted)]" />
                                    <span>Local Archive Storage</span>
                                  </div>
                                  <p className="text-[11px] text-[var(--text-secondary)] leading-4">
                                    Stored offline in IndexedDB — no accounts or cloud lock-in.
                                  </p>
                                </div>
                                <div className="text-[11px] font-num text-[var(--text-primary)] text-right shrink-0 space-y-0.5">
                                  <div>{storageMb != null ? `${storageMb} MB used` : 'Local'}</div>
                                  <div className="text-[10px] text-[var(--text-muted)]">
                                    {lastExportedAt
                                      ? `Backup ${timeAgo(lastExportedAt)}`
                                      : 'No backup yet'}
                                  </div>
                                </div>
                              </div>
                            )}
                          </div>
                        )}

                        {/* DATA (renamed from Backup; includes Sample Data & Clear Archive) */}
                        {(showDataExport || showDataImport || showDataSample || showDataClear) && (
                          <div className="divide-y divide-[var(--border-subtle)]">
                            {showDataExport && (
                              <div className="py-3.5 flex flex-wrap items-center justify-between gap-3">
                                <div className="min-w-0 flex-1 space-y-0.5">
                                  <div className="text-[13px] font-medium text-[var(--text-primary)]">
                                    Export Archive
                                  </div>
                                  <p className="text-[11px] text-[var(--text-secondary)] leading-4">
                                    Save portable JSON (v5, includes plugin settings) or CSV spreadsheet.
                                  </p>
                                </div>
                                <div className="flex items-center gap-1.5 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => void handleExportJson()}
                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-[11px] font-semibold btn-primary cursor-pointer"
                                  >
                                    <Download className="w-3.5 h-3.5" />
                                    JSON
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => void handleExportCsv()}
                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-[11px] font-medium bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-[var(--text-primary)] border border-[var(--border-subtle)] cursor-pointer"
                                  >
                                    <FileSpreadsheet className="w-3.5 h-3.5 text-[var(--text-secondary)]" />
                                    CSV
                                  </button>
                                </div>
                              </div>
                            )}

                            {showDataImport && (
                              <div className="py-3.5 flex flex-wrap items-center justify-between gap-3">
                                <div className="min-w-0 flex-1 space-y-0.5">
                                  <div className="text-[13px] font-medium text-[var(--text-primary)]">
                                    Import &amp; Restore
                                  </div>
                                  <p className="text-[11px] text-[var(--text-secondary)] leading-4">
                                    Restore JSON backups (v2–v5) with merge/replace, or bulk-import titles.
                                  </p>
                                </div>
                                <div className="flex items-center gap-1.5 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => importInputRef.current?.click()}
                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-[11px] font-medium bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-[var(--text-primary)] border border-[var(--border-subtle)] cursor-pointer"
                                  >
                                    <Upload className="w-3.5 h-3.5 text-[var(--text-secondary)]" />
                                    Import JSON
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setBulkImportOpen(true)}
                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-[11px] font-medium bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-[var(--text-primary)] border border-[var(--border-subtle)] cursor-pointer"
                                  >
                                    <ListPlus className="w-3.5 h-3.5 text-[var(--text-secondary)]" />
                                    Bulk CSV
                                  </button>
                                </div>
                              </div>
                            )}

                            {showDataSample && (
                              <div className="py-3.5 flex flex-wrap items-center justify-between gap-3">
                                <div className="min-w-0 flex-1 space-y-0.5">
                                  <div className="text-[13px] font-medium text-[var(--text-primary)]">
                                    Sample Data
                                  </div>
                                  <p className="text-[11px] text-[var(--text-secondary)] leading-4">
                                    Replace current archive with 10 sample games, 2 franchises, and 2 lists.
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
                                  className="px-3 py-1.5 rounded-md text-[11px] font-medium bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-[var(--text-primary)] border border-[var(--border-subtle)] shrink-0 cursor-pointer"
                                >
                                  Load Sample
                                </button>
                              </div>
                            )}

                            {showDataClear && (
                              <div className="py-3.5 flex flex-wrap items-center justify-between gap-3">
                                <div className="min-w-0 flex-1 space-y-0.5">
                                  <div className="text-[13px] font-medium text-[#E06C75]">
                                    Clear Archive
                                  </div>
                                  <p className="text-[11px] text-[var(--text-secondary)] leading-4">
                                    Permanently delete all local games, sessions, franchises, and lists.
                                  </p>
                                </div>
                                <button
                                  type="button"
                                  onClick={requestClearAll}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-[11px] font-medium bg-[#D96B6B]/15 hover:bg-[#D96B6B]/25 text-[#E06C75] shrink-0 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                  Clear Archive
                                </button>
                              </div>
                            )}
                          </div>
                        )}

                        {/* CLOUD SYNC — unified Settings row layout */}
                        {showCloudSync && (
                          <div className="divide-y divide-[var(--border-subtle)]">
                            {/* Header row */}
                            <div className="py-3.5 flex flex-wrap items-center justify-between gap-3">
                              <div className="min-w-0 flex-1 space-y-0.5">
                                <div className="text-[13px] font-medium text-[var(--text-primary)]">
                                  Cloud Sync
                                </div>
                                <p className="text-[11px] text-[var(--text-secondary)] leading-4">
                                  Save backups inside your own Drive, OneDrive, Dropbox, or custom folder — no shared account or forced login.
                                </p>
                              </div>
                              <span
                                className={`inline-flex items-center gap-1.5 text-[11px] font-num shrink-0 ${
                                  cloudSyncPrefs.lastSyncedAt
                                    ? 'text-[#34C77B]'
                                    : 'text-[var(--text-muted)]'
                                }`}
                              >
                                <span
                                  className={`w-1.5 h-1.5 rounded-full ${
                                    cloudSyncPrefs.lastSyncedAt ? 'bg-[#34C77B]' : 'bg-[var(--text-muted)]'
                                  }`}
                                />
                                {cloudSyncPrefs.lastSyncedAt
                                  ? `Synced ${timeAgo(cloudSyncPrefs.lastSyncedAt)}`
                                  : 'Not synced yet'}
                              </span>
                            </div>

                            {/* Provider Selection Rows */}
                            {CLOUD_PROVIDER_CARDS.map((p) => {
                              const selected = cloudSyncPrefs.provider === p.id;
                              return (
                                <button
                                  key={p.id}
                                  type="button"
                                  onClick={() => handleUpdateCloudSyncPrefs({ provider: p.id })}
                                  className="w-full py-3 flex items-center justify-between gap-3 text-left transition-colors hover:opacity-95 cursor-pointer"
                                >
                                  <div className="flex items-center gap-3 min-w-0 flex-1">
                                    <span
                                      className="w-7 h-7 rounded-md flex items-center justify-center shrink-0"
                                      style={{ backgroundColor: `${p.dotColor}18` }}
                                    >
                                      {p.id === 'custom' ? (
                                        <FolderOpen className="w-3.5 h-3.5" style={{ color: p.dotColor }} />
                                      ) : (
                                        <Cloud className="w-3.5 h-3.5" style={{ color: p.dotColor }} />
                                      )}
                                    </span>
                                    <div className="min-w-0">
                                      <div className="text-[13px] font-medium text-[var(--text-primary)] truncate">
                                        {p.name}
                                      </div>
                                      <p className="text-[11px] text-[var(--text-secondary)] truncate">
                                        {p.tagline}
                                      </p>
                                    </div>
                                  </div>
                                  <span
                                    className={`inline-flex items-center justify-center w-4 h-4 rounded-full border shrink-0 transition-colors ${
                                      selected
                                        ? 'border-[var(--accent)] bg-[var(--accent)] text-white'
                                        : 'border-[var(--border-strong)] bg-transparent'
                                    }`}
                                  >
                                    {selected && <Check className="w-2.5 h-2.5" />}
                                  </span>
                                </button>
                              );
                            })}

                            {/* Backup File & Sync Actions */}
                            <div className="py-3.5 space-y-2.5">
                              <div className="flex flex-wrap items-center justify-between gap-3">
                                <div className="min-w-0 flex-1 space-y-0.5">
                                  <div className="text-[13px] font-medium text-[var(--text-primary)]">
                                    Sync File &amp; Actions
                                  </div>
                                  <p className="text-[11px] text-[var(--text-secondary)] leading-4">
                                    {supportsSyncFilePicker()
                                      ? 'Pick a file inside your local cloud folder to write directly.'
                                      : 'Downloads a JSON backup you can place in your cloud folder.'}
                                  </p>
                                </div>
                                {cloudSyncPrefs.provider !== 'none' && (
                                  <button
                                    type="button"
                                    onClick={() => handleUpdateCloudSyncPrefs({ provider: 'none' })}
                                    className="text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer shrink-0"
                                  >
                                    Use Local Only
                                  </button>
                                )}
                              </div>
                              <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                                <input
                                  type="text"
                                  value={cloudSyncPrefs.fileName}
                                  onChange={(e) =>
                                    handleUpdateCloudSyncPrefs({ fileName: e.target.value })
                                  }
                                  placeholder="game-archive-backup.json"
                                  className="flex-1 min-w-0 bg-[var(--bg-elevated)] border border-[var(--border-subtle)] rounded-md px-2.5 py-1.5 text-xs font-num text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none focus:border-[var(--accent)]"
                                />
                                <div className="flex items-center gap-1.5 shrink-0">
                                  <button
                                    type="button"
                                    disabled={syncingCloud}
                                    onClick={() => void handleSyncToCloudFolder()}
                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-[11px] font-semibold btn-primary cursor-pointer disabled:opacity-60"
                                  >
                                    <Cloud className="w-3.5 h-3.5" />
                                    {syncingCloud
                                      ? 'Saving...'
                                      : `Save to ${
                                          cloudSyncPrefs.provider === 'none'
                                            ? 'Folder'
                                            : CLOUD_PROVIDER_LABELS[cloudSyncPrefs.provider]
                                        }`}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => importInputRef.current?.click()}
                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-[11px] font-medium bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-[var(--text-primary)] border border-[var(--border-subtle)] cursor-pointer"
                                  >
                                    <Upload className="w-3.5 h-3.5 text-[var(--text-secondary)]" />
                                    Restore
                                  </button>
                                </div>
                              </div>
                            </div>

                            {/* Self-hosted note */}
                            <div className="py-3 text-[11px] text-[var(--text-muted)] leading-4">
                              Every user controls their own cloud account. For optional in-app sign-in on self-hosted or desktop builds, set{' '}
                              <span className="font-num text-[var(--text-secondary)]">GOOGLE_DRIVE_CLIENT_ID</span> or{' '}
                              <span className="font-num text-[var(--text-secondary)]">ONEDRIVE_CLIENT_ID</span> in your server{' '}
                              <span className="font-num text-[var(--text-secondary)]">.env</span>.
                            </div>
                          </div>
                        )}

                        {/* MAINTENANCE */}
                        {(showMaintAudit || showMaintDupes) && (
                          <div className="divide-y divide-[var(--border-subtle)]">
                            {showMaintAudit && (
                              <div className="py-3.5 space-y-2.5">
                                <div className="space-y-0.5">
                                  <div className="text-[13px] font-medium text-[var(--text-primary)]">
                                    Catalog Audit
                                  </div>
                                  <p className="text-[11px] text-[var(--text-secondary)] leading-4">
                                    Click any counter to open those titles in Library.
                                  </p>
                                </div>
                                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                                  {(
                                    [
                                      { label: 'No Cover', count: archiveAudit.missingCover, filter: 'missing-cover' },
                                      { label: 'No Year', count: archiveAudit.missingYear, filter: 'missing-year' },
                                      { label: 'No Dev', count: archiveAudit.missingDev, filter: 'missing-dev' },
                                      { label: 'No Price', count: archiveAudit.missingPrice, filter: 'missing-price' },
                                      { label: 'Unverified', count: archiveAudit.unverified, filter: 'unverified' },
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
                                      className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-md bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] border border-[var(--border-subtle)] text-[11px] cursor-pointer transition-colors"
                                    >
                                      <span className="text-[var(--text-secondary)] truncate">
                                        {item.label}
                                      </span>
                                      <span
                                        className={`font-num font-semibold ${
                                          item.count > 0
                                            ? 'text-[var(--text-primary)]'
                                            : 'text-[var(--text-muted)]'
                                        }`}
                                      >
                                        {formatNumber(item.count)}
                                      </span>
                                    </button>
                                  ))}
                                </div>
                              </div>
                            )}

                            {showMaintDupes && (
                              <div className="py-3.5 space-y-2.5">
                                <div className="flex items-center justify-between gap-2">
                                  <div className="text-[13px] font-medium text-[var(--text-primary)]">
                                    Duplicate Titles
                                  </div>
                                  <span
                                    className={`text-[11px] font-num ${
                                      archiveAudit.duplicates.length > 0
                                        ? 'text-[#D99B26]'
                                        : 'text-[var(--text-muted)]'
                                    }`}
                                  >
                                    {archiveAudit.duplicates.length === 0
                                      ? 'None'
                                      : `${archiveAudit.duplicates.length} found`}
                                  </span>
                                </div>
                                {archiveAudit.duplicates.length > 0 && (
                                  <div className="space-y-1.5">
                                    {archiveAudit.duplicates.map((group) => (
                                      <div
                                        key={group[0].id}
                                        className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-md bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-xs"
                                      >
                                        <span className="text-[var(--text-primary)]">
                                          {group[0].title}{' '}
                                          <span className="text-[var(--text-muted)] font-num">
                                            ({group.length})
                                          </span>
                                        </span>
                                        <div className="flex flex-wrap items-center gap-1">
                                          {group.map((g, idx) => (
                                            <button
                                              key={g.id}
                                              type="button"
                                              onClick={() => navigate('game', { gameId: g.id })}
                                              className="px-2 py-0.5 rounded bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] text-[10px] text-[var(--text-secondary)] border border-[var(--border-subtle)] cursor-pointer"
                                            >
                                              #{idx + 1}
                                              {g.platforms[0] ? ` · ${g.platforms[0]}` : ''}
                                            </button>
                                          ))}
                                        </div>
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        )}

                        {/* PLUGINS */}
                        {(visiblePlugins.length > 0 || showMetaAuto) && (
                          <div className="divide-y divide-[var(--border-subtle)]">
                            {visiblePlugins.map((plugin) => {
                              const enabled = plugins[plugin.id];
                              return (
                                <div
                                  key={plugin.id}
                                  className="py-3.5 flex items-center justify-between gap-4"
                                >
                                  <div className="min-w-0 flex-1 space-y-0.5">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <Puzzle className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
                                      <span className="text-[13px] font-medium text-[var(--text-primary)]">
                                        {plugin.name}
                                      </span>
                                      <span className="text-[10px] text-[var(--text-muted)]">
                                        {plugin.detail}
                                      </span>
                                    </div>
                                    <p className="text-[11px] text-[var(--text-secondary)] leading-4">
                                      {plugin.description}
                                    </p>
                                  </div>
                                  <button
                                    type="button"
                                    role="switch"
                                    aria-checked={enabled}
                                    aria-label={plugin.name}
                                    onClick={() => handleTogglePlugin(plugin.id)}
                                    className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors cursor-pointer ${
                                      enabled
                                        ? 'bg-[var(--accent)] border-transparent'
                                        : 'bg-[var(--bg-elevated)] border-[var(--border-strong)]'
                                    }`}
                                  >
                                    <span
                                      className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow-sm transition-transform ${
                                        enabled ? 'translate-x-[18px]' : 'translate-x-[2px]'
                                      }`}
                                    />
                                  </button>
                                </div>
                              );
                            })}

                            {showMetaAuto && (
                              <div className="py-3.5 flex items-center justify-between gap-4 opacity-70">
                                <div className="min-w-0 flex-1 space-y-0.5">
                                  <div className="text-[13px] font-medium text-[var(--text-primary)] flex items-center gap-1.5">
                                    <RefreshCw className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
                                    <span>Metadata Automation</span>
                                  </div>
                                  <p className="text-[11px] text-[var(--text-muted)] leading-4">
                                    Background sync stays disabled for 100% manual offline control.
                                  </p>
                                </div>
                                <span className="text-[10px] text-[var(--text-muted)] shrink-0">
                                  Disabled
                                </span>
                              </div>
                            )}
                          </div>
                        )}

                        {/* APIs — unified Settings list layout grouped by category */}
                        {showApisSection && (
                          <div className="divide-y divide-[var(--border-subtle)]">
                            {/* Header & Filter Row */}
                            <div className="py-3.5 flex flex-wrap items-center justify-between gap-3">
                              <div className="min-w-0 flex-1 space-y-0.5">
                                <div className="text-[13px] font-medium text-[var(--text-primary)]">
                                  API Integrations
                                </div>
                                <p className="text-[11px] text-[var(--text-secondary)] leading-4">
                                  Custom proxy/endpoint URLs per service. Private keys stay strictly in server{' '}
                                  <span className="font-num text-[var(--text-primary)]">.env</span>.
                                </p>
                              </div>
                              <div className="flex flex-wrap items-center gap-2 shrink-0">
                                <div className="inline-flex items-center bg-[var(--bg-elevated)] border border-[var(--border-subtle)] rounded-md p-0.5">
                                  {(
                                    [
                                      { id: 'all', label: `All (${totalApiCount})` },
                                      { id: 'no-key', label: `No Key (${noKeyApiCount})` },
                                      { id: 'free-key', label: `Server Key (${keyedApiCount})` },
                                    ] as const
                                  ).map((tab) => (
                                    <button
                                      key={tab.id}
                                      type="button"
                                      onClick={() => setApiAuthFilter(tab.id)}
                                      className={`px-2 py-1 rounded text-[10px] font-medium cursor-pointer transition-colors ${
                                        apiAuthFilter === tab.id
                                          ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                                          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                                      }`}
                                    >
                                      {tab.label}
                                    </button>
                                  ))}
                                </div>
                                <button
                                  type="button"
                                  disabled={serverApiStatus.checking}
                                  onClick={() => void handleCheckServerApiStatus()}
                                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-[11px] font-semibold btn-primary shrink-0 cursor-pointer disabled:opacity-60"
                                >
                                  <RefreshCw
                                    className={`w-3 h-3 ${serverApiStatus.checking ? 'animate-spin' : ''}`}
                                  />
                                  {serverApiStatus.checking ? 'Checking...' : 'Check All'}
                                </button>
                              </div>
                            </div>

                            {serverApiStatus.error && (
                              <div className="py-2.5 text-[11px] text-[#D99B26] flex items-center gap-2">
                                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                                <span>{serverApiStatus.error}</span>
                              </div>
                            )}

                            {/* Categorized API Rows */}
                            {visibleApiGroups.map((group) => (
                              <div key={group.id} className="divide-y divide-[var(--border-subtle)]">
                                <div className="py-2 flex items-center justify-between gap-2">
                                  <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                                    {group.label}
                                  </span>
                                  <span className="text-[10px] text-[var(--text-muted)] font-num">
                                    {group.items.length}
                                  </span>
                                </div>

                                {group.items.map((api) => {
                                  const checkStatus = apiCheckResults[api.id];
                                  const isChecking = checkingApiId === api.id;
                                  const savedUrl = apiEndpoints[api.id] || '';
                                  const draftUrl = apiEndpointDrafts[api.id] ?? savedUrl;
                                  const isDirty = draftUrl.trim() !== savedUrl;

                                  return (
                                    <div key={api.id} className="py-3 space-y-2">
                                      <div className="flex flex-wrap items-start justify-between gap-2">
                                        <div className="min-w-0 flex-1 space-y-0.5">
                                          <div className="flex flex-wrap items-center gap-2">
                                            <span className="text-[13px] font-medium text-[var(--text-primary)]">
                                              {api.name}
                                            </span>
                                            <span
                                              className={`text-[10px] font-medium ${
                                                api.authType === 'no-key'
                                                  ? 'text-[#2EA868]'
                                                  : 'text-[#C98A1A]'
                                              }`}
                                            >
                                              {api.authType === 'no-key' ? 'No Key' : 'Server Key'}
                                            </span>
                                            {checkStatus && (
                                              <span
                                                className={`text-[10px] font-medium ${
                                                  checkStatus === 'ready'
                                                    ? 'text-[#2EA868]'
                                                    : checkStatus === 'needs-key'
                                                      ? 'text-[#C98A1A]'
                                                      : 'text-[#E06C75]'
                                                }`}
                                              >
                                                ·{' '}
                                                {checkStatus === 'ready'
                                                  ? 'Ready'
                                                  : checkStatus === 'needs-key'
                                                    ? 'Env Needed'
                                                    : 'Offline'}
                                              </span>
                                            )}
                                          </div>
                                          <p className="text-[11px] text-[var(--text-secondary)] leading-4">
                                            {api.bestFor}
                                            {api.envHint && (
                                              <>
                                                {' '}
                                                <button
                                                  type="button"
                                                  onClick={() => {
                                                    if (navigator.clipboard && api.envHint) {
                                                      void navigator.clipboard.writeText(api.envHint);
                                                      showToast(`Copied ${api.envHint}`);
                                                    }
                                                  }}
                                                  title="Copy .env variable name"
                                                  className="font-num text-[10px] text-[var(--text-muted)] hover:text-[var(--text-primary)] underline decoration-dotted cursor-pointer"
                                                >
                                                  ({api.envHint})
                                                </button>
                                              </>
                                            )}
                                          </p>
                                        </div>

                                        <div className="flex items-center gap-1.5 shrink-0">
                                          <button
                                            type="button"
                                            disabled={isChecking}
                                            onClick={() => void handleCheckSingleApi(api)}
                                            className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-[var(--text-primary)] border border-[var(--border-subtle)] cursor-pointer disabled:opacity-60"
                                          >
                                            <RefreshCw
                                              className={`w-3 h-3 text-[var(--text-secondary)] ${
                                                isChecking ? 'animate-spin' : ''
                                              }`}
                                            />
                                            {isChecking ? 'Checking' : 'Check'}
                                          </button>
                                          <a
                                            href={api.docsUrl}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-[var(--accent)] border border-[var(--border-subtle)] transition-colors"
                                          >
                                            Open Site
                                            <ExternalLink className="w-3 h-3" />
                                          </a>
                                        </div>
                                      </div>

                                      <div className="flex items-center gap-1.5">
                                        <input
                                          type="url"
                                          value={draftUrl}
                                          onChange={(e) =>
                                            setApiEndpointDrafts((prev) => ({
                                              ...prev,
                                              [api.id]: e.target.value,
                                            }))
                                          }
                                          placeholder={api.endpointPreview}
                                          aria-label={`${api.name} endpoint URL`}
                                          className="flex-1 min-w-0 bg-[var(--bg-elevated)] border border-[var(--border-subtle)] rounded-md px-2.5 py-1 text-[11px] font-num text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none focus:border-[var(--accent)]"
                                        />
                                        <button
                                          type="button"
                                          onClick={() => handleSaveApiEndpoint(api.id, api.name)}
                                          className={`px-2.5 py-1 rounded-md text-[11px] font-medium shrink-0 cursor-pointer transition-colors ${
                                            isDirty
                                              ? 'btn-primary font-semibold'
                                              : 'bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] border border-[var(--border-subtle)]'
                                          }`}
                                        >
                                          Save
                                        </button>
                                        {savedUrl && (
                                          <button
                                            type="button"
                                            onClick={() => handleClearApiEndpoint(api.id, api.name)}
                                            title="Reset to default endpoint"
                                            aria-label={`Reset ${api.name} endpoint`}
                                            className="p-1 rounded-md bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)] border border-[var(--border-subtle)] shrink-0 cursor-pointer"
                                          >
                                            <X className="w-3.5 h-3.5" />
                                          </button>
                                        )}
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            ))}

                            {/* Server .env Template row */}
                            <div className="py-3.5 space-y-2.5">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="min-w-0 flex-1 space-y-0.5">
                                  <div className="text-[13px] font-medium text-[var(--text-primary)]">
                                    Server Environment Variables (.env)
                                  </div>
                                  <p className="text-[11px] text-[var(--text-secondary)] leading-4">
                                    Store private API keys only in your server <span className="font-num text-[var(--text-primary)]">.env</span> or host Secrets panel.
                                  </p>
                                </div>
                                <div className="flex items-center gap-1.5 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => setShowEnvTemplate((v) => !v)}
                                    className="px-2.5 py-1 rounded-md text-[11px] font-medium bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-[var(--text-primary)] border border-[var(--border-subtle)] cursor-pointer"
                                  >
                                    {showEnvTemplate ? 'Hide' : 'Show Template'}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      if (navigator.clipboard) {
                                        void navigator.clipboard.writeText(SERVER_ENV_TEMPLATE);
                                        showToast('Copied .env variable template.');
                                      }
                                    }}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-[var(--text-primary)] border border-[var(--border-subtle)] cursor-pointer"
                                  >
                                    <Copy className="w-3 h-3 text-[var(--text-secondary)]" />
                                    Copy
                                  </button>
                                </div>
                              </div>
                              {showEnvTemplate && (
                                <pre className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3 text-[10px] leading-4 font-num text-[var(--text-secondary)] overflow-x-auto">
                                  {SERVER_ENV_TEMPLATE}
                                </pre>
                              )}
                            </div>
                          </div>
                        )}

                        {/* SHORTCUTS — unified Settings row layout */}
                        {showShortcuts && (
                          <div className="divide-y divide-[var(--border-subtle)]">
                            <div className="py-3.5 flex flex-wrap items-center justify-between gap-3">
                              <div className="min-w-0 flex-1 space-y-0.5">
                                <div className="text-[13px] font-medium text-[var(--text-primary)]">
                                  Keyboard Shortcuts
                                </div>
                                <p className="text-[11px] text-[var(--text-secondary)] leading-4">
                                  Press <kbd className="font-num px-1 py-0.5 rounded bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-primary)] text-[10px]">?</kbd> anywhere to open the quick reference modal.
                                </p>
                              </div>
                              <button
                                type="button"
                                onClick={() => setShortcutsOpen(true)}
                                className="px-2.5 py-1.5 rounded-md text-[11px] font-medium bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-[var(--text-primary)] border border-[var(--border-subtle)] shrink-0 cursor-pointer"
                              >
                                Open Cheat Sheet
                              </button>
                            </div>
                            {KEYBOARD_SHORTCUTS.map((s) => (
                              <div
                                key={s.key}
                                className="py-2.5 flex items-center justify-between gap-3 text-xs"
                              >
                                <span className="text-[var(--text-secondary)]">{s.desc}</span>
                                <kbd className="font-num text-[11px] text-[var(--text-primary)] bg-[var(--bg-elevated)] border border-[var(--border-subtle)] rounded px-2 py-0.5 shrink-0">
                                  {s.key}
                                </kbd>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })()}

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
                      onQuickLogHour={(g) => void handleQuickLogHour(g)}
                      quickLogging={quickLoggingId === selectedGame.id}
                      quickLogged={quickLoggedId === selectedGame.id}
                      onEditSession={openEditSession}
                      onEdit={openEditGame}
                      onDuplicate={(g) => void handleDuplicateGame(g)}
                      onDelete={requestDeleteGame}
                      onDeleteSession={(id) => void handleDeleteExperience(id)}
                      onUpdateNotes={handleUpdateNotes}
                      onUpdateGameExtras={handleUpdateGameExtras}
                      onFilterLibrary={handleFilterLibrary}
                      onCopySummary={(summary) => void handleCopySummary(summary)}
                      onCompleteInfo={(g) => void handleCompleteGameInfo(g)}
                      completingInfo={completingGameId === selectedGame.id}
                      timeEstimatesEnabled={plugins.timeEstimates}
                      dlcSuggestionsList={allDlcSuggestions}
                    />
                  </Suspense>
                ) : (
                  <div className="py-16 text-center space-y-3">
                    <p className="text-xs text-[#9CA3AC]">Game not found.</p>
                    <button
                      type="button"
                      onClick={() => navigate('library')}
                      className="px-4 py-2 rounded-md text-xs bg-[#171B22] text-[#F0F2F4] cursor-pointer"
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
          role="menu"
          className="fixed z-50 w-[204px] bg-[#111419] border border-white/[0.1] rounded-lg shadow-2xl p-1 text-xs animate-modal-in"
          style={{ left: contextMenu.x, top: contextMenu.y }}
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            role="menuitem"
            onClick={() => navigate('game', { gameId: contextMenu.game.id })}
            className="w-full text-left px-3 py-1.5 rounded hover:bg-[#1F252F] text-[#F0F2F4] cursor-pointer"
          >
            Open Details
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => openLogSession(contextMenu.game)}
            className="w-full text-left px-3 py-1.5 rounded hover:bg-[#1F252F] text-[#D1D5DB] hover:text-[#F0F2F4] cursor-pointer"
          >
            Log Session
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => void handleToggleFavorite(contextMenu.game)}
            className="w-full text-left px-3 py-1.5 rounded hover:bg-[#1F252F] text-[#E3B864] cursor-pointer"
          >
            {contextMenu.game.isFavorite ? 'Remove Favorite' : 'Add to Favorites'}
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => openEditGame(contextMenu.game)}
            className="w-full text-left px-3 py-1.5 rounded hover:bg-[#1F252F] text-[#D1D5DB] hover:text-[#F0F2F4] cursor-pointer"
          >
            Edit Game
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => void handleDuplicateGame(contextMenu.game)}
            className="w-full text-left px-3 py-1.5 rounded hover:bg-[#1F252F] text-[#D1D5DB] hover:text-[#F0F2F4] cursor-pointer"
          >
            Duplicate Entry
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => void handleCopyTitle(contextMenu.game.title)}
            className="w-full text-left px-3 py-1.5 rounded hover:bg-[#1F252F] text-[#9CA3AC] hover:text-[#F0F2F4] cursor-pointer"
          >
            Copy Title
          </button>
          <div className="my-1 border-t border-white/[0.08]" />
          <div className="px-3 py-1 text-[10px] text-[#6E7681]">Set Status</div>
          {STATUS_ORDER.map((s) => {
            const isCurrent = contextMenu.game.status === s;
            return (
              <button
                key={s}
                type="button"
                role="menuitemradio"
                aria-checked={isCurrent}
                onClick={() => void handleQuickStatus(contextMenu.game, s)}
                className={`w-full flex items-center justify-between gap-2 text-left px-3 py-1.5 rounded hover:bg-[#1F252F] cursor-pointer ${
                  isCurrent
                    ? `${STATUS_META[s].textClass} font-medium`
                    : 'text-[#9CA3AC] hover:text-[#F0F2F4]'
                }`}
              >
                <span>{STATUS_META[s].label}</span>
                {isCurrent && <Check className="w-3 h-3 shrink-0" />}
              </button>
            );
          })}
          {customLists.length > 0 && (
            <>
              <div className="my-1 border-t border-white/[0.08]" />
              <div className="px-3 py-1 text-[10px] text-[#6C7480]">Collections</div>
              {customLists.slice(0, 6).map((lst) => {
                const inList = lst.gameIds.includes(contextMenu.game.id);
                return (
                  <button
                    key={lst.id}
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      void handleToggleListMembership(lst.id, contextMenu.game.id);
                      setContextMenu(null);
                    }}
                    className="w-full flex items-center justify-between gap-2 text-left px-3 py-1.5 rounded hover:bg-[#1F252F] text-[#9CA3AC] hover:text-[#F0F2F4] cursor-pointer"
                  >
                    <span className="truncate">{lst.name}</span>
                    {inList && <Check className="w-3 h-3 text-[#78B9FF] shrink-0" />}
                  </button>
                );
              })}
            </>
          )}
          <div className="my-1 border-t border-white/[0.08]" />
          <button
            type="button"
            role="menuitem"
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
          role="dialog"
          aria-modal="true"
          aria-labelledby="backlog-picker-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPickedBacklogGame(null);
          }}
        >
          <div className="w-full max-w-md bg-[#111419] border border-white/[0.1] rounded-lg p-5 shadow-2xl space-y-4 animate-modal-in">
            <div className="flex items-center justify-between">
              <h2 id="backlog-picker-title" className="text-sm font-semibold text-[#F0F2F4]">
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
                className="w-20 aspect-[2/3] card-corner border border-white/[0.1] shrink-0"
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
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md text-xs font-medium bg-[#171B22] hover:bg-[#1F252F] text-[#F0F2F4] cursor-pointer"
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
          role="dialog"
          aria-modal="true"
          aria-labelledby="import-backup-title"
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setImportPrompt(null);
          }}
        >
          <div className="w-full max-w-md bg-[#111419] border border-white/[0.1] rounded-lg p-5 shadow-2xl space-y-4 animate-modal-in">
            <h2 id="import-backup-title" className="text-sm font-semibold text-[#F0F2F4]">
              Import Backup
            </h2>
            <p className="text-xs text-[#9CA3AC] leading-6">
              Backup contains{' '}
              <strong className="text-[#F0F2F4] font-num">
                {formatNumber(importPrompt.games.length)}
              </strong>{' '}
              games,{' '}
              <strong className="text-[#F0F2F4] font-num">
                {formatNumber(importPrompt.experiences.length)}
              </strong>{' '}
              sessions,{' '}
              <strong className="text-[#F0F2F4] font-num">
                {formatNumber(importPrompt.ips.length)}
              </strong>{' '}
              franchises, and{' '}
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
                className="px-4 py-2 rounded-md text-xs font-medium bg-[#171B22] hover:bg-[#1F252F] text-[#F0F2F4] border border-white/[0.08] cursor-pointer"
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
      {gameModalOpen && (
        <Suspense fallback={null}>
          <GameModal
            isOpen={gameModalOpen}
            game={editingGame}
            ips={ips}
            presetIpId={presetIpId}
            presetSuggestion={presetSuggestion}
            suggestionsList={allSuggestions}
            existingTitles={existingTitleKeys}
            timeEstimatesEnabled={plugins.timeEstimates}
            onClose={() => {
              setGameModalOpen(false);
              setPresetSuggestion(null);
            }}
            onSave={handleSaveGame}
          />
        </Suspense>
      )}
      {ipModalOpen && (
        <Suspense fallback={null}>
          <IpModal
            isOpen={ipModalOpen}
            ip={editingIp}
            onClose={() => setIpModalOpen(false)}
            onSave={handleSaveIp}
          />
        </Suspense>
      )}
      {listModalOpen && (
        <Suspense fallback={null}>
          <CustomListModal
            isOpen={listModalOpen}
            list={editingList}
            onClose={() => setListModalOpen(false)}
            onSave={handleSaveCustomList}
          />
        </Suspense>
      )}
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
      {expModalOpen && (
        <Suspense fallback={null}>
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
        </Suspense>
      )}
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
          role="dialog"
          aria-modal="true"
          aria-labelledby="shortcuts-title"
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/70 p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShortcutsOpen(false);
          }}
        >
          <div className="w-full max-w-sm bg-[#111419] border border-white/[0.1] rounded-lg shadow-2xl overflow-hidden animate-modal-in">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-white/[0.08]">
              <h2 id="shortcuts-title" className="text-sm font-semibold text-[#F0F2F4]">
                Keyboard Shortcuts
              </h2>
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
              {KEYBOARD_SHORTCUTS.map((s) => (
                <div key={s.key} className="flex items-center justify-between py-2.5 gap-3">
                  <span className="text-[#9CA3AC]">{s.desc}</span>
                  <kbd className="font-num text-[11px] text-[#F0F2F4] bg-[#090B0E] border border-white/[0.1] rounded px-2 py-0.5 shrink-0">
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
        <div
          aria-live="polite"
          aria-atomic="false"
          className="fixed bottom-4 right-4 z-[80] flex flex-col items-end gap-2 pointer-events-none max-w-[calc(100vw-2rem)]"
        >
          {toasts.map((t) => (
            <div
              key={t.id}
              role="status"
              className={`pointer-events-auto flex items-center gap-2.5 pl-3.5 pr-2 py-2 rounded-md border text-xs font-medium shadow-xl animate-fade-up ${
                t.tone === 'error'
                  ? 'bg-[#2A1D1D] border-[#D96B6B]/40 text-[#E89B9B]'
                  : 'bg-[#111419] border-white/[0.14] text-[#F0F2F4]'
              }`}
            >
              <span className="leading-snug">{t.message}</span>
              {t.actionLabel && t.onAction && (
                <button
                  type="button"
                  onClick={() => {
                    const fn = t.onAction;
                    dismissToast(t.id);
                    if (fn) void fn();
                  }}
                  className="px-2 py-0.5 rounded text-[11px] font-semibold text-[#78B9FF] hover:bg-[#3B93FF]/15 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  {t.actionLabel}
                </button>
              )}
              <button
                type="button"
                onClick={() => dismissToast(t.id)}
                aria-label="Dismiss notification"
                className="p-0.5 rounded text-[#6E7681] hover:text-[#F0F2F4] transition-colors cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function SidebarItem({
  icon: Icon,
  label,
  active,
  collapsed = false,
  badge,
  onClick,
}: {
  icon: typeof Home;
  label: string;
  active: boolean;
  collapsed?: boolean;
  badge?: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={label}
      aria-label={label}
      aria-current={active ? 'page' : undefined}
      className={`relative w-full flex items-center rounded-lg text-[13px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
        collapsed ? 'gap-2.5 px-3 py-2 md:justify-center md:px-0 md:h-9' : 'gap-2.5 px-3 py-2'
      } ${
        active
          ? 'bg-[#171B22] text-[#F2F5F8] ring-1 ring-inset ring-white/[0.08]'
          : 'text-[#9EA6B2] hover:text-[#F2F5F8] hover:bg-[#111419]'
      }`}
    >
      {active && (
        <span
          aria-hidden="true"
          className="absolute left-0 top-1/2 -translate-y-1/2 w-[2.5px] h-4 rounded-full bg-[#3B93FF]"
        />
      )}
      <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-[#3B93FF]' : 'text-[#6C7480]'}`} />
      <span className={`flex-1 text-left truncate ${collapsed ? 'md:hidden' : ''}`}>{label}</span>
      {badge && (
        <span
          className={`text-[11px] font-num shrink-0 ${active ? 'text-[#9EA6B2]' : 'text-[#6C7480]'} ${
            collapsed ? 'md:hidden' : ''
          }`}
        >
          {badge}
        </span>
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
  onOpenGame,
  onEditGame,
  onContextMenuGame,
}: {
  game: GameRecord;
  hours: number;
  className?: string;
  selectMode?: boolean;
  selected?: boolean;
  onOpenGame: (game: GameRecord) => void;
  onEditGame: (game: GameRecord) => void;
  onContextMenuGame: (e: React.MouseEvent, game: GameRecord) => void;
}) {
  const meta = STATUS_META[game.status];
  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={game.title}
      onClick={() => onOpenGame(game)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onOpenGame(game);
        }
      }}
      onContextMenu={(e) => onContextMenuGame(e, game)}
      className={`group relative cursor-pointer select-none card-corner focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B93FF] focus-visible:ring-offset-2 focus-visible:ring-offset-[#090B0E] ${className}`}
    >
      <div
        className={`relative card-corner overflow-hidden card-lift bg-[#111419] ring-1 ${
          selected
            ? 'ring-[#3B93FF] shadow-[0_0_0_1px_rgba(59,147,255,0.4)]'
            : 'ring-white/[0.07] group-hover:ring-white/[0.24]'
        }`}
      >
        <CoverArt title={game.title} src={game.cover} className="w-full aspect-[2/3]" />

        {selectMode ? (
          <div className="absolute top-2.5 left-2.5">
            <div
              className={`w-5 h-5 rounded-md border flex items-center justify-center ${
                selected
                  ? 'bg-[#3B93FF] border-[#3B93FF] text-white'
                  : 'bg-[#090B0E]/85 border-white/30'
              }`}
            >
              {selected && <Check className="w-3.5 h-3.5" />}
            </div>
          </div>
        ) : (
          <div className="poster-scrim absolute inset-0 bg-gradient-to-t from-[#090B0E]/92 via-[#090B0E]/12 to-transparent opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity duration-200 flex flex-col justify-between p-2.5">
            <div className="flex items-center justify-end gap-1">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onEditGame(game);
                }}
                title="Edit"
                aria-label="Edit"
                className="scrim-btn p-1.5 rounded-lg backdrop-blur-sm border transition-colors cursor-pointer"
              >
                <Edit3 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onContextMenuGame(e, game);
                }}
                title="More"
                aria-label="More"
                className="scrim-btn p-1.5 rounded-lg backdrop-blur-sm border transition-colors cursor-pointer"
              >
                <MoreHorizontal className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="flex items-center justify-between gap-2 text-[11px] font-num font-semibold text-white">
              <span>{hours > 0 ? `${formatNumber(hours, 1)}h` : ''}</span>
              {game.personalScore != null && (
                <span>{formatNumber(game.personalScore, 1)}</span>
              )}
            </div>
          </div>
        )}
      </div>

      <div className="pt-2 space-y-0.5">
        <div className="flex items-center gap-1.5">
          <span className="text-[12.5px] font-semibold text-[#F2F5F8] truncate flex-1">
            {game.title}
          </span>
          {game.isFavorite && !selectMode && (
            <Star className="w-3 h-3 text-[#E8C272] fill-[#E8C272] shrink-0" />
          )}
        </div>
        <div className="flex items-center justify-between gap-2 text-[11px]">
          <span className={`poster-meta truncate ${meta.textClass}`}>{meta.label}</span>
          <span className="poster-score font-num text-[#9CA3AC] shrink-0">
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
  onOpenGame,
  onEditGame,
  onContextMenuGame,
}: {
  game: GameRecord;
  hours: number;
  ipName: string;
  selectMode?: boolean;
  selected?: boolean;
  onOpenGame: (game: GameRecord) => void;
  onEditGame: (game: GameRecord) => void;
  onContextMenuGame: (e: React.MouseEvent, game: GameRecord) => void;
}) {
  const meta = STATUS_META[game.status];
  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={game.title}
      onClick={() => onOpenGame(game)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onOpenGame(game);
        }
      }}
      onContextMenu={(e) => onContextMenuGame(e, game)}
      className={`group flex items-center justify-between gap-3 px-3.5 py-2 transition-colors cursor-pointer focus-visible:outline-none focus-visible:bg-[#171B22] focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-[#3B93FF] ${
        selected ? 'bg-[#3B93FF]/12' : 'hover:bg-[#171B22]/75'
      }`}
    >
      <div className="flex items-center gap-3 min-w-0 flex-1">
        {selectMode && (
          <div
            className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
              selected
                ? 'bg-[#3B93FF] border-[#3B93FF] text-[#0B0D10]'
                : 'border-white/25'
            }`}
          >
            {selected && <Check className="w-3 h-3" />}
          </div>
        )}
        <CoverArt
          title={game.title}
          src={game.cover}
          className="w-8 h-[44px] card-corner-sm shrink-0"
          placeholderTextClass="text-[9px]"
        />
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <span className="text-xs font-medium text-[#F2F5F8] truncate">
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
              <span className="text-[10px] font-num text-[#6C7480] shrink-0">
                +{game.dlcs!.length} DLC
              </span>
            )}
          </div>
          <div className="text-xs text-[#6C7480] mt-0.5 truncate">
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

      <div className="hidden lg:block text-xs font-num text-[#6C7480] w-[68px] text-right shrink-0">
        {game.pricePaid != null ? formatCurrency(game.pricePaid) : '—'}
      </div>

      <div className="hidden md:block text-xs font-num text-[#98A1AE] w-[64px] text-right shrink-0">
        {hours > 0 ? `${formatNumber(hours, 1)}h` : '—'}
      </div>

      <div className="text-xs font-num text-[#D8DEE6] w-[42px] text-right shrink-0">
        {game.personalScore != null ? formatNumber(game.personalScore, 1) : '—'}
      </div>

      {!selectMode && (
        <div className="flex items-center justify-end gap-0.5 w-[56px] shrink-0 opacity-100 md:opacity-0 md:group-hover:opacity-100 md:group-focus-within:opacity-100 transition-opacity duration-150">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onEditGame(game);
            }}
            title="Edit"
            aria-label={`Edit ${game.title}`}
            className="p-1.5 rounded-md text-[#9EA6B2] hover:text-[#F2F5F8] hover:bg-[#1F252F] transition-colors cursor-pointer"
          >
            <Edit3 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onContextMenuGame(e, game);
            }}
            title="More"
            aria-label={`More actions for ${game.title}`}
            className="p-1.5 rounded-md text-[#9EA6B2] hover:text-[#F2F5F8] hover:bg-[#1F252F] transition-colors cursor-pointer"
          >
            <MoreHorizontal className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
});
