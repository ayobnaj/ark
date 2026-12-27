import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Edit3,
  ExternalLink,
  FolderArchive,
  Image as ImageIcon,
  Map as MapIcon,
  Plus,
  Puzzle,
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
  onEditSession: (game: GameRecord, exp: ExperienceRecord) => void;
  onEdit: (game: GameRecord) => void;
  onDuplicate: (game: GameRecord) => void;
  onDelete: (game: GameRecord) => void;
  onDeleteSession: (expId: string) => void;
  onUpdateNotes: (gameId: string, notes: string) => Promise<void>;
  onUpdateGameExtras: (gameId: string, patch: Partial<GameRecord>) => Promise<void>;
  onFilterLibrary?: (filter: { query?: string; platform?: string }) => void;
  onCopySummary?: (summary: string) => void;
  timeEstimatesEnabled?: boolean;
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
  onEditSession,
  onEdit,
  onDuplicate,
  onDelete,
  onDeleteSession,
  onUpdateNotes,
  onUpdateGameExtras,
  onFilterLibrary,
  onCopySummary,
  timeEstimatesEnabled = false,
}: GameDetailViewProps) {
  const [tab, setTab] = useState<GameDetailTab>('overview');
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
    setTab('overview');
  }, [game.id]);

  useEffect(() => {
    setDraftNotes(game.notes || '');
  }, [game.notes]);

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

  const { prevGame, nextGame } = useMemo(() => {
    const ordered = [...allGames].sort((a, b) => a.title.localeCompare(b.title, 'en'));
    const idx = ordered.findIndex((g) => g.id === game.id);
    if (idx === -1 || ordered.length <= 1) return { prevGame: null, nextGame: null };
    return {
      prevGame: ordered[(idx - 1 + ordered.length) % ordered.length],
      nextGame: ordered[(idx + 1) % ordered.length],
    };
  }, [allGames, game.id]);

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
    return allGames
      .filter((other) => {
        if (other.id === game.id) return false;
        if (game.ipId && other.ipId === game.ipId) return true;
        if (
          game.developer &&
          other.developer &&
          other.developer.toLowerCase() === game.developer.toLowerCase()
        ) {
          return true;
        }
        return false;
      })
      .slice(0, 6);
  }, [allGames, game]);

  const costPerHour =
    game.pricePaid != null && game.pricePaid > 0 && totalHours > 0
      ? game.pricePaid / totalHours
      : null;

  const handleCopySummary = () => {
    const lines = [
      `${game.title}${game.releaseYear ? ` (${game.releaseYear})` : ''}`,
      `Status: ${STATUS_META[game.status].label}${game.completionType ? ` · ${game.completionType}` : ''}`,
      game.personalScore != null ? `Score: ${formatNumber(game.personalScore, 1)} / 10` : null,
      `Logged: ${formatNumber(totalHours, 1)}h across ${sortedExps.length} session(s)`,
      game.developer ? `Developer: ${game.developer}` : null,
      game.platforms.length ? `Platforms: ${game.platforms.join(', ')}` : null,
      game.region ? `Region: ${game.region}` : null,
      game.language ? `Language: ${game.language}` : null,
      ip ? `Franchise: ${ip.name}` : null,
      dlcs.length ? `DLCs: ${dlcs.map((d) => d.title).join(', ')}` : null,
      timeEstimatesEnabled && game.timeEstimate?.mainHours != null
        ? `Est. Main: ${formatNumber(game.timeEstimate.mainHours, 1)}h`
        : null,
    ].filter(Boolean);
    const text = lines.join('\n');
    if (onCopySummary) {
      onCopySummary(text);
    } else if (navigator.clipboard) {
      void navigator.clipboard.writeText(text);
    }
  };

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

  const statusMeta = STATUS_META[game.status];
  const heroBg = game.background || game.cover;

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
    const nextDlcs = dlcs.filter((d) => d.id !== id);
    await onUpdateGameExtras(game.id, { dlcs: nextDlcs });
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
    const nextDiary = (game.diary || []).filter((d) => d.id !== id);
    await onUpdateGameExtras(game.id, { diary: nextDiary });
  };

  return (
    <div className="animate-fade-up pb-10">
      {/* Atmospheric Hero */}
      <div className="relative overflow-hidden -mx-4 sm:-mx-5 -mt-4 px-4 sm:px-5 pt-3 pb-4 mb-4 border-b border-white/[0.08]">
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
        <div className="absolute inset-0 bg-gradient-to-t from-[#16181A] via-[#16181A]/85 to-[#16181A]/60" />

        <div className="relative max-w-[1200px] mx-auto">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div className="flex items-center gap-2 text-xs text-[#6E7681]">
              <button
                type="button"
                onClick={onBack}
                className="inline-flex items-center gap-1.5 text-[#9CA3AC] hover:text-[#F0F2F4] transition-colors cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Library
              </button>
              <span aria-hidden="true">/</span>
              <span className="text-[#F0F2F4] truncate max-w-[240px]">{game.title}</span>
            </div>
            <div className="flex items-center gap-3">
              {ip && (
                <button
                  type="button"
                  onClick={() => onOpenIp(ip.id)}
                  className="text-xs text-[#9CA3AC] hover:text-[#F0F2F4] transition-colors cursor-pointer"
                >
                  Franchise: {ip.name}
                </button>
              )}
              {(prevGame || nextGame) && (
                <div className="flex items-center gap-1 border-l border-white/[0.1] pl-3">
                  <button
                    type="button"
                    disabled={!prevGame}
                    onClick={() => prevGame && onOpenGame(prevGame.id)}
                    title={prevGame ? `Previous: ${prevGame.title} ([)` : undefined}
                    aria-label="Previous game"
                    className="p-1 rounded text-[#9CA3AC] hover:text-[#F0F2F4] hover:bg-[#24282C] disabled:opacity-30 cursor-pointer"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={!nextGame}
                    onClick={() => nextGame && onOpenGame(nextGame.id)}
                    title={nextGame ? `Next: ${nextGame.title} (])` : undefined}
                    aria-label="Next game"
                    className="p-1 rounded text-[#9CA3AC] hover:text-[#F0F2F4] hover:bg-[#24282C] disabled:opacity-30 cursor-pointer"
                  >
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-3.5 items-start sm:items-end">
            <CoverArt
              title={game.title}
              src={game.cover}
              className="w-[84px] sm:w-[98px] aspect-[2/3] rounded-md border border-white/[0.08] shrink-0"
              placeholderTextClass="text-xl"
            />

            <div className="flex-1 min-w-0 space-y-1.5">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className={`font-medium ${statusMeta.textClass}`}>
                  {statusMeta.label}
                </span>
                {game.completionType && (
                  <>
                    <span className="text-[#6E7681]" aria-hidden="true">·</span>
                    <span className="text-[#D1D5DB]">{game.completionType}</span>
                  </>
                )}
                {game.releaseYear && (
                  <>
                    <span className="text-[#6E7681]" aria-hidden="true">·</span>
                    <span className="text-[#9CA3AC] font-num">{game.releaseYear}</span>
                  </>
                )}
                {game.edition && (
                  <>
                    <span className="text-[#6E7681]" aria-hidden="true">·</span>
                    <span className="text-[#9CA3AC]">{game.edition}</span>
                  </>
                )}
              </div>

              <h1 className="text-xl sm:text-2xl font-bold text-[#F0F2F4] tracking-tight break-words">
                {game.title}
              </h1>

              {(game.developer || game.platforms.length > 0 || game.genres.length > 0) && (
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#9CA3AC]">
                  {game.developer && <span>{game.developer}</span>}
                  {game.developer && (game.platforms.length > 0 || game.genres.length > 0) && (
                    <span className="text-[#6E7681]" aria-hidden="true">·</span>
                  )}
                  {game.platforms.length > 0 && <span>{game.platforms.join(', ')}</span>}
                  {game.platforms.length > 0 && game.genres.length > 0 && (
                    <span className="text-[#6E7681]" aria-hidden="true">·</span>
                  )}
                  {game.genres.length > 0 && <span>{game.genres.join(', ')}</span>}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-4 pt-1 text-xs text-[#9CA3AC]">
                <label className="inline-flex items-center gap-1.5">
                  <span>Status</span>
                  <select
                    value={game.status}
                    onChange={(e) =>
                      void onUpdateGameExtras(game.id, {
                        status: e.target.value as GameStatus,
                      })
                    }
                    className={`bg-[#1D2023] border border-white/[0.08] rounded px-2 py-0.5 text-xs font-medium cursor-pointer focus:outline-none focus:border-[#5B9BF0] ${statusMeta.textClass}`}
                  >
                    {STATUS_ORDER.map((s) => (
                      <option key={s} value={s} className="text-[#F0F2F4] bg-[#1D2023]">
                        {STATUS_META[s].label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="inline-flex items-center gap-1.5">
                  <span>Score</span>
                  <select
                    value={game.personalScore != null ? String(game.personalScore) : ''}
                    onChange={(e) => {
                      const v = e.target.value;
                      void onUpdateGameExtras(game.id, {
                        personalScore: v === '' ? null : Number(v),
                      });
                    }}
                    className="bg-[#1D2023] border border-white/[0.08] rounded px-2 py-0.5 text-xs font-num font-semibold text-[#F0F2F4] cursor-pointer focus:outline-none focus:border-[#5B9BF0]"
                  >
                    <option value="">—</option>
                    {[10, 9.5, 9, 8.5, 8, 7.5, 7, 6.5, 6, 5.5, 5, 4, 3, 2, 1, 0].map(
                      (val) => (
                        <option key={val} value={String(val)}>
                          {formatNumber(val, val % 1 === 0 ? 0 : 1)} / 10
                        </option>
                      )
                    )}
                  </select>
                </label>
                <span>
                  Logged{' '}
                  <strong className="font-num text-[#F0F2F4] font-semibold">
                    {formatNumber(totalHours, 1)}h
                  </strong>
                </span>
                <span>
                  Sessions{' '}
                  <strong className="font-num text-[#F0F2F4] font-semibold">
                    {formatNumber(sortedExps.length)}
                  </strong>
                </span>
                {dlcs.length > 0 && (
                  <span>
                    DLCs{' '}
                    <strong className="font-num text-[#F0F2F4] font-semibold">
                      {formatNumber(dlcs.length)}
                    </strong>
                  </span>
                )}
                {game.format && (
                  <span>
                    Format{' '}
                    <strong className="text-[#F0F2F4] font-medium">{game.format}</strong>
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onLogSession(game)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold btn-primary cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Log Session
                  </button>
                  {onQuickLogHour && (
                    <button
                      type="button"
                      onClick={() => onQuickLogHour(game)}
                      title="Quick log a 1-hour session for today"
                      className="px-2.5 py-1.5 rounded-md text-xs font-num font-semibold bg-[#24282C] hover:bg-[#2C3036] text-[#F0F2F4] border border-white/[0.08] transition-colors cursor-pointer"
                    >
                      +1h
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onToggleFavorite(game)}
                    title={game.isFavorite ? 'Remove from Favorites' : 'Add to Favorites'}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium border transition-colors cursor-pointer ${
                      game.isFavorite
                        ? 'bg-[#2C3036] border-[#E3B864]/40 text-[#E3B864]'
                        : 'bg-[#24282C] hover:bg-[#2C3036] border-white/[0.08] text-[#D1D5DB]'
                    }`}
                  >
                    <Star className={`w-3.5 h-3.5 ${game.isFavorite ? 'fill-[#E3B864]' : ''}`} />
                    {game.isFavorite ? 'Favorited' : 'Favorite'}
                  </button>
                  <button
                    type="button"
                    onClick={() => onEdit(game)}
                    className="px-3 py-1.5 rounded-md text-xs font-medium bg-[#24282C] hover:bg-[#2C3036] text-[#F0F2F4] border border-white/[0.08] transition-colors cursor-pointer"
                  >
                    Edit
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-0.5">
                  <button
                    type="button"
                    onClick={handleCopySummary}
                    title="Copy plain-text summary"
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium text-[#9CA3AC] hover:text-[#F0F2F4] hover:bg-[#24282C] transition-colors cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    Copy
                  </button>
                  <button
                    type="button"
                    onClick={() => onDuplicate(game)}
                    className="px-2.5 py-1.5 rounded-md text-xs font-medium text-[#9CA3AC] hover:text-[#F0F2F4] hover:bg-[#24282C] transition-colors cursor-pointer"
                  >
                    Duplicate
                  </button>
                  <button
                    type="button"
                    onClick={() => onDelete(game)}
                    className="px-2.5 py-1.5 rounded-md text-xs font-medium text-[#D96B6B] hover:bg-[#D96B6B]/10 transition-colors cursor-pointer"
                  >
                    Delete
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="max-w-[1200px] mx-auto space-y-5">
        <div className="flex items-center gap-5 border-b border-white/[0.08] overflow-x-auto">
          {(
            [
              { id: 'overview', label: 'Overview' },
              { id: 'sessions', label: `Sessions (${formatNumber(sortedExps.length)})` },
              { id: 'dlcs', label: `DLCs (${formatNumber(dlcs.length)})` },
              { id: 'diary', label: `Diary (${formatNumber(sortedDiary.length)})` },
              { id: 'links', label: `Links (${formatNumber(links.length)})` },
              { id: 'extras', label: 'Extras' },
            ] as const
          ).map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`relative pb-2.5 text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                  active ? 'text-[#F0F2F4]' : 'text-[#6E7681] hover:text-[#9CA3AC]'
                }`}
              >
                {item.label}
                {active && (
                  <span className="absolute left-0 right-0 bottom-0 h-[1.5px] bg-[#F0F2F4]" />
                )}
              </button>
            );
          })}
        </div>

        {/* Overview Tab */}
        {tab === 'overview' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            <div className="lg:col-span-2 space-y-4">
              {/* Personal Notes (inline editable) */}
              <section className="border border-white/[0.08] rounded-lg bg-[#1D2023] p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-white/[0.08]">
                  <h2 className="text-xs font-semibold text-[#F0F2F4]">Personal Notes</h2>
                  {!editingNotes ? (
                    <button
                      type="button"
                      onClick={() => setEditingNotes(true)}
                      className="text-xs text-[#9CA3AC] hover:text-[#F0F2F4] cursor-pointer"
                    >
                      {game.notes ? 'Edit' : 'Add Note'}
                    </button>
                  ) : (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setDraftNotes(game.notes || '');
                          setEditingNotes(false);
                        }}
                        className="text-xs text-[#9CA3AC] hover:text-[#F0F2F4] cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={savingNotes}
                        onClick={() => void handleSaveNotes()}
                        className="px-3 py-1 rounded text-xs font-semibold btn-primary cursor-pointer disabled:opacity-50"
                      >
                        {savingNotes ? 'Saving...' : 'Save'}
                      </button>
                    </div>
                  )}
                </div>
                {editingNotes ? (
                  <div className="space-y-1.5">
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
                      placeholder="Record thoughts, favorite moments, build notes, or completion impressions..."
                      className="w-full bg-[#16181A] border border-white/[0.08] rounded-md px-3 py-2 text-xs text-[#F0F2F4] placeholder-[#6E7681] leading-6 focus:outline-none focus:border-[#5B9BF0] resize-y"
                    />
                    <div className="text-[10px] text-[#6E7681]">
                      Ctrl+Enter to save · Esc to cancel
                    </div>
                  </div>
                ) : game.notes ? (
                  <p className="text-xs text-[#D1D5DB] leading-6 whitespace-pre-wrap max-w-[70ch]">
                    {game.notes}
                  </p>
                ) : (
                  <p className="text-xs text-[#6E7681]">
                    No notes recorded yet. Click Add Note to write your thoughts.
                  </p>
                )}
              </section>

              {/* Recent Sessions */}
              <section className="space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-[#F0F2F4]">Recent Sessions</h2>
                  {sortedExps.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setTab('sessions')}
                      className="text-xs text-[#9CA3AC] hover:text-[#F0F2F4] cursor-pointer"
                    >
                      View all ({sortedExps.length})
                    </button>
                  )}
                </div>

                {sortedExps.length === 0 ? (
                  <div className="py-5 border border-white/[0.08] rounded-lg text-center space-y-2 bg-[#1D2023]">
                    <p className="text-xs text-[#9CA3AC]">No sessions logged yet.</p>
                    <button
                      type="button"
                      onClick={() => onLogSession(game)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium bg-[#24282C] hover:bg-[#2C3036] text-[#F0F2F4] cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Log First Session
                    </button>
                  </div>
                ) : (
                  <div className="border border-white/[0.08] rounded-lg bg-[#1D2023] divide-y divide-white/[0.06]">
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

              {/* Quick DLC / Diary Highlights */}
              {(dlcs.length > 0 || sortedDiary.length > 0) && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {dlcs.length > 0 && (
                    <section className="border border-white/[0.08] rounded-lg bg-[#1D2023] p-4 space-y-2.5">
                      <div className="flex items-center justify-between">
                        <h3 className="text-xs font-semibold text-[#F0F2F4]">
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
                            className="py-1.5 flex items-center justify-between gap-2 text-xs"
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
                    <section className="border border-white/[0.08] rounded-lg bg-[#1D2023] p-4 space-y-2.5">
                      <div className="flex items-center justify-between">
                        <h3 className="text-xs font-semibold text-[#F0F2F4]">Latest Diary</h3>
                        <button
                          type="button"
                          onClick={() => setTab('diary')}
                          className="text-[11px] text-[#9CA3AC] hover:text-[#F0F2F4] cursor-pointer"
                        >
                          Open ({sortedDiary.length})
                        </button>
                      </div>
                      <div className="space-y-1">
                        <div className="text-[11px] text-[#6E7681] font-num">
                          {formatDate(sortedDiary[0].date)}
                          {sortedDiary[0].label ? ` · ${sortedDiary[0].label}` : ''}
                        </div>
                        <p className="text-xs text-[#D1D5DB] leading-5 line-clamp-3">
                          {sortedDiary[0].content}
                        </p>
                      </div>
                    </section>
                  )}
                </div>
              )}

              {(game.tags?.length || 0) > 0 && (
                <section className="space-y-2">
                  <h2 className="text-sm font-semibold text-[#F0F2F4]">Tags</h2>
                  <p className="text-xs text-[#9CA3AC] leading-6">
                    {(game.tags || []).join('  ·  ')}
                  </p>
                </section>
              )}

            </div>

            <aside className="space-y-4">
              <div className="border border-white/[0.08] rounded-lg bg-[#1D2023] p-3.5 space-y-2.5">
                <h2 className="text-xs font-semibold text-[#F0F2F4] pb-1.5 border-b border-white/[0.08]">
                  Catalog Details
                </h2>
                <div className="grid grid-cols-2 gap-x-3 gap-y-2 text-xs">
                  <div className="min-w-0">
                    <div className="text-[10px] text-[#6E7681]">Release Year</div>
                    <div className="text-[#D1D5DB] font-num truncate">
                      {game.releaseYear ? String(game.releaseYear) : '—'}
                    </div>
                  </div>
                  <div className="min-w-0">
                    <div className="text-[10px] text-[#6E7681]">Developer</div>
                    {game.developer && onFilterLibrary ? (
                      <button
                        type="button"
                        onClick={() => onFilterLibrary({ query: game.developer })}
                        title={`Show games by ${game.developer}`}
                        className="text-[#D1D5DB] hover:text-[#7AB0F5] hover:underline truncate block max-w-full text-left cursor-pointer"
                      >
                        {game.developer}
                      </button>
                    ) : (
                      <div className="text-[#D1D5DB] truncate">{game.developer || '—'}</div>
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="text-[10px] text-[#6E7681]">Publisher</div>
                    <div className="text-[#D1D5DB] truncate">{game.publisher || '—'}</div>
                  </div>
                  <div className="min-w-0">
                    <div className="text-[10px] text-[#6E7681]">Franchise</div>
                    {ip ? (
                      <button
                        type="button"
                        onClick={() => onOpenIp(ip.id)}
                        className="text-[#7AB0F5] hover:underline truncate block max-w-full text-left cursor-pointer"
                      >
                        {ip.name}
                      </button>
                    ) : (
                      <div className="text-[#D1D5DB]">—</div>
                    )}
                  </div>
                  <div className="min-w-0 col-span-2">
                    <div className="text-[10px] text-[#6E7681]">Platforms</div>
                    {game.platforms.length && onFilterLibrary ? (
                      <div className="text-[#D1D5DB] flex flex-wrap gap-x-1.5 gap-y-0.5">
                        {game.platforms.map((platform, idx) => (
                          <span key={platform} className="inline-flex items-center">
                            <button
                              type="button"
                              onClick={() => onFilterLibrary({ platform })}
                              title={`Filter library by ${platform}`}
                              className="hover:text-[#7AB0F5] hover:underline cursor-pointer"
                            >
                              {platform}
                            </button>
                            {idx < game.platforms.length - 1 && (
                              <span className="text-[#6E7681]">,</span>
                            )}
                          </span>
                        ))}
                      </div>
                    ) : (
                      <div className="text-[#D1D5DB] truncate">
                        {game.platforms.length ? game.platforms.join(', ') : '—'}
                      </div>
                    )}
                  </div>
                  <div className="min-w-0 col-span-2">
                    <div className="text-[10px] text-[#6E7681]">Genres</div>
                    {game.genres.length && onFilterLibrary ? (
                      <div className="text-[#D1D5DB] flex flex-wrap gap-x-1.5 gap-y-0.5">
                        {game.genres.map((genre, idx) => (
                          <span key={genre} className="inline-flex items-center">
                            <button
                              type="button"
                              onClick={() => onFilterLibrary({ query: genre })}
                              title={`Search library for ${genre}`}
                              className="hover:text-[#7AB0F5] hover:underline cursor-pointer"
                            >
                              {genre}
                            </button>
                            {idx < game.genres.length - 1 && (
                              <span className="text-[#6E7681]">,</span>
                            )}
                          </span>
                        ))}
                      </div>
                    ) : (
                      <div className="text-[#D1D5DB] truncate">
                        {game.genres.length ? game.genres.join(', ') : '—'}
                      </div>
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="text-[10px] text-[#6E7681]">Edition</div>
                    <div className="text-[#D1D5DB] truncate">{game.edition || '—'}</div>
                  </div>
                  <div className="min-w-0">
                    <div className="text-[10px] text-[#6E7681]">Format</div>
                    <div className="text-[#D1D5DB] truncate">{game.format || '—'}</div>
                  </div>
                  <div className="min-w-0">
                    <div className="text-[10px] text-[#6E7681]">Storefront</div>
                    <div className="text-[#D1D5DB] truncate">{game.storefront || '—'}</div>
                  </div>
                  <div className="min-w-0">
                    <div className="text-[10px] text-[#6E7681]">Completion</div>
                    <div className="text-[#D1D5DB] truncate">{game.completionType || '—'}</div>
                  </div>
                  {game.region && (
                    <div className="min-w-0">
                      <div className="text-[10px] text-[#6E7681]">Region</div>
                      <div className="text-[#D1D5DB] truncate">{game.region}</div>
                    </div>
                  )}
                  {game.language && (
                    <div className="min-w-0">
                      <div className="text-[10px] text-[#6E7681]">Language</div>
                      <div className="text-[#D1D5DB] truncate">{game.language}</div>
                    </div>
                  )}
                  <div className="min-w-0">
                    <div className="text-[10px] text-[#6E7681]">Acquired</div>
                    <div className="text-[#D1D5DB] font-num truncate">
                      {game.acquiredAt ? formatDate(game.acquiredAt) : '—'}
                    </div>
                  </div>
                  <div className="min-w-0">
                    <div className="text-[10px] text-[#6E7681]">Price Paid</div>
                    <div className="text-[#D1D5DB] font-num truncate">
                      {game.pricePaid != null ? formatCurrency(game.pricePaid) : '—'}
                    </div>
                  </div>
                  {costPerHour != null && (
                    <div className="min-w-0">
                      <div className="text-[10px] text-[#6E7681]">Value / Hour</div>
                      <div className="text-[#D1D5DB] font-num truncate">
                        {formatCurrency(costPerHour)} / h
                      </div>
                    </div>
                  )}
                  <div className="min-w-0">
                    <div className="text-[10px] text-[#6E7681]">Added</div>
                    <div className="text-[#D1D5DB] font-num truncate">
                      {formatDate(game.createdAt) || '—'}
                    </div>
                  </div>
                  <div className="min-w-0">
                    <div className="text-[10px] text-[#6E7681]">Updated</div>
                    <div className="text-[#D1D5DB] truncate">
                      {timeAgo(game.updatedAt) || '—'}
                    </div>
                  </div>
                </div>
              </div>

              {timeEstimatesEnabled && (
                <div className="border border-white/[0.08] rounded-lg bg-[#1D2023] p-4 space-y-2.5">
                  <div className="flex items-center justify-between pb-1.5 border-b border-white/[0.08]">
                    <h2 className="text-xs font-semibold text-[#F0F2F4]">Time Estimates</h2>
                    <button
                      type="button"
                      onClick={() => onEdit(game)}
                      className="text-[11px] text-[#6E7681] hover:text-[#F0F2F4] cursor-pointer"
                    >
                      Edit
                    </button>
                  </div>
                  {game.timeEstimate &&
                  (game.timeEstimate.mainHours != null ||
                    game.timeEstimate.extrasHours != null ||
                    game.timeEstimate.completionistHours != null) ? (
                    <div className="space-y-3">
                      <div className="space-y-2">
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
                      {(game.timeEstimate.mainHours ||
                        game.timeEstimate.extrasHours ||
                        game.timeEstimate.completionistHours) && (
                        (() => {
                          const target =
                            game.timeEstimate.mainHours ||
                            game.timeEstimate.extrasHours ||
                            game.timeEstimate.completionistHours ||
                            1;
                          const pct = Math.min(100, Math.round((totalHours / target) * 100));
                          return (
                            <div className="space-y-1 pt-1">
                              <div className="flex justify-between text-[11px] text-[#6E7681] font-num">
                                <span>Logged vs est.</span>
                                <span className="text-[#D1D5DB]">{pct}%</span>
                              </div>
                              <div className="h-1.5 rounded-full bg-[#16181A] overflow-hidden">
                                <div
                                  className="h-full rounded-full bg-[#5B9BF0] transition-all duration-200"
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                            </div>
                          );
                        })()
                      )}
                    </div>
                  ) : (
                    <p className="text-[11px] text-[#6E7681] leading-5">
                      No manual hour estimates recorded yet. Click Edit to add them under Catalog Details.
                    </p>
                  )}
                </div>
              )}

              <div className="border border-white/[0.08] rounded-lg bg-[#1D2023] p-4 space-y-2.5">
                <div className="flex items-center justify-between pb-1.5 border-b border-white/[0.08]">
                  <h2 className="text-xs font-semibold text-[#F0F2F4] inline-flex items-center gap-1.5">
                    <FolderArchive className="w-3.5 h-3.5 text-[#9CA3AC]" />
                    Preservation
                  </h2>
                  <button
                    type="button"
                    onClick={() => onEdit(game)}
                    className="text-[11px] text-[#6E7681] hover:text-[#F0F2F4] cursor-pointer"
                  >
                    Edit
                  </button>
                </div>
                {hasPreservation ? (
                  <>
                    <DetailRow
                      label="Location"
                      value={preservation?.storageLocation || '—'}
                    />
                    <DetailRow
                      label="Condition"
                      value={preservation?.condition || '—'}
                    />
                    <DetailRow
                      label="Version"
                      value={preservation?.archiveVersion || '—'}
                    />
                    <DetailRow
                      label="Serial / ID"
                      value={preservation?.serialCode || '—'}
                    />
                    <DetailRow
                      label="Backup"
                      value={preservation?.verifiedBackup ? 'Verified' : 'Unverified'}
                    />
                  </>
                ) : (
                  <p className="text-[11px] text-[#6E7681] leading-5">
                    No backup or physical preservation info recorded yet.
                  </p>
                )}
              </div>

              {customLists.length > 0 && (
                <div className="border border-white/[0.08] rounded-lg bg-[#1D2023] p-4 space-y-2">
                  <h2 className="text-xs font-semibold text-[#F0F2F4] pb-1.5 border-b border-white/[0.08]">
                    Custom Lists
                  </h2>
                  <div className="space-y-1">
                    {customLists.map((lst) => {
                      const inList = lst.gameIds.includes(game.id);
                      return (
                        <button
                          key={lst.id}
                          type="button"
                          onClick={() => onToggleListMembership(lst.id, game.id)}
                          className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md text-xs transition-colors cursor-pointer ${
                            inList
                              ? 'bg-[#2C3036] text-[#F0F2F4]'
                              : 'text-[#9CA3AC] hover:bg-[#24282C] hover:text-[#F0F2F4]'
                          }`}
                        >
                          <span className="truncate">{lst.name}</span>
                          {inList && <Check className="w-3.5 h-3.5 text-[#7AB0F5] shrink-0" />}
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
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-[#9CA3AC]">
                <span className="font-num text-[#F0F2F4]">{formatNumber(totalHours, 1)}h</span>{' '}
                across{' '}
                <span className="font-num text-[#F0F2F4]">
                  {formatNumber(sortedExps.length)}
                </span>{' '}
                sessions
              </p>
              <button
                type="button"
                onClick={() => onLogSession(game)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md text-xs font-semibold btn-primary cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Log Session
              </button>
            </div>

            {sortedExps.length === 0 ? (
              <div className="border border-white/[0.08] rounded-lg bg-[#1D2023] py-12 text-center text-xs text-[#6E7681]">
                No sessions logged for this title yet.
              </div>
            ) : (
              <div className="border border-white/[0.08] rounded-lg bg-[#1D2023] divide-y divide-white/[0.06]">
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

        {/* DLCs & Expansions Tab */}
        {tab === 'dlcs' && (
          <div className="space-y-4 max-w-4xl">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-[#F0F2F4]">DLCs & Expansions</h2>
                <p className="text-xs text-[#6E7681] mt-0.5">
                  Track expansions, season passes, and bonus editions tied to this title.
                </p>
              </div>
              {!dlcFormOpen && (
                <button
                  type="button"
                  onClick={openNewDlc}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md text-xs font-semibold btn-primary cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add DLC
                </button>
              )}
            </div>

            {dlcFormOpen && (
              <form
                onSubmit={(e) => void handleSaveDlc(e)}
                className="border border-white/[0.1] rounded-lg bg-[#1D2023] p-5 space-y-4"
              >
                <div className="text-xs font-semibold text-[#F0F2F4]">
                  {editingDlcId ? 'Edit DLC / Expansion' : 'New DLC / Expansion'}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] text-[#9CA3AC] mb-1">Title *</label>
                    <input
                      type="text"
                      required
                      value={dlcTitle}
                      onChange={(e) => setDlcTitle(e.target.value)}
                      placeholder="e.g. Shadow of the Erdtree"
                      className="w-full bg-[#16181A] border border-white/[0.08] rounded-md px-3 py-2 text-xs text-[#F0F2F4] placeholder-[#6E7681] focus:outline-none focus:border-[#5B9BF0]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-[#9CA3AC] mb-1">Type</label>
                    <select
                      value={dlcType}
                      onChange={(e) => setDlcType(e.target.value as DlcType)}
                      className="w-full bg-[#16181A] border border-white/[0.08] rounded-md px-3 py-2 text-xs text-[#F0F2F4] focus:outline-none focus:border-[#5B9BF0]"
                    >
                      {DLC_TYPES.map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div>
                    <label className="block text-[11px] text-[#9CA3AC] mb-1">Status</label>
                    <select
                      value={dlcStatus}
                      onChange={(e) => setDlcStatus(e.target.value as GameStatus)}
                      className="w-full bg-[#16181A] border border-white/[0.08] rounded-md px-3 py-2 text-xs text-[#F0F2F4] focus:outline-none focus:border-[#5B9BF0]"
                    >
                      {STATUS_ORDER.map((s) => (
                        <option key={s} value={s}>
                          {STATUS_META[s].label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] text-[#9CA3AC] mb-1">Hours</label>
                    <input
                      type="number"
                      min={0}
                      step={0.5}
                      value={dlcHours}
                      onChange={(e) => setDlcHours(e.target.value)}
                      placeholder="0"
                      className="w-full bg-[#16181A] border border-white/[0.08] rounded-md px-3 py-2 text-xs font-num text-[#F0F2F4] placeholder-[#6E7681] focus:outline-none focus:border-[#5B9BF0]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-[#9CA3AC] mb-1">Score (0–10)</label>
                    <input
                      type="number"
                      min={0}
                      max={10}
                      step={0.5}
                      value={dlcScore}
                      onChange={(e) => setDlcScore(e.target.value)}
                      placeholder="—"
                      className="w-full bg-[#16181A] border border-white/[0.08] rounded-md px-3 py-2 text-xs font-num text-[#F0F2F4] placeholder-[#6E7681] focus:outline-none focus:border-[#5B9BF0]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-[#9CA3AC] mb-1">Year</label>
                    <input
                      type="number"
                      min={1950}
                      max={2099}
                      value={dlcYear}
                      onChange={(e) => setDlcYear(e.target.value)}
                      placeholder="2024"
                      className="w-full bg-[#16181A] border border-white/[0.08] rounded-md px-3 py-2 text-xs font-num text-[#F0F2F4] placeholder-[#6E7681] focus:outline-none focus:border-[#5B9BF0]"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-[11px] text-[#9CA3AC] mb-1">Notes</label>
                  <textarea
                    rows={2}
                    value={dlcNotes}
                    onChange={(e) => setDlcNotes(e.target.value)}
                    placeholder="Optional notes about this expansion or edition..."
                    className="w-full bg-[#16181A] border border-white/[0.08] rounded-md px-3 py-2 text-xs text-[#F0F2F4] placeholder-[#6E7681] focus:outline-none focus:border-[#5B9BF0] resize-y"
                  />
                </div>
                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setDlcFormOpen(false);
                      setEditingDlcId(null);
                    }}
                    className="px-3.5 py-1.5 rounded-md text-xs text-[#9CA3AC] hover:text-[#F0F2F4] hover:bg-[#2C3036] cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-1.5 rounded-md text-xs font-semibold btn-primary cursor-pointer"
                  >
                    {editingDlcId ? 'Save DLC' : 'Add DLC'}
                  </button>
                </div>
              </form>
            )}

            {dlcs.length === 0 ? (
              <div className="border border-white/[0.08] rounded-lg bg-[#1D2023] py-12 text-center text-xs text-[#6E7681]">
                No DLCs or expansions added yet.
              </div>
            ) : (
              <div className="border border-white/[0.08] rounded-lg bg-[#1D2023] divide-y divide-white/[0.06]">
                {dlcs.map((dlc) => (
                  <div
                    key={dlc.id}
                    className="flex items-start justify-between gap-4 px-4 py-3.5"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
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
                        <p className="text-xs text-[#9CA3AC] leading-5">{dlc.notes}</p>
                      )}
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEditDlc(dlc)}
                        title="Edit DLC"
                        aria-label="Edit DLC"
                        className="p-1.5 rounded text-[#6E7681] hover:text-[#F0F2F4] hover:bg-[#2C3036] cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteDlc(dlc.id)}
                        title="Delete DLC"
                        aria-label="Delete DLC"
                        className="p-1.5 rounded text-[#6E7681] hover:text-[#D96B6B] hover:bg-[#D96B6B]/10 cursor-pointer"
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
          <div className="space-y-6 max-w-3xl">
            {/* Summary / Review Note */}
            <div className="border border-white/[0.08] rounded-lg bg-[#1D2023] p-5 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-semibold text-[#F0F2F4]">Summary Note</h2>
                  <p className="text-[11px] text-[#6E7681] mt-0.5">
                    Main archival overview or final review for this title.
                  </p>
                </div>
                {!editingNotes && (
                  <button
                    type="button"
                    onClick={() => setEditingNotes(true)}
                    className="px-3 py-1.5 rounded-md text-xs font-medium bg-[#24282C] hover:bg-[#2C3036] text-[#F0F2F4] cursor-pointer"
                  >
                    Edit Summary
                  </button>
                )}
              </div>

              {editingNotes ? (
                <div className="space-y-3">
                  <textarea
                    rows={5}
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
                    placeholder="Write personal impressions, endings, or archival details..."
                    className="w-full bg-[#16181A] border border-white/[0.08] rounded-md px-4 py-3 text-sm text-[#F0F2F4] placeholder-[#6E7681] leading-6 focus:outline-none focus:border-[#5B9BF0]"
                  />
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setDraftNotes(game.notes || '');
                        setEditingNotes(false);
                      }}
                      className="px-4 py-2 rounded-md text-xs font-medium text-[#9CA3AC] hover:text-[#F0F2F4] hover:bg-[#2C3036] cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={savingNotes}
                      onClick={() => void handleSaveNotes()}
                      className="px-5 py-2 rounded-md text-xs font-semibold btn-primary cursor-pointer disabled:opacity-60"
                    >
                      {savingNotes ? 'Saving...' : 'Save Summary'}
                    </button>
                  </div>
                </div>
              ) : game.notes.trim() ? (
                <p className="text-sm text-[#D1D5DB] leading-7 whitespace-pre-wrap">
                  {game.notes}
                </p>
              ) : (
                <p className="text-xs text-[#6E7681]">No summary note added yet.</p>
              )}
            </div>

            {/* Multi-entry Diary & Timeline */}
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-semibold text-[#F0F2F4]">Diary & Timeline</h2>
                  <p className="text-[11px] text-[#6E7681] mt-0.5">
                    Multiple dated notes, chapter checkpoints, or replay memories.
                  </p>
                </div>
                {!diaryFormOpen && (
                  <button
                    type="button"
                    onClick={openNewDiary}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md text-xs font-semibold btn-primary cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add Entry
                  </button>
                )}
              </div>

              {diaryFormOpen && (
                <form
                  onSubmit={(e) => void handleSaveDiary(e)}
                  className="border border-white/[0.1] rounded-lg bg-[#1D2023] p-5 space-y-3"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-[11px] text-[#9CA3AC] mb-1">Date</label>
                      <input
                        type="date"
                        value={diaryDate}
                        onChange={(e) => setDiaryDate(e.target.value)}
                        className="w-full bg-[#16181A] border border-white/[0.08] rounded-md px-3 py-2 text-xs font-num text-[#F0F2F4] focus:outline-none focus:border-[#5B9BF0]"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-[11px] text-[#9CA3AC] mb-1">
                        Label (optional)
                      </label>
                      <input
                        type="text"
                        value={diaryLabel}
                        onChange={(e) => setDiaryLabel(e.target.value)}
                        placeholder="e.g. Act II, First Boss, Ending B"
                        className="w-full bg-[#16181A] border border-white/[0.08] rounded-md px-3 py-2 text-xs text-[#F0F2F4] placeholder-[#6E7681] focus:outline-none focus:border-[#5B9BF0]"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-[11px] text-[#9CA3AC] mb-1">Entry *</label>
                    <textarea
                      rows={4}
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
                      placeholder="Write what happened, a thought, or a checkpoint note..."
                      className="w-full bg-[#16181A] border border-white/[0.08] rounded-md px-3 py-2.5 text-sm text-[#F0F2F4] placeholder-[#6E7681] leading-6 focus:outline-none focus:border-[#5B9BF0] resize-y"
                    />
                  </div>
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setDiaryFormOpen(false);
                        setEditingDiaryId(null);
                      }}
                      className="px-3.5 py-1.5 rounded-md text-xs text-[#9CA3AC] hover:text-[#F0F2F4] hover:bg-[#2C3036] cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="px-4 py-1.5 rounded-md text-xs font-semibold btn-primary cursor-pointer"
                    >
                      {editingDiaryId ? 'Save Entry' : 'Add Entry'}
                    </button>
                  </div>
                </form>
              )}

              {sortedDiary.length === 0 ? (
                <div className="border border-white/[0.08] rounded-lg bg-[#1D2023] py-10 text-center text-xs text-[#6E7681]">
                  No timeline entries yet. Add dated notes as you play or revisit this game.
                </div>
              ) : (
                <div className="border border-white/[0.08] rounded-lg bg-[#1D2023] divide-y divide-white/[0.06]">
                  {sortedDiary.map((entry) => (
                    <div
                      key={entry.id}
                      className="flex items-start justify-between gap-4 px-5 py-4"
                    >
                      <div className="space-y-1.5 min-w-0">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="font-num text-[#9CA3AC]">
                            {formatDate(entry.date || entry.createdAt)}
                          </span>
                          {entry.label && (
                            <span className="text-[#F0F2F4] font-medium">
                              · {entry.label}
                            </span>
                          )}
                        </div>
                        <p className="text-sm text-[#D1D5DB] leading-6 whitespace-pre-wrap">
                          {entry.content}
                        </p>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => openEditDiary(entry)}
                          title="Edit entry"
                          aria-label="Edit entry"
                          className="p-1.5 rounded text-[#6E7681] hover:text-[#F0F2F4] hover:bg-[#2C3036] cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteDiary(entry.id)}
                          title="Delete entry"
                          aria-label="Delete entry"
                          className="p-1.5 rounded text-[#6E7681] hover:text-[#D96B6B] hover:bg-[#D96B6B]/10 cursor-pointer"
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
          <div className="border border-white/[0.08] rounded-lg bg-[#1D2023] p-5 space-y-4 max-w-3xl">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[#F0F2F4]">Reference Links</h2>
              <button
                type="button"
                onClick={() => onEdit(game)}
                className="px-3 py-1.5 rounded-md text-xs font-medium bg-[#24282C] hover:bg-[#2C3036] text-[#F0F2F4] cursor-pointer"
              >
                Manage Links
              </button>
            </div>
            {links.length === 0 ? (
              <p className="py-8 text-center text-xs text-[#6E7681]">
                No archival reference links saved yet. Add wikis, guides, or database pages via Edit.
              </p>
            ) : (
              <div className="divide-y divide-white/[0.06]">
                {links.map((lk, idx) => (
                  <a
                    key={`${lk.safeUrl}-${idx}`}
                    href={lk.safeUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center justify-between gap-4 py-3 hover:bg-[#24282C]/60 px-2 -mx-2 rounded-md transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-[#F0F2F4] truncate">
                        {lk.label}
                      </div>
                      <div className="text-[11px] font-num text-[#6E7681] truncate">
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

        {/* Extras Tab (Intentionally Disabled Future Modules) */}
        {tab === 'extras' && (
          <div className="space-y-4 max-w-4xl">
            <p className="text-xs text-[#6E7681]">
              Optional archival modules are reserved here and currently disabled to keep the archive fast, minimal, and 100% offline.
            </p>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <DisabledModuleCard
                icon={ImageIcon}
                title="Local Media Gallery"
                description="Attach local screenshots, box art scans, manual PDFs, and key art directly to this entry."
                actionLabel="Upload Media"
              />
              <DisabledModuleCard
                icon={Puzzle}
                title="Mods"
                description="Catalog installed patches, community fixes, load orders, and mod versions for preservation."
                actionLabel="Add Mod"
              />
              <DisabledModuleCard
                icon={MapIcon}
                title="Game Maps"
                description="Store high-resolution world maps, dungeon charts, and completion checklists offline."
                actionLabel="Attach Map"
              />
            </div>
          </div>
        )}

        {/* Related Games Shelf */}
        {relatedGames.length > 0 && (
          <section className="pt-3 border-t border-white/[0.08] space-y-2.5">
            <h2 className="text-xs font-semibold text-[#F0F2F4]">Related in Archive</h2>
            <div className="grid grid-cols-3 sm:grid-cols-6 md:grid-cols-8 gap-2.5">
              {relatedGames.map((rg) => (
                <button
                  key={rg.id}
                  type="button"
                  onClick={() => onOpenGame(rg.id)}
                  className="group text-left cursor-pointer"
                >
                  <div className="rounded-md overflow-hidden border border-white/[0.08] group-hover:border-white/25 transition-colors bg-[#1D2023]">
                    <CoverArt title={rg.title} src={rg.cover} className="w-full aspect-[2/3]" />
                  </div>
                  <div className="pt-1.5 text-xs font-medium text-[#F0F2F4] truncate">
                    {rg.title}
                  </div>
                  <div className="text-[11px] text-[#6E7681] truncate">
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

function DisabledModuleCard({
  icon: Icon,
  title,
  description,
  actionLabel,
}: {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  description: string;
  actionLabel: string;
}) {
  return (
    <div className="border border-white/[0.06] rounded-lg bg-[#191C1F] p-5 flex flex-col justify-between gap-4 opacity-70">
      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-[#9CA3AC]">
            <Icon className="w-4 h-4" />
            <h3 className="text-sm font-medium text-[#D1D5DB]">{title}</h3>
          </div>
          <span className="text-[11px] text-[#6E7681]">Disabled</span>
        </div>
        <p className="text-xs text-[#6E7681] leading-5">{description}</p>
      </div>
      <button
        type="button"
        disabled
        className="w-full py-1.5 rounded-md border border-white/[0.06] bg-[#1D2023] text-xs text-[#6E7681] cursor-not-allowed"
      >
        {actionLabel} (Disabled)
      </button>
    </div>
  );
}

function SessionRow({
  exp,
  onEdit,
  onDelete,
}: {
  exp: ExperienceRecord;
  onEdit: () => void;
  onDelete: (id: string) => void;
}) {
  return (
    <div className="flex items-start justify-between gap-4 px-4 py-3.5">
      <div className="space-y-1 min-w-0">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-[#F0F2F4] font-medium">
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
        {exp.notes && <p className="text-xs text-[#9CA3AC] leading-5">{exp.notes}</p>}
      </div>
      <div className="flex items-center gap-1 shrink-0">
        <button
          type="button"
          onClick={onEdit}
          title="Edit session"
          aria-label="Edit session"
          className="p-1.5 rounded text-[#6E7681] hover:text-[#F0F2F4] hover:bg-[#2C3036] transition-colors cursor-pointer"
        >
          <Edit3 className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => onDelete(exp.id)}
          title="Delete session"
          aria-label="Delete session"
          className="p-1.5 rounded text-[#6E7681] hover:text-[#D96B6B] hover:bg-[#D96B6B]/10 transition-colors cursor-pointer"
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}

function DetailRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-start justify-between gap-3 text-xs">
      <span className="text-[#6E7681] shrink-0">{label}</span>
      <span className="text-[#D1D5DB] text-right break-words">{value}</span>
    </div>
  );
}
