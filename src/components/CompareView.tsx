/**
 * @file src/components/CompareView.tsx
 * Side-by-side comparison view for any two games in the local archive, rendered inside the
 * Statistics hub. Uses `gameHoursMap` passed from `App.tsx` to avoid rescanning experiences.
 */
import { useEffect, useMemo, useState } from 'react';
import { ArrowLeftRight } from 'lucide-react';
import { formatCurrency, formatNumber, STATUS_META } from '../constants';
import { GameRecord } from '../types';
import { CoverArt } from './CoverArt';

interface CompareViewProps {
  games: GameRecord[];
  gameHoursMap: Map<string, number>;
  timeEstimatesEnabled?: boolean;
  onOpenGame: (id: string) => void;
}

interface CompareRow {
  label: string;
  left: string;
  right: string;
  numeric?: boolean;
  winner?: 'left' | 'right' | null;
}

export function CompareView({
  games,
  gameHoursMap,
  timeEstimatesEnabled = false,
  onOpenGame,
}: CompareViewProps) {
  const sortedGames = useMemo(
    () => [...games].sort((a, b) => a.title.localeCompare(b.title, 'en')),
    [games]
  );

  const [leftId, setLeftId] = useState<string>('');
  const [rightId, setRightId] = useState<string>('');

  useEffect(() => {
    if (sortedGames.length === 0) {
      setLeftId('');
      setRightId('');
      return;
    }
    if (!leftId || !sortedGames.some((g) => g.id === leftId)) {
      setLeftId(sortedGames[0].id);
    }
    if (!rightId || !sortedGames.some((g) => g.id === rightId)) {
      setRightId(sortedGames[1]?.id || sortedGames[0].id);
    }
  }, [sortedGames, leftId, rightId]);

  const leftGame = useMemo(
    () => sortedGames.find((g) => g.id === leftId) || null,
    [sortedGames, leftId]
  );
  const rightGame = useMemo(
    () => sortedGames.find((g) => g.id === rightId) || null,
    [sortedGames, rightId]
  );

  const rows = useMemo<CompareRow[]>(() => {
    if (!leftGame || !rightGame) return [];
    const lh = gameHoursMap.get(leftGame.id) || 0;
    const rh = gameHoursMap.get(rightGame.id) || 0;
    const ls = leftGame.personalScore;
    const rs = rightGame.personalScore;
    const lDlc = (leftGame.dlcs || []).length;
    const rDlc = (rightGame.dlcs || []).length;

    const compareNum = (a: number | null | undefined, b: number | null | undefined): 'left' | 'right' | null => {
      if (a == null || b == null || a === b) return null;
      return a > b ? 'left' : 'right';
    };

    return [
      {
        label: 'Status',
        left: STATUS_META[leftGame.status].label,
        right: STATUS_META[rightGame.status].label,
      },
      {
        label: 'Score',
        left: ls != null ? `${formatNumber(ls, 1)} / 10` : '—',
        right: rs != null ? `${formatNumber(rs, 1)} / 10` : '—',
        numeric: true,
        winner: compareNum(ls, rs),
      },
      {
        label: 'Logged Hours',
        left: `${formatNumber(lh, 1)}h`,
        right: `${formatNumber(rh, 1)}h`,
        numeric: true,
        winner: lh === 0 && rh === 0 ? null : compareNum(lh, rh),
      },
      {
        label: 'Release Year',
        left: leftGame.releaseYear ? String(leftGame.releaseYear) : '—',
        right: rightGame.releaseYear ? String(rightGame.releaseYear) : '—',
        numeric: true,
      },
      {
        label: 'Developer',
        left: leftGame.developer || '—',
        right: rightGame.developer || '—',
      },
      {
        label: 'Publisher',
        left: leftGame.publisher || '—',
        right: rightGame.publisher || '—',
      },
      {
        label: 'Format',
        left: leftGame.format || '—',
        right: rightGame.format || '—',
      },
      {
        label: 'Storefront',
        left: leftGame.storefront || '—',
        right: rightGame.storefront || '—',
      },
      {
        label: 'Completion',
        left: leftGame.completionType || '—',
        right: rightGame.completionType || '—',
      },
      {
        label: 'DLCs & Expansions',
        left: String(lDlc),
        right: String(rDlc),
        numeric: true,
        winner: lDlc === 0 && rDlc === 0 ? null : compareNum(lDlc, rDlc),
      },
      {
        label: 'Price Paid',
        left: leftGame.pricePaid != null ? formatCurrency(leftGame.pricePaid) : '—',
        right: rightGame.pricePaid != null ? formatCurrency(rightGame.pricePaid) : '—',
        numeric: true,
      },
      {
        label: 'Condition / Media',
        left: leftGame.preservation?.condition || '—',
        right: rightGame.preservation?.condition || '—',
      },
      {
        label: 'Backup Verified',
        left: leftGame.preservation?.verifiedBackup ? 'Yes' : 'No',
        right: rightGame.preservation?.verifiedBackup ? 'Yes' : 'No',
      },
      {
        label: 'Platforms',
        left: leftGame.platforms.length ? leftGame.platforms.join(', ') : '—',
        right: rightGame.platforms.length ? rightGame.platforms.join(', ') : '—',
      },
      {
        label: 'Genres',
        left: leftGame.genres.length ? leftGame.genres.join(', ') : '—',
        right: rightGame.genres.length ? rightGame.genres.join(', ') : '—',
      },
      {
        label: 'Tags',
        left: (leftGame.tags || []).length ? (leftGame.tags || []).join(', ') : '—',
        right: (rightGame.tags || []).length ? (rightGame.tags || []).join(', ') : '—',
      },
      ...(timeEstimatesEnabled
        ? [
            {
              label: 'Est. Main Story',
              left:
                leftGame.timeEstimate?.mainHours != null
                  ? `${formatNumber(leftGame.timeEstimate.mainHours, 1)}h`
                  : '—',
              right:
                rightGame.timeEstimate?.mainHours != null
                  ? `${formatNumber(rightGame.timeEstimate.mainHours, 1)}h`
                  : '—',
              numeric: true,
            },
            {
              label: 'Est. 100%',
              left:
                leftGame.timeEstimate?.completionistHours != null
                  ? `${formatNumber(leftGame.timeEstimate.completionistHours, 1)}h`
                  : '—',
              right:
                rightGame.timeEstimate?.completionistHours != null
                  ? `${formatNumber(rightGame.timeEstimate.completionistHours, 1)}h`
                  : '—',
              numeric: true,
            },
          ]
        : []),
    ];
  }, [leftGame, rightGame, gameHoursMap, timeEstimatesEnabled]);

  if (sortedGames.length < 2) {
    return (
      <div className="max-w-[1000px] mx-auto space-y-6 animate-fade-up pb-12">
        <div>
          <h1 className="text-xl font-semibold text-[#F0F2F4]">Compare</h1>
          <p className="text-xs text-[#6E7681] mt-1">
            Side-by-side comparison of two titles in your archive.
          </p>
        </div>
        <div className="py-16 border border-white/[0.08] rounded-lg bg-[#1D2023] text-center space-y-2">
          <p className="text-sm text-[#9CA3AC]">Add at least two games to compare them.</p>
          <p className="text-xs text-[#6E7681]">
            Currently {sortedGames.length} {sortedGames.length === 1 ? 'title' : 'titles'} in your archive.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-[1000px] mx-auto space-y-6 animate-fade-up pb-12">
      <div>
        <h1 className="text-xl font-semibold text-[#F0F2F4]">Compare</h1>
        <p className="text-xs text-[#6E7681] mt-1">
          Select any two games to inspect stats, metadata, and archival details side by side.
        </p>
      </div>

      {/* Selector Bar */}
      <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto_1fr] gap-3 items-center">
        <select
          value={leftId}
          onChange={(e) => setLeftId(e.target.value)}
          aria-label="First game to compare"
          className="w-full bg-[#1D2023] border border-white/[0.08] rounded-md px-3 py-2 text-sm text-[#F0F2F4] focus:outline-none focus:border-[#5B9BF0]"
        >
          {sortedGames.map((g) => (
            <option key={g.id} value={g.id}>
              {g.title}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={() => {
            setLeftId(rightId);
            setRightId(leftId);
          }}
          title="Swap games"
          aria-label="Swap games"
          className="mx-auto p-2 rounded-md border border-white/[0.08] bg-[#1D2023] hover:bg-[#2C3036] text-[#9CA3AC] hover:text-[#F0F2F4] transition-colors cursor-pointer"
        >
          <ArrowLeftRight className="w-4 h-4" />
        </button>
        <select
          value={rightId}
          onChange={(e) => setRightId(e.target.value)}
          aria-label="Second game to compare"
          className="w-full bg-[#1D2023] border border-white/[0.08] rounded-md px-3 py-2 text-sm text-[#F0F2F4] focus:outline-none focus:border-[#5B9BF0]"
        >
          {sortedGames.map((g) => (
            <option key={g.id} value={g.id}>
              {g.title}
            </option>
          ))}
        </select>
      </div>

      {leftGame && rightGame && (
        <div className="border border-white/[0.08] rounded-lg bg-[#1D2023] overflow-hidden">
          {/* Header Covers */}
          <div className="grid grid-cols-[120px_1fr_1fr] sm:grid-cols-[180px_1fr_1fr] gap-4 p-5 border-b border-white/[0.08] bg-[#191C1F]">
            <div className="hidden sm:flex items-end text-[11px] font-medium text-[#6E7681]">
              Attribute
            </div>
            {[leftGame, rightGame].map((g) => (
              <button
                key={g.id}
                type="button"
                onClick={() => onOpenGame(g.id)}
                className="flex flex-col sm:flex-row items-start sm:items-center gap-3 text-left group cursor-pointer min-w-0"
              >
                <CoverArt
                  title={g.title}
                  src={g.cover}
                  className="w-[54px] h-[78px] rounded border border-white/[0.08] shrink-0"
                />
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-[#F0F2F4] group-hover:underline truncate max-w-full">
                    {g.title}
                  </div>
                  <div className="text-[11px] text-[#6E7681] mt-0.5 truncate">
                    {g.releaseYear ? `${g.releaseYear} · ` : ''}
                    {STATUS_META[g.status].label}
                  </div>
                </div>
              </button>
            ))}
          </div>

          {/* Rows */}
          <div className="divide-y divide-white/[0.06]">
            {rows.map((row) => (
              <div
                key={row.label}
                className="grid grid-cols-[120px_1fr_1fr] sm:grid-cols-[180px_1fr_1fr] gap-4 px-5 py-3 text-xs items-baseline"
              >
                <span className="text-[#6E7681]">{row.label}</span>
                <span
                  className={`${row.numeric ? 'font-num' : ''} break-words ${
                    row.winner === 'left'
                      ? 'text-[#7AB0F5] font-semibold'
                      : 'text-[#D1D5DB]'
                  }`}
                >
                  {row.left}
                </span>
                <span
                  className={`${row.numeric ? 'font-num' : ''} break-words ${
                    row.winner === 'right'
                      ? 'text-[#7AB0F5] font-semibold'
                      : 'text-[#D1D5DB]'
                  }`}
                >
                  {row.right}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
