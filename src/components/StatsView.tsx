import { useMemo } from 'react';
import {
  formatCurrency,
  formatNumber,
  STATUS_META,
  STATUS_ORDER,
} from '../constants';
import { ExperienceRecord, GameRecord, IpRecord } from '../types';

interface StatsViewProps {
  games: GameRecord[];
  experiences: ExperienceRecord[];
  ips: IpRecord[];
  onOpenIp: (ipId: string) => void;
}

export function StatsView({ games, experiences, ips, onOpenIp }: StatsViewProps) {
  const stats = useMemo(() => {
    const totalGames = games.length;
    const totalHours = experiences.reduce((sum, e) => sum + (e.hours || 0), 0);
    const completedGames = games.filter((g) => g.status === 'completed');
    const favoriteCount = games.filter((g) => g.isFavorite).length;
    const scored = games.filter((g) => g.personalScore != null);
    const avgScore =
      scored.length > 0
        ? scored.reduce((s, g) => s + (g.personalScore || 0), 0) / scored.length
        : null;

    const pricedGames = games.filter((g) => g.pricePaid != null);
    const totalSpent = pricedGames.reduce((s, g) => s + (g.pricePaid || 0), 0);

    const gameHours = new Map<string, number>();
    for (const exp of experiences) {
      if (!exp.hours) continue;
      gameHours.set(exp.gameId, (gameHours.get(exp.gameId) || 0) + exp.hours);
    }

    const completedWithHours = completedGames.filter((g) => (gameHours.get(g.id) || 0) > 0);
    const avgHoursToBeat =
      completedWithHours.length > 0
        ? completedWithHours.reduce((s, g) => s + (gameHours.get(g.id) || 0), 0) /
          completedWithHours.length
        : null;

    // 16-week activity heatmap
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const dayHours = new Map<string, number>();
    for (const exp of experiences) {
      const key = (exp.startedAt || exp.createdAt).slice(0, 10);
      dayHours.set(key, (dayHours.get(key) || 0) + (exp.hours || 1));
    }
    const weeks: { date: string; hours: number }[][] = [];
    const totalDays = 16 * 7;
    const startDate = new Date(today.getTime() - (totalDays - 1) * 86400000);
    // Align to Sunday
    startDate.setDate(startDate.getDate() - startDate.getDay());
    const cursor = new Date(startDate);
    while (cursor <= today) {
      const col: { date: string; hours: number }[] = [];
      for (let d = 0; d < 7; d++) {
        if (cursor > today) break;
        const iso = cursor.toISOString().slice(0, 10);
        col.push({ date: iso, hours: dayHours.get(iso) || 0 });
        cursor.setDate(cursor.getDate() + 1);
      }
      weeks.push(col);
    }

    // 12-Month Bar Chart
    const now = new Date();
    const months: { key: string; label: string; hours: number }[] = [];
    const monthFmt = new Intl.DateTimeFormat('en-US', { month: 'short' });
    for (let i = 11; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      months.push({ key, label: monthFmt.format(d), hours: 0 });
    }
    const monthMap = new Map(months.map((m) => [m.key, m]));
    for (const exp of experiences) {
      if (!exp.hours) continue;
      const raw = exp.startedAt || exp.createdAt;
      const d = new Date(raw);
      if (Number.isNaN(d.getTime())) continue;
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const bucket = monthMap.get(key);
      if (bucket) bucket.hours += exp.hours;
    }
    const maxMonthHours = Math.max(1, ...months.map((m) => m.hours));

    const statusCounts = STATUS_ORDER.map((status) => ({
      status,
      label: STATUS_META[status].label,
      color: STATUS_META[status].color,
      count: games.filter((g) => g.status === status).length,
    }));

    const countBy = (getter: (g: GameRecord) => string[]) => {
      const map = new Map<string, number>();
      for (const g of games) {
        for (const item of getter(g)) {
          if (!item) continue;
          map.set(item, (map.get(item) || 0) + 1);
        }
      }
      return [...map.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6);
    };

    const topGenres = countBy((g) => g.genres || []);
    const topPlatforms = countBy((g) => g.platforms || []);
    const topFormats = countBy((g) => (g.format ? [g.format] : []));
    const topStorefronts = countBy((g) => (g.storefront ? [g.storefront] : []));
    const topDevelopers = countBy((g) => (g.developer ? [g.developer] : []));
    const topDecades = countBy((g) => {
      if (!g.releaseYear) return [];
      const decade = Math.floor(g.releaseYear / 10) * 10;
      return [`${decade}s`];
    }).sort((a, b) => a[0].localeCompare(b[0]));

    const totalDlcs = games.reduce((sum, g) => sum + (g.dlcs?.length || 0), 0);
    const totalDiaryEntries = games.reduce((sum, g) => sum + (g.diary?.length || 0), 0);
    const verifiedBackups = games.filter((g) => g.preservation?.verifiedBackup).length;

    const ipRows = ips
      .map((ip) => {
        const linked = games.filter((g) => g.ipId === ip.id);
        const hours = linked.reduce((s, g) => s + (gameHours.get(g.id) || 0), 0);
        const completed = linked.filter((g) => g.status === 'completed').length;
        const ipScored = linked.filter((g) => g.personalScore != null);
        const avg =
          ipScored.length > 0
            ? ipScored.reduce((s, g) => s + (g.personalScore || 0), 0) / ipScored.length
            : null;
        return { ip, count: linked.length, completed, hours, avg };
      })
      .filter((r) => r.count > 0)
      .sort((a, b) => b.count - a.count || b.hours - a.hours)
      .slice(0, 6);

    const scoreBuckets = [
      { label: '9 – 10', count: 0, color: '#5FB37A' },
      { label: '7 – 8.9', count: 0, color: '#5B9BF0' },
      { label: '5 – 6.9', count: 0, color: '#D9A441' },
      { label: '0 – 4.9', count: 0, color: '#D96B6B' },
    ];
    for (const g of scored) {
      const s = g.personalScore ?? 0;
      if (s >= 9) scoreBuckets[0].count++;
      else if (s >= 7) scoreBuckets[1].count++;
      else if (s >= 5) scoreBuckets[2].count++;
      else scoreBuckets[3].count++;
    }

    return {
      totalGames,
      totalHours,
      completedCount: completedGames.length,
      favoriteCount,
      avgScore,
      totalSpent,
      hasPrices: pricedGames.length > 0,
      avgHoursToBeat,
      weeks,
      months,
      maxMonthHours,
      statusCounts,
      topGenres,
      topPlatforms,
      topFormats,
      topStorefronts,
      topDevelopers,
      topDecades,
      ipRows,
      scoreBuckets,
      scoredCount: scored.length,
      totalDlcs,
      totalDiaryEntries,
      verifiedBackups,
    };
  }, [games, experiences, ips]);

  const heatColor = (h: number) => {
    if (h <= 0) return 'bg-white/[0.04]';
    if (h < 2) return 'bg-[#5B9BF0]/30';
    if (h < 6) return 'bg-[#5B9BF0]/55';
    if (h < 15) return 'bg-[#5B9BF0]/80';
    return 'bg-[#5B9BF0]';
  };

  return (
    <div className="animate-fade-up space-y-6 pb-12 max-w-[1200px] mx-auto">
      <div>
        <h1 className="text-2xl font-bold text-[#F0F2F4]">Statistics</h1>
        <p className="text-xs text-[#9CA3AC] mt-1">
          Overview of your local archive, logged sessions, ownership, and ratings.
        </p>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        <KpiCard label="Total Games" value={formatNumber(stats.totalGames)} />
        <KpiCard label="Logged Hours" value={`${formatNumber(stats.totalHours, 1)}h`} />
        <KpiCard label="Completed" value={formatNumber(stats.completedCount)} />
        <KpiCard label="Favorites" value={formatNumber(stats.favoriteCount)} />
        <KpiCard
          label="Avg Score"
          value={stats.avgScore != null ? formatNumber(stats.avgScore, 1) : '—'}
        />
        <KpiCard
          label={stats.hasPrices ? 'Archive Value' : 'Avg to Complete'}
          value={
            stats.hasPrices
              ? formatCurrency(stats.totalSpent)
              : stats.avgHoursToBeat != null
                ? `${formatNumber(stats.avgHoursToBeat, 1)}h`
                : '—'
          }
        />
      </div>

      {/* Secondary Archive Health Strip */}
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3 rounded-lg bg-[#1D2023] border border-white/[0.08] text-xs text-[#9CA3AC]">
        <span>
          DLCs archived{' '}
          <strong className="font-num text-[#F0F2F4] font-medium">
            {formatNumber(stats.totalDlcs)}
          </strong>
        </span>
        <span className="text-white/[0.1]" aria-hidden="true">|</span>
        <span>
          Diary entries{' '}
          <strong className="font-num text-[#F0F2F4] font-medium">
            {formatNumber(stats.totalDiaryEntries)}
          </strong>
        </span>
        <span className="text-white/[0.1]" aria-hidden="true">|</span>
        <span>
          Verified backups{' '}
          <strong className="font-num text-[#F0F2F4] font-medium">
            {formatNumber(stats.verifiedBackups)} / {formatNumber(stats.totalGames)}
          </strong>
        </span>
        <span className="text-white/[0.1]" aria-hidden="true">|</span>
        <span>
          Rated{' '}
          <strong className="font-num text-[#F0F2F4] font-medium">
            {stats.totalGames > 0
              ? `${Math.round((stats.scoredCount / stats.totalGames) * 100)}%`
              : '—'}
          </strong>
        </span>
      </div>

      {/* Activity Heatmap */}
      <section className="bg-[#1D2023] border border-white/[0.08] rounded-lg p-5 space-y-4">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <h2 className="text-sm font-semibold text-[#F0F2F4]">
            Session Activity (Past 16 Weeks)
          </h2>
          <div className="flex items-center gap-1.5 text-[11px] text-[#6E7681]">
            <span>Less</span>
            <span className="w-2.5 h-2.5 rounded-[2px] bg-white/[0.04]" />
            <span className="w-2.5 h-2.5 rounded-[2px] bg-[#5B9BF0]/30" />
            <span className="w-2.5 h-2.5 rounded-[2px] bg-[#5B9BF0]/55" />
            <span className="w-2.5 h-2.5 rounded-[2px] bg-[#5B9BF0]/80" />
            <span className="w-2.5 h-2.5 rounded-[2px] bg-[#5B9BF0]" />
            <span>More</span>
          </div>
        </div>
        <div className="flex gap-1 overflow-x-auto pb-1">
          {stats.weeks.map((week, wIdx) => (
            <div key={wIdx} className="flex flex-col gap-1 shrink-0">
              {week.map((day) => (
                <div
                  key={day.date}
                  title={`${day.date}: ${day.hours > 0 ? `${formatNumber(day.hours, 1)}h logged` : 'No sessions'}`}
                  className={`w-3.5 h-3.5 rounded-[3px] ${heatColor(day.hours)}`}
                />
              ))}
            </div>
          ))}
        </div>
      </section>

      {/* 12-Month Bar Chart */}
      <section className="bg-[#1D2023] border border-white/[0.08] rounded-lg p-5">
        <div className="flex items-center justify-between mb-5">
          <h2 className="text-sm font-semibold text-[#F0F2F4]">
            Hours Logged (Last 12 Months)
          </h2>
          <span className="text-xs text-[#6E7681]">By session start date</span>
        </div>

        <div className="h-[180px] flex items-end gap-2 sm:gap-3 pt-4 border-b border-white/[0.08]">
          {stats.months.map((m) => {
            const pct = m.hours > 0 ? Math.max(5, (m.hours / stats.maxMonthHours) * 100) : 0;
            return (
              <div
                key={m.key}
                className="flex-1 h-full flex flex-col items-center justify-end gap-1.5 group"
                title={`${m.label}: ${formatNumber(m.hours, 1)}h`}
              >
                <span className="text-[10px] text-[#9CA3AC] font-num opacity-0 group-hover:opacity-100 transition-opacity">
                  {m.hours > 0 ? formatNumber(m.hours, 1) : ''}
                </span>
                <div className="w-full flex-1 flex items-end justify-center">
                  <div
                    className={`w-full max-w-[30px] rounded-t-sm transition-opacity ${
                      pct > 0 ? 'bg-[#D1D5DB] group-hover:bg-white' : 'bg-white/[0.06]'
                    }`}
                    style={{ height: pct > 0 ? `${pct}%` : '3px' }}
                  />
                </div>
              </div>
            );
          })}
        </div>
        <div className="flex items-center gap-2 sm:gap-3 pt-2">
          {stats.months.map((m) => (
            <div
              key={`${m.key}-lbl`}
              className="flex-1 text-center text-[10px] text-[#6E7681] truncate"
            >
              {m.label}
            </div>
          ))}
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <BreakdownCard title="Status Breakdown">
          {stats.statusCounts.map((row) => (
            <BarRow
              key={row.status}
              label={row.label}
              count={row.count}
              pct={stats.totalGames > 0 ? (row.count / stats.totalGames) * 100 : 0}
              color={row.color}
            />
          ))}
        </BreakdownCard>

        <BreakdownCard title="Score Distribution" empty={stats.scoredCount === 0}>
          {stats.scoreBuckets.map((b) => (
            <BarRow
              key={b.label}
              label={b.label}
              count={b.count}
              pct={stats.scoredCount > 0 ? (b.count / stats.scoredCount) * 100 : 0}
              color={b.color}
            />
          ))}
        </BreakdownCard>

        <BreakdownCard title="Ownership Formats" empty={stats.topFormats.length === 0}>
          {stats.topFormats.map(([fmt, count]) => (
            <BarRow
              key={fmt}
              label={fmt}
              count={count}
              pct={stats.totalGames > 0 ? (count / stats.totalGames) * 100 : 0}
              color="#9CA3AC"
            />
          ))}
        </BreakdownCard>

        <BreakdownCard title="Storefronts / Sources" empty={stats.topStorefronts.length === 0}>
          {stats.topStorefronts.map(([store, count]) => (
            <BarRow
              key={store}
              label={store}
              count={count}
              pct={stats.totalGames > 0 ? (count / stats.totalGames) * 100 : 0}
              color="#9CA3AC"
            />
          ))}
        </BreakdownCard>

        <BreakdownCard title="Top Genres" empty={stats.topGenres.length === 0}>
          {stats.topGenres.map(([genre, count]) => (
            <BarRow
              key={genre}
              label={genre}
              count={count}
              pct={stats.totalGames > 0 ? (count / stats.totalGames) * 100 : 0}
              color="#9CA3AC"
            />
          ))}
        </BreakdownCard>

        <BreakdownCard title="Platforms" empty={stats.topPlatforms.length === 0}>
          {stats.topPlatforms.map(([plat, count]) => (
            <BarRow
              key={plat}
              label={plat}
              count={count}
              pct={stats.totalGames > 0 ? (count / stats.totalGames) * 100 : 0}
              color="#9CA3AC"
            />
          ))}
        </BreakdownCard>

        <BreakdownCard title="Release Eras" empty={stats.topDecades.length === 0}>
          {stats.topDecades.map(([era, count]) => (
            <BarRow
              key={era}
              label={era}
              count={count}
              pct={stats.totalGames > 0 ? (count / stats.totalGames) * 100 : 0}
              color="#9CA3AC"
            />
          ))}
        </BreakdownCard>

        <BreakdownCard title="Top Developers" empty={stats.topDevelopers.length === 0}>
          {stats.topDevelopers.map(([dev, count]) => (
            <BarRow
              key={dev}
              label={dev}
              count={count}
              pct={stats.totalGames > 0 ? (count / stats.totalGames) * 100 : 0}
              color="#9CA3AC"
            />
          ))}
        </BreakdownCard>
      </div>

      {/* Franchises */}
      <section className="bg-[#1D2023] border border-white/[0.08] rounded-lg p-5 space-y-4">
        <h2 className="text-sm font-semibold text-[#F0F2F4]">Top Franchises</h2>
        {stats.ipRows.length === 0 ? (
          <p className="text-xs text-[#6E7681] py-6 text-center">
            No franchises with linked titles yet.
          </p>
        ) : (
          <div className="divide-y divide-white/[0.06]">
            {stats.ipRows.map(({ ip, count, completed, hours, avg }) => (
              <button
                key={ip.id}
                type="button"
                onClick={() => onOpenIp(ip.id)}
                className="w-full flex items-center justify-between gap-4 py-3 hover:bg-[#24282C]/60 px-2 -mx-2 rounded-md text-left transition-colors cursor-pointer"
              >
                <div className="min-w-0">
                  <div className="text-sm font-medium text-[#F0F2F4] truncate">{ip.name}</div>
                  <div className="text-xs text-[#6E7681] mt-0.5 font-num">
                    {formatNumber(count)} {count === 1 ? 'title' : 'titles'} ·{' '}
                    {formatNumber(completed)} completed ({Math.round((completed / count) * 100)}%)
                  </div>
                </div>
                <div className="text-right shrink-0 space-y-0.5">
                  <div className="text-xs font-num text-[#D1D5DB]">
                    {formatNumber(hours, 1)}h
                  </div>
                  {avg != null && (
                    <div className="text-[11px] font-num text-[#6E7681]">
                      avg {formatNumber(avg, 1)}
                    </div>
                  )}
                </div>
              </button>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

function KpiCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="bg-[#1D2023] border border-white/[0.08] rounded-lg p-4">
      <div className="text-[11px] text-[#6E7681]">{label}</div>
      <div className="text-xl sm:text-2xl font-semibold text-[#F0F2F4] font-num mt-1">
        {value}
      </div>
    </div>
  );
}

function BreakdownCard({
  title,
  empty = false,
  children,
}: {
  title: string;
  empty?: boolean;
  children: React.ReactNode;
}) {
  return (
    <section className="bg-[#1D2023] border border-white/[0.08] rounded-lg p-5 space-y-4">
      <h2 className="text-sm font-semibold text-[#F0F2F4]">{title}</h2>
      {empty ? (
        <p className="text-xs text-[#6E7681] py-6 text-center">No data yet.</p>
      ) : (
        <div className="space-y-3">{children}</div>
      )}
    </section>
  );
}

function BarRow({
  label,
  count,
  pct,
  color,
}: {
  label: string;
  count: number;
  pct: number;
  color: string;
}) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between text-xs">
        <span className="text-[#D1D5DB] truncate">{label}</span>
        <span className="text-[#6E7681] font-num shrink-0">
          {formatNumber(count)} ({Math.round(pct)}%)
        </span>
      </div>
      <div className="h-1.5 rounded-full bg-[#16181A] overflow-hidden">
        <div
          className="h-full rounded-full transition-all duration-200"
          style={{
            width: `${Math.min(100, Math.max(0, pct))}%`,
            backgroundColor: color,
          }}
        />
      </div>
    </div>
  );
}
