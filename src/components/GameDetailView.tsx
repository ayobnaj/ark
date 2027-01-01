/**
 * @file src/components/GameDetailView.tsx
 * Compact game detail view with hero quick-controls, overflow action menu, tabbed logs, and
 * non-empty metadata sidebar.
 *
 * Notes for developers & AI assistants:
 * - Secondary actions (Copy, Duplicate, Delete) live inside the `MoreHorizontal` overflow menu.
 * - Dead placeholder `Extras` tab was intentionally removed; active tabs are Overview, Sessions,
 *   DLCs, Diary, and Links. Counts appear only when > 0.
 * - Catalog Details hides empty fields (keep it clutter-free); Time Estimates and Preservation
 *   cards render only when populated.
 * - Neighbor lookup (`prevGame`/`nextGame`) uses an O(n) scan instead of sorting the full library.
 * - Shortcuts: `[` / `]` switch games (ignored inside inputs/dialogs); `Ctrl/Cmd+Enter` saves and
 *   `Esc` cancels inline notes/diary forms.
 */
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Edit3,
  ExternalLink,
  FolderArchive,
  Loader2,
  MoreHorizontal,
  Plus,
  RefreshCw,
  Star,
  Trash2,
} from 'lucide-react';
import {
  DLC_TYPES,
  formatCurrency,
  formatDate,
  formatNumber,
  localTodayIso,
  sanitizeUrl,
  STATUS_META,
  STATUS_ORDER,
  timeAgo,
  uid,
} from '../constants';
import {
  CustomListRecord,
  DiaryEntry,
  DlcRecord,
  DlcType,
  ExperienceRecord,
  GameDetailTab,
  GameRecord,
  GameStatus,
  IpRecord,
} from '../types';
import { CoverArt } from './CoverArt';
import { type FamousDlcEntry, loadFamousDlcs } from '../lib/suggestions';

interface GameDetailViewProps {
  game: GameRecord;
  allGames: GameRecord[];
  experiences: ExperienceRecord[];
  ip: IpRecord | null;
  customLists: CustomListRecord[];
  onBack: () => void;
  onOpenIp: (ipId: string) => void;
  onOpenGame: (gameId: string) => void;
  onToggleFavorite: (game: GameRecord) => void;
  onToggleListMembership: (listId: string, gameId: string) => void;
  onLogSession: (game: GameRecord) => void;
  onQuickLogHour?: (game: GameRecord) => void;
  quickLogging?: boolean;
  quickLogged?: boolean;
  onEditSession: (game: GameRecord, exp: ExperienceRecord) => void;
  onEdit: (game: GameRecord) => void;
  onDuplicate: (game: GameRecord) => void;
  onDelete: (game: GameRecord) => void;
  onDeleteSession: (expId: string) => void;
  onUpdateNotes: (gameId: string, notes: string) => Promise<void>;
  onUpdateGameExtras: (gameId: string, patch: Partial<GameRecord>) => Promise<void>;
  onFilterLibrary?: (filter: { query?: string; platform?: string }) => void;
  onCopySummary?: (summary: string) => void;
  onCompleteInfo?: (game: GameRecord) => void;
  completingInfo?: boolean;
  timeEstimatesEnabled?: boolean;
  dlcSuggestionsList?: FamousDlcEntry[];
}

const SCORE_OPTIONS = [10, 9.5, 9, 8.5, 8, 7.5, 7, 6.5, 6, 5.5, 5, 4, 3, 2, 1, 0];

function compareGamesByTitle(a: GameRecord, b: GameRecord): number {
  return a.title.localeCompare(b.title, 'en') || a.id.localeCompare(b.id);
}

export function GameDetailView({
  game,
  allGames,
  experiences,
  ip,
  customLists,
  onBack,
  onOpenIp,
  onOpenGame,
  onToggleFavorite,
  onToggleListMembership,
  onLogSession,
  onQuickLogHour,
  quickLogging = false,
  quickLogged = false,
  onEditSession,
  onEdit,
  onDuplicate,
  onDelete,
  onDeleteSession,
  onUpdateNotes,
  onUpdateGameExtras,
  onFilterLibrary,
  onCopySummary,
  onCompleteInfo,
  completingInfo = false,
  timeEstimatesEnabled = false,
  dlcSuggestionsList,
}: GameDetailViewProps) {
  const [tab, setTab] = useState<GameDetailTab>('overview');
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  const [editingNotes, setEditingNotes] = useState(false);
  const [draftNotes, setDraftNotes] = useState(game.notes || '');
  const [savingNotes, setSavingNotes] = useState(false);

  // DLC inline form state
  const [dlcFormOpen, setDlcFormOpen] = useState(false);
  const [editingDlcId, setEditingDlcId] = useState<string | null>(null);
  const [dlcTitle, setDlcTitle] = useState('');
  const [dlcType, setDlcType] = useState<DlcType>('DLC');
  const [dlcStatus, setDlcStatus] = useState<GameStatus>('backlog');
  const [dlcHours, setDlcHours] = useState('');
  const [dlcScore, setDlcScore] = useState('');
  const [dlcYear, setDlcYear] = useState('');
  const [dlcNotes, setDlcNotes] = useState('');
  const [loadedDlcs, setLoadedDlcs] = useState<FamousDlcEntry[]>([]);

  // Diary entry inline form state
  const [diaryFormOpen, setDiaryFormOpen] = useState(false);
  const [editingDiaryId, setEditingDiaryId] = useState<string | null>(null);
  const [diaryDate, setDiaryDate] = useState(() => localTodayIso());
  const [diaryLabel, setDiaryLabel] = useState('');
  const [diaryContent, setDiaryContent] = useState('');

  useEffect(() => {
    setDraftNotes(game.notes || '');
    setEditingNotes(false);
    setDlcFormOpen(false);
    setEditingDlcId(null);
    setDiaryFormOpen(false);
    setEditingDiaryId(null);
    setMenuOpen(false);
    setTab('overview');
  }, [game.id]);

  useEffect(() => {
    setDraftNotes(game.notes || '');
  }, [game.notes]);

  useEffect(() => {
    if (tab !== 'dlcs') return;
    if (dlcSuggestionsList && dlcSuggestionsList.length > 0) return;
    if (loadedDlcs.length > 0) return;
    let cancelled = false;
    void loadFamousDlcs().then((list) => {
      if (!cancelled && list.length > 0) setLoadedDlcs(list);
    });
    return () => {
      cancelled = true;
    };
  }, [tab, dlcSuggestionsList, loadedDlcs.length]);

  const effectiveDlcCatalog =
    dlcSuggestionsList && dlcSuggestionsList.length > 0 ? dlcSuggestionsList : loadedDlcs;

  const suggestedDlcsForGame = useMemo(() => {
    const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');
    const target = norm(game.title);
    const existing = new Set((game.dlcs || []).map((d) => norm(d.title)));
    return effectiveDlcCatalog.filter((entry) => {
      if (existing.has(norm(entry.title))) return false;
      const parent = norm(entry.parentGame);
      return parent === target;
    });
  }, [effectiveDlcCatalog, game.title, game.dlcs]);

  const dlcAutocompleteMatches = useMemo(() => {
    if (!dlcFormOpen || editingDlcId) return [];
    const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');
    const q = norm(dlcTitle);
    const target = norm(game.title);
    const existing = new Set((game.dlcs || []).map((d) => norm(d.title)));
    if (!q) {
      return suggestedDlcsForGame.slice(0, 6);
    }
    const forThisGame: FamousDlcEntry[] = [];
    const others: FamousDlcEntry[] = [];
    for (const entry of effectiveDlcCatalog) {
      if (existing.has(norm(entry.title))) continue;
      const titleHit =
        norm(entry.title).includes(q) ||
        (entry.aliases?.some((a) => norm(a).includes(q)) ?? false);
      const parentHit = norm(entry.parentGame).includes(q);
      if (!titleHit && !parentHit) continue;
      if (norm(entry.title) === q && norm(entry.parentGame) === target) continue;
      if (norm(entry.parentGame) === target) {
        forThisGame.push(entry);
      } else {
        others.push(entry);
      }
      if (forThisGame.length + others.length >= 10) break;
    }
    return [...forThisGame, ...others].slice(0, 6);
  }, [dlcFormOpen, editingDlcId, dlcTitle, game.title, game.dlcs, effectiveDlcCatalog, suggestedDlcsForGame]);

  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [menuOpen]);

  const sortedExps = useMemo(
    () =>
      [...experiences].sort((a, b) =>
        (b.startedAt || b.createdAt).localeCompare(a.startedAt || a.createdAt)
      ),
    [experiences]
  );

  const dlcs = useMemo(() => game.dlcs || [], [game.dlcs]);
  const sortedDiary = useMemo(
    () =>
      [...(game.diary || [])].sort((a, b) =>
        (b.date || b.createdAt).localeCompare(a.date || a.createdAt)
      ),
    [game.diary]
  );

  const totalHours = useMemo(
    () => sortedExps.reduce((sum, e) => sum + (e.hours || 0), 0),
    [sortedExps]
  );

  // O(n) neighbor lookup instead of sorting the entire library on every view
  const { prevGame, nextGame } = useMemo(() => {
    if (allGames.length <= 1) return { prevGame: null, nextGame: null };
    let prev: GameRecord | null = null;
    let next: GameRecord | null = null;
    let minGame: GameRecord | null = null;
    let maxGame: GameRecord | null = null;
    for (const candidate of allGames) {
      if (!minGame || compareGamesByTitle(candidate, minGame) < 0) minGame = candidate;
      if (!maxGame || compareGamesByTitle(candidate, maxGame) > 0) maxGame = candidate;
      if (candidate.id === game.id) continue;
      const cmp = compareGamesByTitle(candidate, game);
      if (cmp < 0 && (!prev || compareGamesByTitle(candidate, prev) > 0)) {
        prev = candidate;
      } else if (cmp > 0 && (!next || compareGamesByTitle(candidate, next) < 0)) {
        next = candidate;
      }
    }
    return {
      prevGame: prev || maxGame,
      nextGame: next || minGame,
    };
  }, [allGames, game]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (document.querySelector('[role="dialog"]')) return;
      if (e.key === '[' && prevGame) {
        e.preventDefault();
        onOpenGame(prevGame.id);
      } else if (e.key === ']' && nextGame) {
        e.preventDefault();
        onOpenGame(nextGame.id);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [prevGame, nextGame, onOpenGame]);

  const relatedGames = useMemo(() => {
    const devLower = game.developer?.toLowerCase();
    const out: GameRecord[] = [];
    const seen = new Set<string>([game.id]);
    // Prioritize same franchise, then same developer
    if (game.ipId) {
      for (const other of allGames) {
        if (seen.has(other.id) || other.ipId !== game.ipId) continue;
        seen.add(other.id);
        out.push(other);
        if (out.length >= 6) return out;
      }
    }
    if (devLower) {
      for (const other of allGames) {
        if (seen.has(other.id)) continue;
        if (!other.developer || other.developer.toLowerCase() !== devLower) continue;
        seen.add(other.id);
        out.push(other);
        if (out.length >= 6) return out;
      }
    }
    return out;
  }, [allGames, game.id, game.ipId, game.developer]);

  const costPerHour =
    game.pricePaid != null && game.pricePaid > 0 && totalHours > 0
      ? game.pricePaid / totalHours
      : null;

  const links = useMemo(
    () =>
      (game.links || [])
        .map((l) => ({ label: l.label, safeUrl: sanitizeUrl(l.url) }))
        .filter((l): l is { label: string; safeUrl: string } => Boolean(l.safeUrl)),
    [game.links]
  );

  const preservation = game.preservation;
  const hasPreservation = Boolean(
    preservation?.storageLocation ||
      preservation?.condition ||
      preservation?.archiveVersion ||
      preservation?.serialCode ||
      preservation?.verifiedBackup
  );

  const hasTimeEstimates = Boolean(
    timeEstimatesEnabled &&
      game.timeEstimate &&
      (game.timeEstimate.mainHours != null ||
        game.timeEstimate.extrasHours != null ||
        game.timeEstimate.completionistHours != null)
  );

  const missingKeyInfo =
    !game.cover ||
    !game.background ||
    !game.publisher?.trim() ||
    game.releaseYear == null ||
    game.genres.length === 0 ||
    !game.notes?.trim();

  const catalogRows = useMemo(() => {
    const rows: Array<{ label: string; value: string; onClick?: () => void }> = [];
    if (game.publisher) rows.push({ label: 'Publisher', value: game.publisher });
    if (ip) rows.push({ label: 'Franchise', value: ip.name, onClick: () => onOpenIp(ip.id) });
    if (game.completionType) rows.push({ label: 'Completion', value: game.completionType });
    if (game.edition) rows.push({ label: 'Edition', value: game.edition });
    if (game.format) rows.push({ label: 'Format', value: game.format });
    if (game.storefront) rows.push({ label: 'Storefront', value: game.storefront });
    if (game.region) rows.push({ label: 'Region', value: game.region });
    if (game.language) rows.push({ label: 'Language', value: game.language });
    if (game.acquiredAt) rows.push({ label: 'Acquired', value: formatDate(game.acquiredAt) });
    if (game.pricePaid != null)
      rows.push({ label: 'Price Paid', value: formatCurrency(game.pricePaid) });
    if (costPerHour != null)
      rows.push({ label: 'Value / Hour', value: `${formatCurrency(costPerHour)} / h` });
    return rows;
  }, [game, ip, costPerHour, onOpenIp]);

  const statusMeta = STATUS_META[game.status];
  const heroBg = game.background || game.cover;

  const handleCopySummary = () => {
    const lines = [
      `${game.title}${game.releaseYear ? ` (${game.releaseYear})` : ''}`,
      `Status: ${statusMeta.label}${game.completionType ? ` · ${game.completionType}` : ''}`,
      game.personalScore != null ? `Score: ${formatNumber(game.personalScore, 1)} / 10` : null,
      `Logged: ${formatNumber(totalHours, 1)}h across ${sortedExps.length} session(s)`,
      game.developer ? `Developer: ${game.developer}` : null,
      game.platforms.length ? `Platforms: ${game.platforms.join(', ')}` : null,
      game.region ? `Region: ${game.region}` : null,
      game.language ? `Language: ${game.language}` : null,
      ip ? `Franchise: ${ip.name}` : null,
      dlcs.length ? `DLCs: ${dlcs.map((d) => d.title).join(', ')}` : null,
      hasTimeEstimates && game.timeEstimate?.mainHours != null
        ? `Est. Main: ${formatNumber(game.timeEstimate.mainHours, 1)}h`
        : null,
    ].filter(Boolean);
    const text = lines.join('\n');
    if (onCopySummary) {
      onCopySummary(text);
    } else if (navigator.clipboard) {
      void navigator.clipboard.writeText(text);
    }
    setMenuOpen(false);
  };

  const handleSaveNotes = async () => {
    setSavingNotes(true);
    try {
      await onUpdateNotes(game.id, draftNotes.trim());
      setEditingNotes(false);
    } finally {
      setSavingNotes(false);
    }
  };

  // DLC handlers
  const openNewDlc = () => {
    setEditingDlcId(null);
    setDlcTitle('');
    setDlcType('DLC');
    setDlcStatus('backlog');
    setDlcHours('');
    setDlcScore('');
    setDlcYear('');
    setDlcNotes('');
    setDlcFormOpen(true);
  };

  const openEditDlc = (dlc: DlcRecord) => {
    setEditingDlcId(dlc.id);
    setDlcTitle(dlc.title);
    setDlcType(dlc.type);
    setDlcStatus(dlc.status);
    setDlcHours(dlc.hours != null ? String(dlc.hours) : '');
    setDlcScore(dlc.score != null ? String(dlc.score) : '');
    setDlcYear(dlc.releaseYear != null ? String(dlc.releaseYear) : '');
    setDlcNotes(dlc.notes || '');
    setDlcFormOpen(true);
  };

  const handleSaveDlc = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = dlcTitle.trim();
    if (!trimmed) return;
    const hoursVal = dlcHours.trim() === '' ? null : Math.max(0, Number(dlcHours));
    const scoreVal =
      dlcScore.trim() === '' ? null : Math.max(0, Math.min(10, Number(dlcScore)));
    const yearVal =
      dlcYear.trim() === ''
        ? null
        : Math.max(1950, Math.min(2099, Math.round(Number(dlcYear))));

    const nextItem: DlcRecord = {
      id: editingDlcId || uid(),
      title: trimmed,
      type: dlcType,
      status: dlcStatus,
      hours: hoursVal != null && Number.isFinite(hoursVal) ? hoursVal : null,
      score: scoreVal != null && Number.isFinite(scoreVal) ? scoreVal : null,
      releaseYear: yearVal != null && Number.isFinite(yearVal) ? yearVal : null,
      notes: dlcNotes.trim(),
    };

    const nextDlcs = editingDlcId
      ? dlcs.map((d) => (d.id === editingDlcId ? nextItem : d))
      : [...dlcs, nextItem];

    await onUpdateGameExtras(game.id, { dlcs: nextDlcs });
    setDlcFormOpen(false);
    setEditingDlcId(null);
  };

  const handleDeleteDlc = async (id: string) => {
    await onUpdateGameExtras(game.id, { dlcs: dlcs.filter((d) => d.id !== id) });
  };

  const handleQuickAddSuggestedDlc = async (entry: FamousDlcEntry) => {
    const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');
    if (dlcs.some((d) => norm(d.title) === norm(entry.title))) return;
    await onUpdateGameExtras(game.id, {
      dlcs: [
        ...dlcs,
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
  };

  // Diary handlers
  const openNewDiary = () => {
    setEditingDiaryId(null);
    setDiaryDate(localTodayIso());
    setDiaryLabel('');
    setDiaryContent('');
    setDiaryFormOpen(true);
  };

  const openEditDiary = (entry: DiaryEntry) => {
    setEditingDiaryId(entry.id);
    setDiaryDate(entry.date || localTodayIso());
    setDiaryLabel(entry.label || '');
    setDiaryContent(entry.content || '');
    setDiaryFormOpen(true);
  };

  const handleSaveDiary = async (e: React.FormEvent) => {
    e.preventDefault();
    const content = diaryContent.trim();
    if (!content) return;
    const now = new Date().toISOString();
    const existing = editingDiaryId
      ? (game.diary || []).find((d) => d.id === editingDiaryId)
      : null;

    const entry: DiaryEntry = {
      id: editingDiaryId || uid(),
      date: diaryDate || now.slice(0, 10),
      label: diaryLabel.trim(),
      content,
      createdAt: existing?.createdAt || now,
    };

    const nextDiary = editingDiaryId
      ? (game.diary || []).map((d) => (d.id === editingDiaryId ? entry : d))
      : [entry, ...(game.diary || [])];

    await onUpdateGameExtras(game.id, { diary: nextDiary });
    setDiaryFormOpen(false);
    setEditingDiaryId(null);
  };

  const handleDeleteDiary = async (id: string) => {
    await onUpdateGameExtras(game.id, {
      diary: (game.diary || []).filter((d) => d.id !== id),
    });
  };

  return (
    <div className="animate-fade-up pb-8">
      {/* Full-bleed Steam / GOG Galaxy / Heroic–inspired Cinematic Showcase */}
      <div className="hero-surface relative overflow-hidden -mx-4 sm:-mx-5 -mt-4 px-4 sm:px-8 pt-6 pb-8 mb-3">
        {heroBg && (
          <img
            src={heroBg}
            alt=""
            aria-hidden="true"
            decoding="async"
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover opacity-42 pointer-events-none"
          />
        )}
        <div className="hero-overlay-t absolute inset-0" />
        <div className="hero-overlay-r absolute inset-0" />

        <div className="relative max-w-[1200px] mx-auto">
          {/* Top Breadcrumb + Nav */}
          <div className="flex items-center justify-between gap-2 mb-2.5">
            <div className="flex items-center gap-1.5 text-[11px] text-[#6E7681] min-w-0">
              <button
                type="button"
                onClick={onBack}
                className="inline-flex items-center gap-1 text-[#9CA3AC] hover:text-[#F0F2F4] transition-colors cursor-pointer shrink-0"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Library
              </button>
              {ip && (
                <>
                  <span aria-hidden="true">/</span>
                  <button
                    type="button"
                    onClick={() => onOpenIp(ip.id)}
                    className="text-[#9CA3AC] hover:text-[#78B9FF] transition-colors truncate max-w-[160px] cursor-pointer"
                  >
                    {ip.name}
                  </button>
                </>
              )}
              <span aria-hidden="true">/</span>
              <span className="text-[#D1D5DB] truncate">{game.title}</span>
            </div>

            {(prevGame || nextGame) && (
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  disabled={!prevGame}
                  onClick={() => prevGame && onOpenGame(prevGame.id)}
                  title={prevGame ? `Previous: ${prevGame.title} ([)` : undefined}
                  aria-label="Previous game"
                  className="h-7 w-7 inline-flex items-center justify-center rounded-md text-[#9EA6B2] hover:text-[#F2F5F8] hover:bg-[#171B22] disabled:opacity-30 transition-colors cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  disabled={!nextGame}
                  onClick={() => nextGame && onOpenGame(nextGame.id)}
                  title={nextGame ? `Next: ${nextGame.title} (])` : undefined}
                  aria-label="Next game"
                  className="h-7 w-7 inline-flex items-center justify-center rounded-md text-[#9EA6B2] hover:text-[#F2F5F8] hover:bg-[#171B22] disabled:opacity-30 transition-colors cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>

          <div className="flex flex-col sm:flex-row gap-5 sm:gap-6 items-start sm:items-end pt-4">
            <CoverArt
              title={game.title}
              src={game.cover}
              className="w-[170px] h-[255px] rounded-xl ring-1 ring-white/[0.16] shadow-[0_28px_64px_-12px_rgba(0,0,0,0.9)] shrink-0"
              placeholderTextClass="text-lg"
            />

            <div className="flex-1 min-w-0 space-y-2.5">
              <div>
                <h1 className="font-display text-2xl sm:text-4xl font-bold text-white tracking-[-0.03em] break-words leading-[1.08]">
                  {game.title}
                </h1>
                {(game.releaseYear ||
                  game.developer ||
                  game.platforms.length > 0 ||
                  game.genres.length > 0) && (
                  <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-[#9CA3AC] mt-0.5">
                    {game.releaseYear && (
                      <span className="font-num text-[#D1D5DB]">{game.releaseYear}</span>
                    )}
                    {game.releaseYear &&
                      (game.developer || game.platforms.length > 0 || game.genres.length > 0) && (
                        <span className="text-[#6E7681]" aria-hidden="true">·</span>
                      )}
                    {game.developer &&
                      (onFilterLibrary ? (
                        <button
                          type="button"
                          onClick={() => onFilterLibrary({ query: game.developer })}
                          title={`Filter by ${game.developer}`}
                          className="hover:text-[#78B9FF] hover:underline cursor-pointer"
                        >
                          {game.developer}
                        </button>
                      ) : (
                        <span>{game.developer}</span>
                      ))}
                    {game.developer && (game.platforms.length > 0 || game.genres.length > 0) && (
                      <span className="text-[#6E7681]" aria-hidden="true">·</span>
                    )}
                    {game.platforms.length > 0 && (
                      <span className="inline-flex flex-wrap items-center gap-x-1">
                        {game.platforms.map((platform, idx) => (
                          <span key={platform} className="inline-flex items-center">
                            {onFilterLibrary ? (
                              <button
                                type="button"
                                onClick={() => onFilterLibrary({ platform })}
                                title={`Filter by ${platform}`}
                                className="hover:text-[#78B9FF] hover:underline cursor-pointer"
                              >
                                {platform}
                              </button>
                            ) : (
                              <span>{platform}</span>
                            )}
                            {idx < game.platforms.length - 1 && (
                              <span className="text-[#6E7681]">,</span>
                            )}
                          </span>
                        ))}
                      </span>
                    )}
                    {game.platforms.length > 0 && game.genres.length > 0 && (
                      <span className="text-[#6E7681]" aria-hidden="true">·</span>
                    )}
                    {game.genres.length > 0 && (
                      <span className="inline-flex flex-wrap items-center gap-x-1">
                        {game.genres.map((genre, idx) => (
                          <span key={genre} className="inline-flex items-center">
                            {onFilterLibrary ? (
                              <button
                                type="button"
                                onClick={() => onFilterLibrary({ query: genre })}
                                title={`Filter by ${genre}`}
                                className="hover:text-[#78B9FF] hover:underline cursor-pointer"
                              >
                                {genre}
                              </button>
                            ) : (
                              <span>{genre}</span>
                            )}
                            {idx < game.genres.length - 1 && (
                              <span className="text-[#6E7681]">,</span>
                            )}
                          </span>
                        ))}
                      </span>
                    )}
                  </div>
                )}
              </div>

              {/* Unboxed Playtime Metrics Line */}
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#9EA6B2]">
                <span className="font-num">
                  <strong className="text-[#F2F5F8] font-semibold">
                    {formatNumber(totalHours, 1)}h
                  </strong>{' '}
                  logged
                </span>
                <span className="text-[#6C7480]" aria-hidden="true">·</span>
                <span className="font-num">
                  <strong className="text-[#F2F5F8] font-semibold">
                    {formatNumber(sortedExps.length)}
                  </strong>{' '}
                  {sortedExps.length === 1 ? 'session' : 'sessions'}
                </span>
                {costPerHour != null && (
                  <>
                    <span className="text-[#6C7480]" aria-hidden="true">·</span>
                    <span className="font-num">
                      <strong className="text-[#D8DEE6] font-medium">
                        {formatCurrency(costPerHour)}
                      </strong>
                      /h
                    </span>
                  </>
                )}
              </div>

              {/* Clean Launcher Action Bar — Log Session, Favorite, and More menu */}
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => onLogSession(game)}
                  className="h-9 inline-flex items-center gap-1.5 px-4 rounded-lg text-xs font-semibold btn-primary cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Log Session
                </button>
                <button
                  type="button"
                  onClick={() => onToggleFavorite(game)}
                  title={game.isFavorite ? 'Remove from Favorites' : 'Add to Favorites'}
                  aria-label={game.isFavorite ? 'Remove from Favorites' : 'Add to Favorites'}
                  className={`h-9 w-9 inline-flex items-center justify-center rounded-lg border transition-colors cursor-pointer ${
                    game.isFavorite
                      ? 'bg-[#E3B864]/15 border-[#E3B864]/40 text-[#E3B864]'
                      : 'bg-[#171B22]/90 hover:bg-[#1F252F] border-white/[0.1] text-[#9EA6B2] hover:text-[#F2F5F8]'
                  }`}
                >
                  <Star className={`w-3.5 h-3.5 ${game.isFavorite ? 'fill-[#E3B864]' : ''}`} />
                </button>

                <div ref={menuRef} className="relative">
                  <button
                    type="button"
                    onClick={() => setMenuOpen((o) => !o)}
                    aria-label="More actions"
                    aria-expanded={menuOpen}
                    title="More actions"
                    className="h-9 w-9 inline-flex items-center justify-center rounded-lg bg-[#171B22]/90 hover:bg-[#1F252F] text-[#9EA6B2] hover:text-[#F2F5F8] border border-white/[0.1] transition-colors cursor-pointer"
                  >
                    <MoreHorizontal className="w-4 h-4" />
                  </button>
                  {menuOpen && (
                    <div
                      role="menu"
                      className="absolute left-0 top-full mt-1.5 z-30 w-56 rounded-xl border border-white/[0.1] bg-[#111419]/98 backdrop-blur-xl py-1.5 shadow-2xl"
                    >
                      {onQuickLogHour && (
                        <button
                          type="button"
                          role="menuitem"
                          disabled={quickLogging}
                          onClick={() => {
                            onQuickLogHour(game);
                            setMenuOpen(false);
                          }}
                          className="w-full flex items-center justify-between gap-2 px-3 py-1.5 text-left text-xs text-[#D8DEE6] hover:bg-[#1F252F] hover:text-white cursor-pointer disabled:opacity-50"
                        >
                          <span className="inline-flex items-center gap-2">
                            {quickLogged ? (
                              <Check className="w-3.5 h-3.5 text-[#7AC491]" />
                            ) : (
                              <Plus className="w-3.5 h-3.5 text-[#9EA6B2]" />
                            )}
                            Quick log +1h
                          </span>
                          <span className="font-num text-[11px] text-[#6C7480]">Today</span>
                        </button>
                      )}

                      <div className="px-3 py-2 space-y-2 border-y border-white/[0.07] my-1">
                        <label className="flex items-center justify-between gap-2 text-[11px] text-[#9EA6B2]">
                          <span>Status</span>
                          <select
                            aria-label="Game status"
                            value={game.status}
                            onChange={(e) =>
                              void onUpdateGameExtras(game.id, {
                                status: e.target.value as GameStatus,
                              })
                            }
                            className={`h-7 bg-[#090B0E] border border-white/[0.1] rounded-md px-2 text-[11px] font-medium cursor-pointer focus:outline-none focus:border-[#3B93FF] ${statusMeta.textClass}`}
                          >
                            {STATUS_ORDER.map((s) => (
                              <option key={s} value={s} className="text-[#F2F5F8] bg-[#111419]">
                                {STATUS_META[s].label}
                              </option>
                            ))}
                          </select>
                        </label>

                        <label className="flex items-center justify-between gap-2 text-[11px] text-[#9EA6B2]">
                          <span>Score</span>
                          <select
                            aria-label="Personal score"
                            value={game.personalScore != null ? String(game.personalScore) : ''}
                            onChange={(e) => {
                              const v = e.target.value;
                              void onUpdateGameExtras(game.id, {
                                personalScore: v === '' ? null : Number(v),
                              });
                            }}
                            className="h-7 bg-[#090B0E] border border-white/[0.1] rounded-md px-2 text-[11px] font-num font-semibold text-[#F2F5F8] cursor-pointer focus:outline-none focus:border-[#3B93FF]"
                          >
                            <option value="">Score —</option>
                            {SCORE_OPTIONS.map((val) => (
                              <option key={val} value={String(val)}>
                                {formatNumber(val, val % 1 === 0 ? 0 : 1)} / 10
                              </option>
                            ))}
                          </select>
                        </label>
                      </div>

                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setMenuOpen(false);
                          onEdit(game);
                        }}
                        className="w-full flex items-center gap-2 px-3 py-1.5 text-left text-xs text-[#D8DEE6] hover:bg-[#1F252F] hover:text-white cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5 text-[#9EA6B2]" />
                        Edit game
                      </button>

                      {onCompleteInfo && (
                        <button
                          type="button"
                          role="menuitem"
                          disabled={completingInfo}
                          onClick={() => {
                            setMenuOpen(false);
                            onCompleteInfo(game);
                          }}
                          className="w-full flex items-center gap-2 px-3 py-1.5 text-left text-xs text-[#D8DEE6] hover:bg-[#1F252F] hover:text-white cursor-pointer disabled:opacity-50"
                        >
                          {completingInfo ? (
                            <Loader2 className="w-3.5 h-3.5 text-[#78B9FF] animate-spin" />
                          ) : (
                            <RefreshCw className="w-3.5 h-3.5 text-[#78B9FF]" />
                          )}
                          {completingInfo ? 'Completing...' : 'Complete info'}
                        </button>
                      )}
                      <button
                        type="button"
                        role="menuitem"
                        onClick={handleCopySummary}
                        className="w-full flex items-center gap-2 px-3 py-1.5 text-left text-xs text-[#D8DEE6] hover:bg-[#1F252F] hover:text-white cursor-pointer"
                      >
                        <Copy className="w-3.5 h-3.5 text-[#9EA6B2]" />
                        Copy summary
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setMenuOpen(false);
                          onDuplicate(game);
                        }}
                        className="w-full flex items-center gap-2 px-3 py-1.5 text-left text-xs text-[#D8DEE6] hover:bg-[#1F252F] hover:text-white cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5 text-[#9EA6B2]" />
                        Duplicate
                      </button>
                      <div className="my-1 border-t border-white/[0.07]" />
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setMenuOpen(false);
                          onDelete(game);
                        }}
                        className="w-full flex items-center gap-2 px-3 py-1.5 text-left text-xs text-[#D96B6B] hover:bg-[#D96B6B]/10 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Delete game
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Tabs & Content */}
      <div className="max-w-[1160px] mx-auto space-y-4">
        <div
          role="tablist"
          aria-label="Game details sections"
          className="flex items-center gap-4 border-b border-white/[0.08] overflow-x-auto"
        >
          {(
            [
              { id: 'overview', label: 'Overview', count: 0 },
              { id: 'sessions', label: 'Sessions', count: sortedExps.length },
              { id: 'dlcs', label: 'DLCs', count: dlcs.length },
              { id: 'diary', label: 'Diary', count: sortedDiary.length },
              { id: 'links', label: 'Links', count: links.length },
            ] as const
          ).map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setTab(item.id)}
                className={`relative pb-2 text-xs font-medium whitespace-nowrap transition-colors cursor-pointer inline-flex items-center gap-1.5 ${
                  active ? 'text-[#F0F2F4]' : 'text-[#6E7681] hover:text-[#9CA3AC]'
                }`}
              >
                <span>{item.label}</span>
                {item.count > 0 && (
                  <span className="text-[10px] font-num text-[#6E7681]">
                    {formatNumber(item.count)}
                  </span>
                )}
                {active && (
                  <span className="absolute left-0 right-0 bottom-0 h-[1.5px] bg-[#3B93FF]" />
                )}
              </button>
            );
          })}
        </div>

        {/* Overview Tab */}
        {tab === 'overview' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-8 space-y-3">
              {/* Personal Notes */}
              <section className="border border-white/[0.08] rounded-md bg-[#111419] p-3">
                {editingNotes ? (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <h2 className="text-[11px] font-semibold text-[#F0F2F4]">
                        Personal Notes
                      </h2>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setDraftNotes(game.notes || '');
                            setEditingNotes(false);
                          }}
                          className="text-[11px] text-[#9CA3AC] hover:text-[#F0F2F4] cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={savingNotes}
                          onClick={() => void handleSaveNotes()}
                          className="px-2.5 py-0.5 rounded text-[11px] font-semibold btn-primary cursor-pointer disabled:opacity-50"
                        >
                          {savingNotes ? 'Saving...' : 'Save'}
                        </button>
                      </div>
                    </div>
                    <textarea
                      rows={4}
                      autoFocus
                      value={draftNotes}
                      onChange={(e) => setDraftNotes(e.target.value)}
                      onKeyDown={(e) => {
                        if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && !savingNotes) {
                          e.preventDefault();
                          void handleSaveNotes();
                        } else if (e.key === 'Escape') {
                          e.preventDefault();
                          setDraftNotes(game.notes || '');
                          setEditingNotes(false);
                        }
                      }}
                      placeholder="Thoughts, favorite moments, build notes..."
                      className="w-full bg-[#090B0E] border border-white/[0.08] rounded px-2.5 py-2 text-xs text-[#F0F2F4] placeholder-[#6E7681] leading-5 focus:outline-none focus:border-[#3B93FF] resize-y"
                    />
                    <div className="text-[10px] text-[#6E7681]">
                      Ctrl+Enter to save · Esc to cancel
                    </div>
                  </div>
                ) : game.notes ? (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="text-[11px] font-semibold text-[#F0F2F4]">
                        Personal Notes
                      </h2>
                      <button
                        type="button"
                        onClick={() => setEditingNotes(true)}
                        className="text-[11px] text-[#9CA3AC] hover:text-[#F0F2F4] cursor-pointer"
                      >
                        Edit
                      </button>
                    </div>
                    <p className="text-xs text-[#D1D5DB] leading-5 whitespace-pre-wrap max-w-[72ch]">
                      {game.notes}
                    </p>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setEditingNotes(true)}
                    className="w-full text-left text-xs text-[#6E7681] hover:text-[#9CA3AC] transition-colors cursor-pointer"
                  >
                    + Add personal note...
                  </button>
                )}
              </section>

              {/* Recent Sessions */}
              <section className="space-y-1.5">
                <div className="flex items-center justify-between px-0.5">
                  <h2 className="text-xs font-semibold text-[#F0F2F4]">Recent Sessions</h2>
                  {sortedExps.length > 3 && (
                    <button
                      type="button"
                      onClick={() => setTab('sessions')}
                      className="text-[11px] text-[#9CA3AC] hover:text-[#F0F2F4] cursor-pointer"
                    >
                      View all ({sortedExps.length})
                    </button>
                  )}
                </div>

                {sortedExps.length === 0 ? (
                  <div className="px-3 py-2.5 border border-white/[0.08] rounded-md bg-[#111419] flex items-center justify-between gap-2">
                    <span className="text-xs text-[#6E7681]">No sessions logged yet.</span>
                    <button
                      type="button"
                      onClick={() => onLogSession(game)}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium bg-[#171B22] hover:bg-[#1F252F] text-[#F0F2F4] cursor-pointer"
                    >
                      <Plus className="w-3 h-3" />
                      Log
                    </button>
                  </div>
                ) : (
                  <div className="border border-white/[0.08] rounded-md bg-[#111419] divide-y divide-white/[0.06]">
                    {sortedExps.slice(0, 3).map((exp) => (
                      <SessionRow
                        key={exp.id}
                        exp={exp}
                        onEdit={() => onEditSession(game, exp)}
                        onDelete={onDeleteSession}
                      />
                    ))}
                  </div>
                )}
              </section>

              {/* DLC & Diary Highlights (only when populated) */}
              {(dlcs.length > 0 || sortedDiary.length > 0) && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {dlcs.length > 0 && (
                    <section className="border border-white/[0.08] rounded-md bg-[#111419] p-3 space-y-1.5">
                      <div className="flex items-center justify-between">
                        <h3 className="text-[11px] font-semibold text-[#F0F2F4]">
                          DLCs &amp; Expansions
                        </h3>
                        <button
                          type="button"
                          onClick={() => setTab('dlcs')}
                          className="text-[11px] text-[#9CA3AC] hover:text-[#F0F2F4] cursor-pointer"
                        >
                          Manage ({dlcs.length})
                        </button>
                      </div>
                      <div className="divide-y divide-white/[0.05]">
                        {dlcs.slice(0, 3).map((d) => (
                          <div
                            key={d.id}
                            className="py-1 flex items-center justify-between gap-2 text-xs"
                          >
                            <span className="text-[#D1D5DB] truncate">{d.title}</span>
                            <span
                              className={`text-[11px] shrink-0 ${STATUS_META[d.status].textClass}`}
                            >
                              {STATUS_META[d.status].label}
                            </span>
                          </div>
                        ))}
                      </div>
                    </section>
                  )}

                  {sortedDiary.length > 0 && (
                    <section className="border border-white/[0.08] rounded-md bg-[#111419] p-3 space-y-1.5">
                      <div className="flex items-center justify-between">
                        <h3 className="text-[11px] font-semibold text-[#F0F2F4]">
                          Latest Diary
                        </h3>
                        <button
                          type="button"
                          onClick={() => setTab('diary')}
                          className="text-[11px] text-[#9CA3AC] hover:text-[#F0F2F4] cursor-pointer"
                        >
                          Open ({sortedDiary.length})
                        </button>
                      </div>
                      <div className="space-y-0.5">
                        <div className="text-[11px] text-[#6E7681] font-num">
                          {formatDate(sortedDiary[0].date)}
                          {sortedDiary[0].label ? ` · ${sortedDiary[0].label}` : ''}
                        </div>
                        <p className="text-xs text-[#D1D5DB] leading-5 line-clamp-2">
                          {sortedDiary[0].content}
                        </p>
                      </div>
                    </section>
                  )}
                </div>
              )}

              {(game.tags?.length || 0) > 0 && (
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-[#6E7681] px-0.5">
                  <span className="text-[#9CA3AC] font-medium">Tags</span>
                  <span>{(game.tags || []).join('  ·  ')}</span>
                </div>
              )}
            </div>

            {/* Compact Right Rail */}
            <aside className="lg:col-span-4 space-y-3">
              <div className="border border-white/[0.08] rounded-md bg-[#111419] p-3 space-y-2">
                <div className="flex items-center justify-between pb-1.5 border-b border-white/[0.06]">
                  <h2 className="text-[11px] font-semibold text-[#F0F2F4]">
                    Catalog Details
                  </h2>
                  <button
                    type="button"
                    onClick={() => onEdit(game)}
                    className="text-[11px] text-[#6E7681] hover:text-[#F0F2F4] cursor-pointer"
                  >
                    Edit
                  </button>
                </div>

                {catalogRows.length > 0 ? (
                  <div className="divide-y divide-white/[0.04]">
                    {catalogRows.map((row) => (
                      <DetailRow
                        key={row.label}
                        label={row.label}
                        value={row.value}
                        onClick={row.onClick}
                      />
                    ))}
                  </div>
                ) : (
                  <p className="text-[11px] text-[#6E7681]">
                    No extra metadata recorded.
                  </p>
                )}

                <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-white/[0.06] text-[10px] text-[#6E7681] font-num">
                  <span>Added {formatDate(game.createdAt) || '—'}</span>
                  <span>Updated {timeAgo(game.updatedAt) || '—'}</span>
                </div>
              </div>

              {hasTimeEstimates && game.timeEstimate && (
                <div className="border border-white/[0.08] rounded-md bg-[#111419] p-3 space-y-2">
                  <h2 className="text-[11px] font-semibold text-[#F0F2F4] pb-1 border-b border-white/[0.06]">
                    Time Estimates
                  </h2>
                  <div className="divide-y divide-white/[0.04]">
                    {game.timeEstimate.mainHours != null && (
                      <DetailRow
                        label="Main Story"
                        value={`${formatNumber(game.timeEstimate.mainHours, 1)}h`}
                      />
                    )}
                    {game.timeEstimate.extrasHours != null && (
                      <DetailRow
                        label="Main + Extras"
                        value={`${formatNumber(game.timeEstimate.extrasHours, 1)}h`}
                      />
                    )}
                    {game.timeEstimate.completionistHours != null && (
                      <DetailRow
                        label="100%"
                        value={`${formatNumber(game.timeEstimate.completionistHours, 1)}h`}
                      />
                    )}
                  </div>
                  {(() => {
                    const target =
                      game.timeEstimate.mainHours ||
                      game.timeEstimate.extrasHours ||
                      game.timeEstimate.completionistHours ||
                      0;
                    if (!target) return null;
                    const pct = Math.min(100, Math.round((totalHours / target) * 100));
                    return (
                      <div className="space-y-1 pt-0.5">
                        <div className="flex justify-between text-[10px] text-[#6E7681] font-num">
                          <span>Progress vs est.</span>
                          <span className="text-[#D1D5DB]">{pct}%</span>
                        </div>
                        <div className="h-1 rounded-full bg-[#090B0E] overflow-hidden">
                          <div
                            className="h-full rounded-full bg-[#3B93FF] transition-all duration-200"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })()}
                </div>
              )}

              {hasPreservation && (
                <div className="border border-white/[0.08] rounded-md bg-[#111419] p-3 space-y-1.5">
                  <h2 className="text-[11px] font-semibold text-[#F0F2F4] inline-flex items-center gap-1.5 pb-1 border-b border-white/[0.06] w-full">
                    <FolderArchive className="w-3 h-3 text-[#9CA3AC]" />
                    Preservation
                  </h2>
                  <div className="divide-y divide-white/[0.04]">
                    {preservation?.storageLocation && (
                      <DetailRow label="Location" value={preservation.storageLocation} />
                    )}
                    {preservation?.condition && (
                      <DetailRow label="Condition" value={preservation.condition} />
                    )}
                    {preservation?.archiveVersion && (
                      <DetailRow label="Version" value={preservation.archiveVersion} />
                    )}
                    {preservation?.serialCode && (
                      <DetailRow label="Serial / ID" value={preservation.serialCode} />
                    )}
                    <DetailRow
                      label="Backup"
                      value={preservation?.verifiedBackup ? 'Verified' : 'Unverified'}
                    />
                  </div>
                </div>
              )}

              {customLists.length > 0 && (
                <div className="border border-white/[0.08] rounded-md bg-[#111419] p-3 space-y-2">
                  <div className="flex items-center justify-between pb-1 border-b border-white/[0.06]">
                    <h2 className="text-[11px] font-semibold text-[#F0F2F4]">
                      Collections
                    </h2>
                    <span className="text-[10px] font-num text-[#6E7681]">
                      {customLists.filter((lst) => lst.gameIds.includes(game.id)).length} of{' '}
                      {customLists.length}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {customLists.map((lst) => {
                      const inList = lst.gameIds.includes(game.id);
                      return (
                        <button
                          key={lst.id}
                          type="button"
                          aria-pressed={inList}
                          onClick={() => onToggleListMembership(lst.id, game.id)}
                          className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] border transition-colors cursor-pointer btn-press ${
                            inList
                              ? 'bg-[#1F252F] border-[#3B93FF]/40 text-[#F0F2F4]'
                              : 'bg-[#090B0E] border-white/[0.08] text-[#9CA3AC] hover:text-[#F0F2F4] hover:border-white/[0.16]'
                          }`}
                        >
                          {inList && <Check className="w-3 h-3 text-[#78B9FF] shrink-0" />}
                          <span className="truncate max-w-[160px]">{lst.name}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </aside>
          </div>
        )}

        {/* Sessions Tab */}
        {tab === 'sessions' && (
          <div className="space-y-3 max-w-4xl">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs text-[#9CA3AC] font-num">
                <span className="text-[#F0F2F4] font-semibold">
                  {formatNumber(totalHours, 1)}h
                </span>{' '}
                · {formatNumber(sortedExps.length)}{' '}
                {sortedExps.length === 1 ? 'session' : 'sessions'}
              </p>
              <button
                type="button"
                onClick={() => onLogSession(game)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs font-semibold btn-primary cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Log Session
              </button>
            </div>

            {sortedExps.length === 0 ? (
              <div className="border border-white/[0.08] rounded-md bg-[#111419] py-8 text-center text-xs text-[#6E7681]">
                No sessions logged yet.
              </div>
            ) : (
              <div className="border border-white/[0.08] rounded-md bg-[#111419] divide-y divide-white/[0.06]">
                {sortedExps.map((exp) => (
                  <SessionRow
                    key={exp.id}
                    exp={exp}
                    onEdit={() => onEditSession(game, exp)}
                    onDelete={onDeleteSession}
                  />
                ))}
              </div>
            )}
          </div>
        )}

        {/* DLCs Tab */}
        {tab === 'dlcs' && (
          <div className="space-y-3 max-w-4xl">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-xs font-semibold text-[#F0F2F4]">
                DLCs &amp; Expansions
              </h2>
              {!dlcFormOpen && (
                <button
                  type="button"
                  onClick={openNewDlc}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs font-semibold btn-primary cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add DLC
                </button>
              )}
            </div>

            {!dlcFormOpen && suggestedDlcsForGame.length > 0 && (
              <div className="border border-white/[0.08] rounded-md bg-[#111419]/80 px-3 py-2.5 space-y-2">
                <div className="text-[11px] font-medium text-[#9CA3AC]">
                  Suggested DLCs for {game.title}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {suggestedDlcsForGame.map((entry) => (
                    <button
                      key={`${entry.parentGame}|${entry.title}|${entry.releaseYear}`}
                      type="button"
                      onClick={() => void handleQuickAddSuggestedDlc(entry)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-[#171B22] hover:bg-[#1F252F] border border-white/[0.08] hover:border-[#3B93FF]/50 text-[11px] text-[#F0F2F4] transition-colors cursor-pointer"
                    >
                      <Plus className="w-3 h-3 text-[#78B9FF]" />
                      <span>{entry.title}</span>
                      <span className="text-[#6E7681] font-num">
                        {entry.type} · {entry.releaseYear}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {dlcFormOpen && (
              <form
                onSubmit={(e) => void handleSaveDlc(e)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    e.preventDefault();
                    setDlcFormOpen(false);
                    setEditingDlcId(null);
                  } else if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                    e.preventDefault();
                    e.currentTarget.requestSubmit();
                  }
                }}
                className="border border-white/[0.1] rounded-md bg-[#111419] p-3.5 space-y-3"
              >
                <div className="text-xs font-semibold text-[#F0F2F4]">
                  {editingDlcId ? 'Edit DLC' : 'New DLC'}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div className="sm:col-span-2 relative">
                    <label className="block text-[10px] text-[#9CA3AC] mb-1">Title *</label>
                    <input
                      type="text"
                      required
                      autoFocus
                      value={dlcTitle}
                      onChange={(e) => setDlcTitle(e.target.value)}
                      placeholder="e.g. Shadow of the Erdtree"
                      className="w-full bg-[#090B0E] border border-white/[0.08] rounded px-2.5 py-1.5 text-xs text-[#F0F2F4] placeholder-[#6E7681] focus:outline-none focus:border-[#3B93FF]"
                    />
                    {dlcAutocompleteMatches.length > 0 && (
                      <div className="mt-1.5 border border-white/[0.08] rounded bg-[#0B0D11] divide-y divide-white/[0.05] overflow-hidden">
                        {dlcAutocompleteMatches.map((entry) => (
                          <button
                            key={`${entry.parentGame}|${entry.title}|${entry.releaseYear}`}
                            type="button"
                            onClick={() => {
                              setDlcTitle(entry.title);
                              setDlcType(entry.type);
                              setDlcYear(String(entry.releaseYear));
                            }}
                            className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 text-left text-[11px] hover:bg-[#171B22] transition-colors cursor-pointer"
                          >
                            <span className="text-[#F0F2F4] font-medium truncate">
                              {entry.title}
                              {entry.parentGame.trim().toLowerCase() !==
                                game.title.trim().toLowerCase() && (
                                <span className="ml-1.5 font-normal text-[#6E7681]">
                                  ({entry.parentGame})
                                </span>
                              )}
                            </span>
                            <span className="text-[#6E7681] font-num shrink-0">
                              {entry.type} · {entry.releaseYear}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                  <div>
                    <label className="block text-[10px] text-[#9CA3AC] mb-1">Type</label>
                    <select
                      value={dlcType}
                      onChange={(e) => setDlcType(e.target.value as DlcType)}
                      className="w-full bg-[#090B0E] border border-white/[0.08] rounded px-2.5 py-1.5 text-xs text-[#F0F2F4] focus:outline-none focus:border-[#3B93FF]"
                    >
                      {DLC_TYPES.map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  <div>
                    <label className="block text-[10px] text-[#9CA3AC] mb-1">Status</label>
                    <select
                      value={dlcStatus}
                      onChange={(e) => setDlcStatus(e.target.value as GameStatus)}
                      className="w-full bg-[#090B0E] border border-white/[0.08] rounded px-2.5 py-1.5 text-xs text-[#F0F2F4] focus:outline-none focus:border-[#3B93FF]"
                    >
                      {STATUS_ORDER.map((s) => (
                        <option key={s} value={s}>
                          {STATUS_META[s].label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] text-[#9CA3AC] mb-1">Hours</label>
                    <input
                      type="number"
                      min={0}
                      step={0.5}
                      value={dlcHours}
                      onChange={(e) => setDlcHours(e.target.value)}
                      placeholder="0"
                      className="w-full bg-[#090B0E] border border-white/[0.08] rounded px-2.5 py-1.5 text-xs font-num text-[#F0F2F4] placeholder-[#6E7681] focus:outline-none focus:border-[#3B93FF]"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-[#9CA3AC] mb-1">
                      Score (0–10)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={10}
                      step={0.5}
                      value={dlcScore}
                      onChange={(e) => setDlcScore(e.target.value)}
                      placeholder="—"
                      className="w-full bg-[#090B0E] border border-white/[0.08] rounded px-2.5 py-1.5 text-xs font-num text-[#F0F2F4] placeholder-[#6E7681] focus:outline-none focus:border-[#3B93FF]"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-[#9CA3AC] mb-1">Year</label>
                    <input
                      type="number"
                      min={1950}
                      max={2099}
                      value={dlcYear}
                      onChange={(e) => setDlcYear(e.target.value)}
                      placeholder="2024"
                      className="w-full bg-[#090B0E] border border-white/[0.08] rounded px-2.5 py-1.5 text-xs font-num text-[#F0F2F4] placeholder-[#6E7681] focus:outline-none focus:border-[#3B93FF]"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-[10px] text-[#9CA3AC] mb-1">Notes</label>
                  <textarea
                    rows={2}
                    value={dlcNotes}
                    onChange={(e) => setDlcNotes(e.target.value)}
                    placeholder="Optional notes..."
                    className="w-full bg-[#090B0E] border border-white/[0.08] rounded px-2.5 py-1.5 text-xs text-[#F0F2F4] placeholder-[#6E7681] focus:outline-none focus:border-[#3B93FF] resize-y"
                  />
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] text-[#6E7681]">
                    Ctrl+Enter to save · Esc to cancel
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setDlcFormOpen(false);
                        setEditingDlcId(null);
                      }}
                      className="px-3 py-1 rounded text-xs text-[#9CA3AC] hover:text-[#F0F2F4] hover:bg-[#1F252F] cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="px-3.5 py-1 rounded text-xs font-semibold btn-primary cursor-pointer"
                    >
                      {editingDlcId ? 'Save' : 'Add'}
                    </button>
                  </div>
                </div>
              </form>
            )}

            {dlcs.length === 0 ? (
              <div className="border border-white/[0.08] rounded-md bg-[#111419] py-8 text-center text-xs text-[#6E7681]">
                No DLCs or expansions added yet.
              </div>
            ) : (
              <div className="border border-white/[0.08] rounded-md bg-[#111419] divide-y divide-white/[0.06]">
                {dlcs.map((dlc) => (
                  <div
                    key={dlc.id}
                    className="flex items-start justify-between gap-3 px-3 py-2.5"
                  >
                    <div className="space-y-0.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs">
                        <span className="text-[#F0F2F4] font-medium">{dlc.title}</span>
                        <span className="text-[#6E7681]">· {dlc.type}</span>
                        <span className={STATUS_META[dlc.status].textClass}>
                          · {STATUS_META[dlc.status].label}
                        </span>
                        {dlc.releaseYear && (
                          <span className="text-[#6E7681] font-num">· {dlc.releaseYear}</span>
                        )}
                        {dlc.hours != null && (
                          <span className="text-[#9CA3AC] font-num">
                            · {formatNumber(dlc.hours, 1)}h
                          </span>
                        )}
                        {dlc.score != null && (
                          <span className="text-[#D1D5DB] font-num">
                            · {formatNumber(dlc.score, 1)}/10
                          </span>
                        )}
                      </div>
                      {dlc.notes && (
                        <p className="text-[11px] text-[#9CA3AC] leading-4">{dlc.notes}</p>
                      )}
                    </div>
                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEditDlc(dlc)}
                        title="Edit DLC"
                        aria-label="Edit DLC"
                        className="p-1 rounded text-[#6E7681] hover:text-[#F0F2F4] hover:bg-[#1F252F] cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteDlc(dlc.id)}
                        title="Delete DLC"
                        aria-label="Delete DLC"
                        className="p-1 rounded text-[#6E7681] hover:text-[#D96B6B] hover:bg-[#D96B6B]/10 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Diary & Notes Tab */}
        {tab === 'diary' && (
          <div className="space-y-4 max-w-3xl">
            <div className="border border-white/[0.08] rounded-md bg-[#111419] p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-xs font-semibold text-[#F0F2F4]">Summary Note</h2>
                {!editingNotes && (
                  <button
                    type="button"
                    onClick={() => setEditingNotes(true)}
                    className="text-[11px] text-[#9CA3AC] hover:text-[#F0F2F4] cursor-pointer"
                  >
                    {game.notes.trim() ? 'Edit' : 'Add'}
                  </button>
                )}
              </div>

              {editingNotes ? (
                <div className="space-y-2">
                  <textarea
                    rows={4}
                    autoFocus
                    value={draftNotes}
                    onChange={(e) => setDraftNotes(e.target.value)}
                    onKeyDown={(e) => {
                      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && !savingNotes) {
                        e.preventDefault();
                        void handleSaveNotes();
                      } else if (e.key === 'Escape') {
                        e.preventDefault();
                        setDraftNotes(game.notes || '');
                        setEditingNotes(false);
                      }
                    }}
                    placeholder="Personal impressions, endings, or archival summary..."
                    className="w-full bg-[#090B0E] border border-white/[0.08] rounded px-2.5 py-2 text-xs text-[#F0F2F4] placeholder-[#6E7681] leading-5 focus:outline-none focus:border-[#3B93FF]"
                  />
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] text-[#6E7681]">
                      Ctrl+Enter to save · Esc to cancel
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setDraftNotes(game.notes || '');
                          setEditingNotes(false);
                        }}
                        className="px-2.5 py-1 rounded text-xs text-[#9CA3AC] hover:text-[#F0F2F4] hover:bg-[#1F252F] cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={savingNotes}
                        onClick={() => void handleSaveNotes()}
                        className="px-3 py-1 rounded text-xs font-semibold btn-primary cursor-pointer disabled:opacity-60"
                      >
                        {savingNotes ? 'Saving...' : 'Save'}
                      </button>
                    </div>
                  </div>
                </div>
              ) : game.notes.trim() ? (
                <p className="text-xs text-[#D1D5DB] leading-5 whitespace-pre-wrap">
                  {game.notes}
                </p>
              ) : (
                <p className="text-xs text-[#6E7681]">No summary note added yet.</p>
              )}
            </div>

            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-xs font-semibold text-[#F0F2F4]">Timeline</h2>
                {!diaryFormOpen && (
                  <button
                    type="button"
                    onClick={openNewDiary}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs font-semibold btn-primary cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add Entry
                  </button>
                )}
              </div>

              {diaryFormOpen && (
                <form
                  onSubmit={(e) => void handleSaveDiary(e)}
                  className="border border-white/[0.1] rounded-md bg-[#111419] p-3.5 space-y-2.5"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <div>
                      <label className="block text-[10px] text-[#9CA3AC] mb-1">Date</label>
                      <input
                        type="date"
                        value={diaryDate}
                        onChange={(e) => setDiaryDate(e.target.value)}
                        className="w-full bg-[#090B0E] border border-white/[0.08] rounded px-2.5 py-1.5 text-xs font-num text-[#F0F2F4] focus:outline-none focus:border-[#3B93FF]"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-[10px] text-[#9CA3AC] mb-1">
                        Label (optional)
                      </label>
                      <input
                        type="text"
                        value={diaryLabel}
                        onChange={(e) => setDiaryLabel(e.target.value)}
                        placeholder="e.g. Act II, First Boss"
                        className="w-full bg-[#090B0E] border border-white/[0.08] rounded px-2.5 py-1.5 text-xs text-[#F0F2F4] placeholder-[#6E7681] focus:outline-none focus:border-[#3B93FF]"
                      />
                    </div>
                  </div>
                  <div>
                    <textarea
                      rows={3}
                      required
                      autoFocus
                      value={diaryContent}
                      onChange={(e) => setDiaryContent(e.target.value)}
                      onKeyDown={(e) => {
                        if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                          e.preventDefault();
                          e.currentTarget.form?.requestSubmit();
                        } else if (e.key === 'Escape') {
                          e.preventDefault();
                          setDiaryFormOpen(false);
                          setEditingDiaryId(null);
                        }
                      }}
                      placeholder="Write a checkpoint note or memory..."
                      className="w-full bg-[#090B0E] border border-white/[0.08] rounded px-2.5 py-2 text-xs text-[#F0F2F4] placeholder-[#6E7681] leading-5 focus:outline-none focus:border-[#3B93FF] resize-y"
                    />
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] text-[#6E7681]">
                      Ctrl+Enter to save · Esc to cancel
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setDiaryFormOpen(false);
                          setEditingDiaryId(null);
                        }}
                        className="px-3 py-1 rounded text-xs text-[#9CA3AC] hover:text-[#F0F2F4] hover:bg-[#1F252F] cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        className="px-3.5 py-1 rounded text-xs font-semibold btn-primary cursor-pointer"
                      >
                        {editingDiaryId ? 'Save' : 'Add'}
                      </button>
                    </div>
                  </div>
                </form>
              )}

              {sortedDiary.length === 0 ? (
                <div className="border border-white/[0.08] rounded-md bg-[#111419] py-8 text-center text-xs text-[#6E7681]">
                  No timeline entries yet.
                </div>
              ) : (
                <div className="border border-white/[0.08] rounded-md bg-[#111419] divide-y divide-white/[0.06]">
                  {sortedDiary.map((entry) => (
                    <div
                      key={entry.id}
                      className="flex items-start justify-between gap-3 px-3 py-2.5"
                    >
                      <div className="space-y-0.5 min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                          <span className="font-num text-[#9CA3AC]">
                            {formatDate(entry.date || entry.createdAt)}
                          </span>
                          {entry.label && (
                            <span className="text-[#F0F2F4] font-medium">
                              · {entry.label}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-[#D1D5DB] leading-5 whitespace-pre-wrap">
                          {entry.content}
                        </p>
                      </div>
                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => openEditDiary(entry)}
                          title="Edit entry"
                          aria-label="Edit entry"
                          className="p-1 rounded text-[#6E7681] hover:text-[#F0F2F4] hover:bg-[#1F252F] cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteDiary(entry.id)}
                          title="Delete entry"
                          aria-label="Delete entry"
                          className="p-1 rounded text-[#6E7681] hover:text-[#D96B6B] hover:bg-[#D96B6B]/10 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Reference Links Tab */}
        {tab === 'links' && (
          <div className="border border-white/[0.08] rounded-md bg-[#111419] p-3.5 space-y-2.5 max-w-3xl">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-semibold text-[#F0F2F4]">Reference Links</h2>
              <button
                type="button"
                onClick={() => onEdit(game)}
                className="px-2.5 py-1 rounded text-[11px] font-medium bg-[#171B22] hover:bg-[#1F252F] text-[#F0F2F4] cursor-pointer"
              >
                Manage
              </button>
            </div>
            {links.length === 0 ? (
              <p className="py-6 text-center text-xs text-[#6E7681]">
                No reference links saved yet.
              </p>
            ) : (
              <div className="divide-y divide-white/[0.06]">
                {links.map((lk, idx) => (
                  <a
                    key={`${lk.safeUrl}-${idx}`}
                    href={lk.safeUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center justify-between gap-3 py-2 hover:bg-[#171B22]/60 px-2 -mx-2 rounded transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-[#F0F2F4] truncate">
                        {lk.label}
                      </div>
                      <div className="text-[10px] font-num text-[#6E7681] truncate">
                        {lk.safeUrl}
                      </div>
                    </div>
                    <ExternalLink className="w-3.5 h-3.5 text-[#6E7681] shrink-0" />
                  </a>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Related Games Shelf */}
        {relatedGames.length > 0 && (
          <section className="pt-3 border-t border-white/[0.08] space-y-2">
            <h2 className="text-xs font-semibold text-[#F0F2F4]">Related in Archive</h2>
            <div className="grid grid-cols-3 sm:grid-cols-6 gap-2.5 max-w-[780px]">
              {relatedGames.map((rg) => (
                <button
                  key={rg.id}
                  type="button"
                  onClick={() => onOpenGame(rg.id)}
                  className="group text-left cursor-pointer min-w-0"
                >
                  <div className="rounded overflow-hidden border border-white/[0.08] group-hover:border-white/25 transition-colors bg-[#111419]">
                    <CoverArt title={rg.title} src={rg.cover} className="w-full aspect-[2/3]" />
                  </div>
                  <div className="pt-1 text-[11px] font-medium text-[#F0F2F4] truncate">
                    {rg.title}
                  </div>
                  <div className="text-[10px] text-[#6E7681] truncate font-num">
                    {rg.releaseYear ? `${rg.releaseYear} · ` : ''}
                    {STATUS_META[rg.status].label}
                  </div>
                </button>
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}

const SessionRow = memo(function SessionRow({
  exp,
  onEdit,
  onDelete,
}: {
  exp: ExperienceRecord;
  onEdit: () => void;
  onDelete: (id: string) => void;
}) {
  return (
    <div className="flex items-start justify-between gap-3 px-3 py-2">
      <div className="space-y-0.5 min-w-0">
        <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs">
          <span className="text-[#F0F2F4] font-medium font-num">
            {formatDate(exp.startedAt || exp.createdAt)}
            {exp.finishedAt ? ` — ${formatDate(exp.finishedAt)}` : ''}
          </span>
          {exp.hours != null && (
            <span className="text-[#9CA3AC] font-num">
              · {formatNumber(exp.hours, 1)}h
            </span>
          )}
          {exp.isReplay && <span className="text-[#9CA3AC]">· Replay</span>}
          {exp.finishedAt && <span className="text-[#7AC491]">· Finished</span>}
        </div>
        {exp.notes && <p className="text-[11px] text-[#9CA3AC] leading-4">{exp.notes}</p>}
      </div>
      <div className="flex items-center gap-0.5 shrink-0">
        <button
          type="button"
          onClick={onEdit}
          title="Edit session"
          aria-label="Edit session"
          className="p-1 rounded text-[#6E7681] hover:text-[#F0F2F4] hover:bg-[#1F252F] transition-colors cursor-pointer"
        >
          <Edit3 className="w-3 h-3" />
        </button>
        <button
          type="button"
          onClick={() => onDelete(exp.id)}
          title="Delete session"
          aria-label="Delete session"
          className="p-1 rounded text-[#6E7681] hover:text-[#D96B6B] hover:bg-[#D96B6B]/10 transition-colors cursor-pointer"
        >
          <Trash2 className="w-3 h-3" />
        </button>
      </div>
    </div>
  );
});

const DetailRow = memo(function DetailRow({
  label,
  value,
  onClick,
}: {
  label: string;
  value: string;
  onClick?: () => void;
}) {
  return (
    <div className="flex items-baseline justify-between gap-2 py-1 text-[11px]">
      <span className="text-[#6E7681] shrink-0">{label}</span>
      {onClick ? (
        <button
          type="button"
          onClick={onClick}
          className="text-[#78B9FF] hover:underline text-right truncate cursor-pointer"
        >
          {value}
        </button>
      ) : (
        <span className="text-[#D1D5DB] text-right truncate font-num">{value}</span>
      )}
    </div>
  );
});
