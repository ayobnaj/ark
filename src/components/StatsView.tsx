/**
 * @file src/components/StatsView.tsx
 * Pure client-side derived analytics view (no network calls, no extra persistence).
 * Computes totals, distributions, trends, and completion stats from in-memory archive arrays
 * inside `useMemo`. Rendered inside the compact VS Code–style Statistics hub in `App.tsx`.
 */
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
  timeEstimatesEnabled?: boolean;
  onOpenIp: (ipId: string) => void;
  onOpenGame?: (gameId: string) => void;
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function StatsView({
  games,
  experiences,
  ips,
  timeEstimatesEnabled = false,
  onOpenIp,
  onOpenGame,
}: StatsViewProps) {
  const stats = useMemo(() => {
    const totalGames = games.length;
    const totalHours = experiences.reduce((sum, e) => sum + (e.hours || 0), 0);
    const sessionsWithHours = experiences.filter((e) => (e.hours || 0) > 0);
    const avgSessionHours =
      sessionsWithHours.length > 0 ? totalHours / sessionsWithHours.length : null;
    const replayCount = experiences.filter((e) => e.isReplay).length;

    const completedGames = games.filter((g) => g.status === 'completed');
    const backlogGames = games.filter((g) => g.status === 'backlog');
    const playingGames = games.filter((g) => g.status === 'playing');
    const favoriteCount = games.filter((g) => g.isFavorite).length;
    const completionRate = totalGames > 0 ? (completedGames.length / totalGames) * 100 : 0;

    const scored = games.filter((g) => g.personalScore != null);
    const avgScore =
      scored.length > 0
        ? scored.reduce((s, g) => s + (g.personalScore || 0), 0) / scored.length
        : null;

    const pricedGames = games.filter((g) => g.pricePaid != null);
    const totalSpent = pricedGames.reduce((s, g) => s + (g.pricePaid || 0), 0);

    const gameHours = new Map<string, number>();
    const gameSessions = new Map<string, number>();
    for (const exp of experiences) {
      gameSessions.set(exp.gameId, (gameSessions.get(exp.gameId) || 0) + 1);
      if (!exp.hours) continue;
      gameHours.set(exp.gameId, (gameHours.get(exp.gameId) || 0) + exp.hours);
    }

    const pricedPlayedHours = pricedGames.reduce((s, g) => s + (gameHours.get(g.id) || 0), 0);
    const overallCostPerHour =
      pricedGames.length > 0 && pricedPlayedHours > 0 ? totalSpent / pricedPlayedHours : null;

    const completedWithHours = completedGames.filter((g) => (gameHours.get(g.id) || 0) > 0);
    const avgHoursToBeat =
      completedWithHours.length > 0
        ? completedWithHours.reduce((s, g) => s + (gameHours.get(g.id) || 0), 0) /
          completedWithHours.length
        : null;

    // 16-week activity heatmap + streak calculations + day-of-week distribution
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const dayHours = new Map<string, number>();
    const weekdayHours = [0, 0, 0, 0, 0, 0, 0];
    const weekdaySessions = [0, 0, 0, 0, 0, 0, 0];

    for (const exp of experiences) {
      const raw = exp.startedAt || exp.createdAt;
      const key = raw.slice(0, 10);
      dayHours.set(key, (dayHours.get(key) || 0) + (exp.hours || 1));
      const d = new Date(raw);
      if (!Number.isNaN(d.getTime())) {
        weekdayHours[d.getDay()] += exp.hours || 0;
        weekdaySessions[d.getDay()] += 1;
      }
    }

    const activeDaysSorted = [...dayHours.keys()].sort();
    let longestStreak = 0;
    let run = 0;
    let prevTime: number | null = null;
    for (const iso of activeDaysSorted) {
      const [y, m, d] = iso.split('-').map(Number);
      const t = new Date(y, m - 1, d).getTime();
      if (prevTime != null && Math.round((t - prevTime) / 86400000) === 1) {
        run += 1;
      } else {
        run = 1;
      }
      if (run > longestStreak) longestStreak = run;
      prevTime = t;
    }

    const toLocalIso = (d: Date) =>
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const weeks: { date: string; hours: number }[][] = [];
    const totalDays = 16 * 7;
    const startDate = new Date(today.getTime() - (totalDays - 1) * 86400000);
    startDate.setDate(startDate.getDate() - startDate.getDay());
    const cursor = new Date(startDate);
    let activeDays16w = 0;
    while (cursor <= today) {
      const col: { date: string; hours: number }[] = [];
      for (let d = 0; d < 7; d++) {
        if (cursor > today) break;
        const iso = toLocalIso(cursor);
        const h = dayHours.get(iso) || 0;
        if (h > 0) activeDays16w += 1;
        col.push({ date: iso, hours: h });
        cursor.setDate(cursor.getDate() + 1);
      }
      weeks.push(col);
    }

    let mostActiveWeekday = '—';
    const maxWeekdayVal = Math.max(...weekdayHours, ...weekdaySessions);
    if (maxWeekdayVal > 0) {
      const idx =
        Math.max(...weekdayHours) > 0
          ? weekdayHours.indexOf(Math.max(...weekdayHours))
          : weekdaySessions.indexOf(Math.max(...weekdaySessions));
      mostActiveWeekday = WEEKDAYS[idx];
    }

    // 12-Month Bar Chart
    const now = new Date();
    const months: { key: string; label: string; hours: number; sessions: number }[] = [];
    const monthFmt = new Intl.DateTimeFormat('en-US', { month: 'short' });
    for (let i = 11; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      months.push({ key, label: monthFmt.format(d), hours: 0, sessions: 0 });
    }
    const monthMap = new Map(months.map((m) => [m.key, m]));
    for (const exp of experiences) {
      const raw = exp.startedAt || exp.createdAt;
      const d = new Date(raw);
      if (Number.isNaN(d.getTime())) continue;
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const bucket = monthMap.get(key);
      if (bucket) {
        bucket.hours += exp.hours || 0;
        bucket.sessions += 1;
      }
    }
    const maxMonthHours = Math.max(1, ...months.map((m) => m.hours));
    const hoursLast12m = months.reduce((s, m) => s + m.hours, 0);
    const avgHoursPerMonth = hoursLast12m / 12;
    const peakMonth =
      hoursLast12m > 0
        ? months.reduce((best, cur) => (cur.hours > best.hours ? cur : best), months[0])
        : null;

    const statusCounts = STATUS_ORDER.map((status) => ({
      status,
      label: STATUS_META[status].label,
      color: STATUS_META[status].color,
      count: games.filter((g) => g.status === status).length,
    }));

    const countBy = (getter: (g: GameRecord) => string[], limit = 8) => {
      const map = new Map<string, number>();
      for (const g of games) {
        for (const item of getter(g)) {
          if (!item) continue;
          map.set(item, (map.get(item) || 0) + 1);
        }
      }
      return {
        items: [...map.entries()].sort((a, b) => b[1] - a[1]).slice(0, limit),
        uniqueCount: map.size,
      };
    };

    const genreRes = countBy((g) => g.genres || [], 8);
    const platformRes = countBy((g) => g.platforms || [], 8);
    const formatRes = countBy((g) => (g.format ? [g.format] : []), 8);
    const storefrontRes = countBy((g) => (g.storefront ? [g.storefront] : []), 8);
    const developerRes = countBy((g) => (g.developer ? [g.developer] : []), 8);
    const completionRes = countBy((g) => (g.completionType ? [g.completionType] : []), 6);
    const decadeRes = countBy(
      (g) => {
        if (!g.releaseYear) return [];
        return [`${Math.floor(g.releaseYear / 10) * 10}s`];
      },
      10
    );
    const topDecades = [...decadeRes.items].sort((a, b) => a[0].localeCompare(b[0]));

    // Release year stats
    const years = games
      .map((g) => g.releaseYear)
      .filter((y): y is number => typeof y === 'number' && Number.isFinite(y))
      .sort((a, b) => a - b);
    const avgYear =
      years.length > 0 ? Math.round(years.reduce((s, y) => s + y, 0) / years.length) : null;
    const medianYear =
      years.length > 0 ? years[Math.floor((years.length - 1) / 2)] : null;
    const oldestGame =
      years.length > 0
        ? games.find((g) => g.releaseYear === years[0]) || null
        : null;
    const newestGame =
      years.length > 0
        ? games.find((g) => g.releaseYear === years[years.length - 1]) || null
        : null;

    // Leaderboards
    const mostPlayed = [...games]
      .map((g) => ({ game: g, hours: gameHours.get(g.id) || 0, sessions: gameSessions.get(g.id) || 0 }))
      .filter((r) => r.hours > 0)
      .sort((a, b) => b.hours - a.hours)
      .slice(0, 6);

    const highestRated = [...scored]
      .sort(
        (a, b) =>
          (b.personalScore || 0) - (a.personalScore || 0) ||
          (gameHours.get(b.id) || 0) - (gameHours.get(a.id) || 0)
      )
      .slice(0, 6);

    const bestValue = [...pricedGames]
      .map((g) => {
        const hours = gameHours.get(g.id) || 0;
        const price = g.pricePaid || 0;
        return { game: g, hours, price, cph: hours > 0 && price > 0 ? price / hours : null };
      })
      .filter((r): r is { game: GameRecord; hours: number; price: number; cph: number } => r.cph != null)
      .sort((a, b) => a.cph - b.cph)
      .slice(0, 6);

    // Metadata coverage
    const totalDlcs = games.reduce((sum, g) => sum + (g.dlcs?.length || 0), 0);
    const totalDiaryEntries = games.reduce((sum, g) => sum + (g.diary?.length || 0), 0);
    const verifiedBackups = games.filter((g) => g.preservation?.verifiedBackup).length;
    const coverage = [
      { label: 'Cover Art', count: games.filter((g) => Boolean(g.cover)).length },
      { label: 'Release Year', count: years.length },
      { label: 'Developer', count: games.filter((g) => Boolean(g.developer?.trim())).length },
      { label: 'Publisher', count: games.filter((g) => Boolean(g.publisher?.trim())).length },
      { label: 'Genres', count: games.filter((g) => (g.genres?.length || 0) > 0).length },
      { label: 'Platforms', count: games.filter((g) => (g.platforms?.length || 0) > 0).length },
      { label: 'Personal Score', count: scored.length },
      { label: 'Price Paid', count: pricedGames.length },
      { label: 'Verified Backup', count: verifiedBackups },
    ];

    // Time Estimates Plugin metrics
    const backlogMainEst = backlogGames.reduce(
      (s, g) => s + (g.timeEstimate?.mainHours || 0),
      0
    );
    const backlogCompEst = backlogGames.reduce(
      (s, g) =>
        s +
        (g.timeEstimate?.completionistHours ||
          g.timeEstimate?.extrasHours ||
          g.timeEstimate?.mainHours ||
          0),
      0
    );
    const backlogWithEst = backlogGames.filter(
      (g) => g.timeEstimate?.mainHours != null
    ).length;

    const estTrackedGames = games.filter(
      (g) => g.timeEstimate?.mainHours != null && (gameHours.get(g.id) || 0) > 0
    );
    const estTrackedLogged = estTrackedGames.reduce(
      (s, g) => s + (gameHours.get(g.id) || 0),
      0
    );
    const estTrackedPlanned = estTrackedGames.reduce(
      (s, g) => s + (g.timeEstimate?.mainHours || 0),
      0
    );

    // Franchises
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

    // Score histogram (rounded integer 1..10) + tier buckets
    const scoreHist = Array.from({ length: 10 }, (_, idx) => ({
      score: idx + 1,
      count: 0,
    }));
    const scoreBuckets = [
      { label: '9 – 10', count: 0, color: '#5FB37A' },
      { label: '7 – 8.9', count: 0, color: '#3B93FF' },
      { label: '5 – 6.9', count: 0, color: '#D9A441' },
      { label: '0 – 4.9', count: 0, color: '#D96B6B' },
    ];
    for (const g of scored) {
      const s = g.personalScore ?? 0;
      if (s >= 9) scoreBuckets[0].count++;
      else if (s >= 7) scoreBuckets[1].count++;
      else if (s >= 5) scoreBuckets[2].count++;
      else scoreBuckets[3].count++;

      const bin = Math.max(1, Math.min(10, Math.round(s)));
      scoreHist[bin - 1].count += 1;
    }
    const maxScoreHistCount = Math.max(1, ...scoreHist.map((b) => b.count));

    return {
      totalGames,
      totalHours,
      sessionCount: experiences.length,
      avgSessionHours,
      replayCount,
      completedCount: completedGames.length,
      backlogCount: backlogGames.length,
      playingCount: playingGames.length,
      favoriteCount,
      completionRate,
      avgScore,
      totalSpent,
      hasPrices: pricedGames.length > 0,
      overallCostPerHour,
      avgHoursToBeat,
      weeks,
      activeDays16w,
      longestStreak,
      weekdayHours,
      weekdaySessions,
      mostActiveWeekday,
      months,
      maxMonthHours,
      hoursLast12m,
      avgHoursPerMonth,
      peakMonth,
      statusCounts,
      topGenres: genreRes.items,
      topPlatforms: platformRes.items,
      topFormats: formatRes.items,
      topStorefronts: storefrontRes.items,
      topDevelopers: developerRes.items,
      uniqueDevelopers: developerRes.uniqueCount,
      topCompletionTypes: completionRes.items,
      topDecades,
      avgYear,
      medianYear,
      oldestGame,
      newestGame,
      mostPlayed,
      highestRated,
      bestValue,
      ipRows,
      scoreBuckets,
      scoreHist,
      maxScoreHistCount,
      scoredCount: scored.length,
      totalDlcs,
      totalDiaryEntries,
      verifiedBackups,
      coverage,
      backlogMainEst,
      backlogCompEst,
      backlogWithEst,
      estTrackedCount: estTrackedGames.length,
      estTrackedLogged,
      estTrackedPlanned,
    };
  }, [games, experiences, ips]);

  const heatColor = (h: number) => {
    if (h <= 0) return 'bg-white/[0.04]';
    if (h < 2) return 'bg-[#3B93FF]/30';
    if (h < 6) return 'bg-[#3B93FF]/55';
    if (h < 15) return 'bg-[#3B93FF]/80';
    return 'bg-[#3B93FF]';
  };

  const maxWeekdayHours = Math.max(1, ...stats.weekdayHours);

  return (
    <div className="animate-fade-up space-y-3.5 pb-6 max-w-[1200px] mx-auto">
      {/* Primary KPI Grid */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5">
        <KpiCard
          label="Total Titles"
          value={formatNumber(stats.totalGames)}
          sub={`${formatNumber(stats.playingCount)} playing · ${formatNumber(stats.backlogCount)} backlog`}
        />
        <KpiCard
          label="Completion Rate"
          value={stats.totalGames > 0 ? `${Math.round(stats.completionRate)}%` : '—'}
          sub={`${formatNumber(stats.completedCount)} of ${formatNumber(stats.totalGames)} completed`}
        />
        <KpiCard
          label="Logged Hours"
          value={`${formatNumber(stats.totalHours, 1)}h`}
          sub={`${formatNumber(stats.sessionCount)} sessions${stats.avgSessionHours != null ? ` · avg ${formatNumber(stats.avgSessionHours, 1)}h` : ''}`}
        />
        <KpiCard
          label="Avg Score"
          value={stats.avgScore != null ? formatNumber(stats.avgScore, 1) : '—'}
          sub={`${formatNumber(stats.scoredCount)} rated (${stats.totalGames > 0 ? Math.round((stats.scoredCount / stats.totalGames) * 100) : 0}%)`}
        />
        <KpiCard
          label={stats.hasPrices ? 'Archive Value' : 'Unique Developers'}
          value={
            stats.hasPrices
              ? formatCurrency(stats.totalSpent)
              : formatNumber(stats.uniqueDevelopers)
          }
          sub={
            stats.hasPrices
              ? `${formatNumber(stats.uniqueDevelopers)} developers archived`
              : 'Across cataloged games'
          }
        />
        <KpiCard
          label={stats.overallCostPerHour != null ? 'Cost / Hour' : 'Avg to Complete'}
          value={
            stats.overallCostPerHour != null
              ? formatCurrency(stats.overallCostPerHour)
              : stats.avgHoursToBeat != null
                ? `${formatNumber(stats.avgHoursToBeat, 1)}h`
                : '—'
          }
          sub={
            stats.overallCostPerHour != null
              ? 'Priced titles with logged play'
              : 'Completed titles with hours'
          }
        />
        <KpiCard
          label="Verified Backups"
          value={
            stats.totalGames > 0
              ? `${Math.round((stats.verifiedBackups / stats.totalGames) * 100)}%`
              : '—'
          }
          sub={`${formatNumber(stats.verifiedBackups)} / ${formatNumber(stats.totalGames)} titles verified`}
        />
        <KpiCard
          label="Extras Archived"
          value={formatNumber(stats.totalDlcs)}
          sub={`${formatNumber(stats.totalDiaryEntries)} diary · ${formatNumber(stats.replayCount)} replays`}
        />
      </div>

      {/* Time Estimates Plugin Analytics (only shown when plugin enabled) */}
      {timeEstimatesEnabled && (
        <section className="bg-[#111419] border border-white/[0.08] rounded-lg p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-xs font-semibold text-[#F0F2F4]">
              Time Estimates Summary
            </h2>
            <span className="text-[11px] text-[#6E7681]">Plugin · Local manual estimates</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1">
              <div className="text-[11px] text-[#6E7681]">Backlog Main Story</div>
              <div className="text-lg font-semibold font-num text-[#F0F2F4]">
                {stats.backlogWithEst > 0 ? `${formatNumber(stats.backlogMainEst, 1)}h` : '—'}
              </div>
              <div className="text-[11px] text-[#9CA3AC] font-num">
                {stats.backlogWithEst} / {stats.backlogCount} backlog titles estimated
              </div>
            </div>
            <div className="space-y-1">
              <div className="text-[11px] text-[#6E7681]">Backlog Full Potential</div>
              <div className="text-lg font-semibold font-num text-[#F0F2F4]">
                {stats.backlogWithEst > 0 ? `${formatNumber(stats.backlogCompEst, 1)}h` : '—'}
              </div>
              <div className="text-[11px] text-[#9CA3AC]">
                Using 100% or Extras where available
              </div>
            </div>
            <div className="space-y-1">
              <div className="text-[11px] text-[#6E7681]">Logged vs Estimated</div>
              <div className="text-lg font-semibold font-num text-[#F0F2F4]">
                {stats.estTrackedCount > 0
                  ? `${Math.round((stats.estTrackedLogged / Math.max(1, stats.estTrackedPlanned)) * 100)}%`
                  : '—'}
              </div>
              <div className="text-[11px] text-[#9CA3AC] font-num">
                {stats.estTrackedCount > 0
                  ? `${formatNumber(stats.estTrackedLogged, 1)}h logged / ${formatNumber(stats.estTrackedPlanned, 1)}h est.`
                  : 'No overlapping titles yet'}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Row 2: Activity Heatmap + Day of Week */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
        <section className="lg:col-span-2 bg-[#111419] border border-white/[0.08] rounded-lg p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div>
              <h2 className="text-xs font-semibold text-[#F0F2F4]">
                Session Activity (16 Weeks)
              </h2>
              <p className="text-[11px] text-[#6E7681] font-num">
                {stats.activeDays16w} active · streak {stats.longestStreak}d · peak {stats.mostActiveWeekday}
              </p>
            </div>
            <div className="flex items-center gap-1 text-[10px] text-[#6E7681]">
              <span>Less</span>
              <span className="w-2.5 h-2.5 rounded-[2px] bg-white/[0.04]" />
              <span className="w-2.5 h-2.5 rounded-[2px] bg-[#3B93FF]/30" />
              <span className="w-2.5 h-2.5 rounded-[2px] bg-[#3B93FF]/55" />
              <span className="w-2.5 h-2.5 rounded-[2px] bg-[#3B93FF]/80" />
              <span className="w-2.5 h-2.5 rounded-[2px] bg-[#3B93FF]" />
              <span>More</span>
            </div>
          </div>
          <div className="flex gap-1 overflow-x-auto pb-0.5">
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

        <section className="bg-[#111419] border border-white/[0.08] rounded-lg p-3.5 space-y-2">
          <h2 className="text-xs font-semibold text-[#F0F2F4]">By Day of Week</h2>
          <div className="space-y-1.5">
            {WEEKDAYS.map((day, idx) => {
              const h = stats.weekdayHours[idx];
              const pct = stats.totalHours > 0 ? (h / maxWeekdayHours) * 100 : 0;
              return (
                <div key={day} className="flex items-center gap-2 text-[11px]">
                  <span className="w-7 text-[#9CA3AC] shrink-0">{day}</span>
                  <div className="flex-1 h-1.5 rounded-full bg-[#090B0E] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#3B93FF]"
                      style={{ width: `${Math.min(100, Math.max(0, pct))}%` }}
                    />
                  </div>
                  <span className="w-10 text-right font-num text-[#9CA3AC] shrink-0">
                    {formatNumber(h, 1)}h
                  </span>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* Row 3: 12-Month Bar Chart + Score Histogram */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
        <section className="lg:col-span-2 bg-[#111419] border border-white/[0.08] rounded-lg p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
            <div>
              <h2 className="text-xs font-semibold text-[#F0F2F4]">
                Hours Logged (Last 12 Months)
              </h2>
              <p className="text-[11px] text-[#6E7681] font-num">
                {formatNumber(stats.hoursLast12m, 1)}h total · avg {formatNumber(stats.avgHoursPerMonth, 1)}h/mo
                {stats.peakMonth ? ` · peak ${stats.peakMonth.label}` : ''}
              </p>
            </div>
          </div>

          <div className="h-[116px] flex items-end gap-1.5 sm:gap-2 pt-2 border-b border-white/[0.08]">
            {stats.months.map((m) => {
              const pct = m.hours > 0 ? Math.max(5, (m.hours / stats.maxMonthHours) * 100) : 0;
              return (
                <div
                  key={m.key}
                  className="flex-1 h-full flex flex-col items-center justify-end gap-1 group"
                  title={`${m.label}: ${formatNumber(m.hours, 1)}h (${m.sessions} sessions)`}
                >
                  <span className="text-[9px] text-[#9CA3AC] font-num opacity-0 group-hover:opacity-100 transition-opacity">
                    {m.hours > 0 ? formatNumber(m.hours, 1) : ''}
                  </span>
                  <div className="w-full flex-1 flex items-end justify-center">
                    <div
                      className={`w-full max-w-[26px] rounded-t-sm transition-opacity ${
                        pct > 0 ? 'bg-[#D1D5DB] group-hover:bg-white' : 'bg-white/[0.06]'
                      }`}
                      style={{ height: pct > 0 ? `${pct}%` : '3px' }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
          <div className="flex items-center gap-1.5 sm:gap-2 pt-1.5">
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

        <section className="bg-[#111419] border border-white/[0.08] rounded-lg p-3.5 flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-xs font-semibold text-[#F0F2F4]">Score Histogram</h2>
            <span className="text-[11px] font-num text-[#6E7681]">
              {stats.scoredCount} rated
            </span>
          </div>
          {stats.scoredCount === 0 ? (
            <p className="text-xs text-[#6E7681] py-6 text-center">No scored titles yet.</p>
          ) : (
            <div>
              <div className="h-[116px] flex items-end gap-1 border-b border-white/[0.08]">
                {stats.scoreHist.map((bin) => {
                  const pct =
                    bin.count > 0 ? Math.max(8, (bin.count / stats.maxScoreHistCount) * 100) : 0;
                  const barColor =
                    bin.score >= 9
                      ? '#5FB37A'
                      : bin.score >= 7
                        ? '#3B93FF'
                        : bin.score >= 5
                          ? '#D9A441'
                          : '#D96B6B';
                  return (
                    <div
                      key={bin.score}
                      className="flex-1 h-full flex flex-col items-center justify-end gap-1"
                      title={`Score ${bin.score}: ${bin.count} titles`}
                    >
                      {bin.count > 0 && (
                        <span className="text-[9px] font-num text-[#9CA3AC]">{bin.count}</span>
                      )}
                      <div
                        className="w-full max-w-[20px] rounded-t-sm"
                        style={{
                          height: pct > 0 ? `${pct}%` : '3px',
                          backgroundColor: pct > 0 ? barColor : 'rgba(255,255,255,0.06)',
                        }}
                      />
                    </div>
                  );
                })}
              </div>
              <div className="flex items-center gap-1 pt-1.5">
                {stats.scoreHist.map((bin) => (
                  <div
                    key={`s-${bin.score}`}
                    className="flex-1 text-center text-[10px] font-num text-[#6E7681]"
                  >
                    {bin.score}
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Row 4: Leaderboards */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
        <section className="bg-[#111419] border border-white/[0.08] rounded-lg p-3.5 space-y-2">
          <h2 className="text-xs font-semibold text-[#F0F2F4]">Most Played</h2>
          {stats.mostPlayed.length === 0 ? (
            <p className="text-xs text-[#6E7681] py-3 text-center">No hours logged yet.</p>
          ) : (
            <div className="divide-y divide-white/[0.06]">
              {stats.mostPlayed.map(({ game, hours }) => (
                <button
                  key={game.id}
                  type="button"
                  onClick={() => onOpenGame?.(game.id)}
                  className="w-full flex items-center justify-between gap-3 py-2 text-left hover:bg-[#171B22]/60 px-2 -mx-2 rounded transition-colors cursor-pointer"
                >
                  <span className="text-xs font-medium text-[#F0F2F4] truncate">
                    {game.title}
                  </span>
                  <span className="text-xs font-num text-[#9CA3AC] shrink-0">
                    {formatNumber(hours, 1)}h{' '}
                    <span className="text-[#6E7681]">
                      ({stats.totalHours > 0 ? Math.round((hours / stats.totalHours) * 100) : 0}%)
                    </span>
                  </span>
                </button>
              ))}
            </div>
          )}
        </section>

        <section className="bg-[#111419] border border-white/[0.08] rounded-lg p-4 space-y-2.5">
          <h2 className="text-xs font-semibold text-[#F0F2F4]">Highest Rated</h2>
          {stats.highestRated.length === 0 ? (
            <p className="text-xs text-[#6E7681] py-4 text-center">No ratings yet.</p>
          ) : (
            <div className="divide-y divide-white/[0.06]">
              {stats.highestRated.map((game) => (
                <button
                  key={game.id}
                  type="button"
                  onClick={() => onOpenGame?.(game.id)}
                  className="w-full flex items-center justify-between gap-3 py-2 text-left hover:bg-[#171B22]/60 px-2 -mx-2 rounded transition-colors cursor-pointer"
                >
                  <span className="text-xs font-medium text-[#F0F2F4] truncate">
                    {game.title}
                  </span>
                  <span className="text-xs font-num text-[#7AC491] shrink-0">
                    {formatNumber(game.personalScore || 0, 1)}
                  </span>
                </button>
              ))}
            </div>
          )}
        </section>

        <section className="bg-[#111419] border border-white/[0.08] rounded-lg p-4 space-y-2.5">
          <h2 className="text-xs font-semibold text-[#F0F2F4]">Best Value</h2>
          {stats.bestValue.length === 0 ? (
            <p className="text-xs text-[#6E7681] py-4 text-center">
              Add price and play hours to calculate cost/hour.
            </p>
          ) : (
            <div className="divide-y divide-white/[0.06]">
              {stats.bestValue.map(({ game, cph, hours }) => (
                <button
                  key={game.id}
                  type="button"
                  onClick={() => onOpenGame?.(game.id)}
                  className="w-full flex items-center justify-between gap-3 py-2 text-left hover:bg-[#171B22]/60 px-2 -mx-2 rounded transition-colors cursor-pointer"
                >
                  <span className="text-xs font-medium text-[#F0F2F4] truncate">
                    {game.title}
                  </span>
                  <span className="text-xs font-num text-[#9CA3AC] shrink-0">
                    {formatCurrency(cph)}/h{' '}
                    <span className="text-[#6E7681]">({formatNumber(hours, 0)}h)</span>
                  </span>
                </button>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Row 5: Distribution Breakdowns (4-col compact grid) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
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

        <BreakdownCard title="Completion Types" empty={stats.topCompletionTypes.length === 0}>
          {stats.topCompletionTypes.map(([label, count]) => (
            <BarRow
              key={label}
              label={label}
              count={count}
              pct={stats.totalGames > 0 ? (count / stats.totalGames) * 100 : 0}
              color="#7AC491"
            />
          ))}
        </BreakdownCard>

        <BreakdownCard title="Score Tiers" empty={stats.scoredCount === 0}>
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

      {/* Row 6: Release Era + Catalog Completeness + Top Franchises */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
        <section className="bg-[#111419] border border-white/[0.08] rounded-lg p-3.5 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-xs font-semibold text-[#F0F2F4]">Release Eras</h2>
            {stats.avgYear != null && (
              <span className="text-[10px] font-num text-[#6E7681]">
                avg {stats.avgYear} · med {stats.medianYear}
              </span>
            )}
          </div>
          {stats.topDecades.length === 0 ? (
            <p className="text-xs text-[#6E7681] py-4 text-center">No release years yet.</p>
          ) : (
            <div className="space-y-2">
              {stats.topDecades.map(([era, count]) => (
                <BarRow
                  key={era}
                  label={era}
                  count={count}
                  pct={stats.totalGames > 0 ? (count / stats.totalGames) * 100 : 0}
                  color="#9CA3AC"
                />
              ))}
              {(stats.oldestGame || stats.newestGame) && (
                <div className="grid grid-cols-2 gap-2 pt-2 border-t border-white/[0.06]">
                  {stats.oldestGame && (
                    <button
                      type="button"
                      onClick={() => onOpenGame?.(stats.oldestGame!.id)}
                      className="text-left min-w-0 cursor-pointer"
                    >
                      <div className="text-[10px] text-[#6E7681]">Oldest</div>
                      <div className="text-[11px] font-medium text-[#F0F2F4] truncate">
                        {stats.oldestGame.title}
                      </div>
                      <div className="text-[10px] font-num text-[#9CA3AC]">
                        {stats.oldestGame.releaseYear}
                      </div>
                    </button>
                  )}
                  {stats.newestGame && (
                    <button
                      type="button"
                      onClick={() => onOpenGame?.(stats.newestGame!.id)}
                      className="text-left min-w-0 cursor-pointer"
                    >
                      <div className="text-[10px] text-[#6E7681]">Newest</div>
                      <div className="text-[11px] font-medium text-[#F0F2F4] truncate">
                        {stats.newestGame.title}
                      </div>
                      <div className="text-[10px] font-num text-[#9CA3AC]">
                        {stats.newestGame.releaseYear}
                      </div>
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </section>

        <section className="bg-[#111419] border border-white/[0.08] rounded-lg p-3.5 space-y-2">
          <h2 className="text-xs font-semibold text-[#F0F2F4]">Catalog Completeness</h2>
          <div className="space-y-1.5">
            {stats.coverage.map((item) => (
              <BarRow
                key={item.label}
                label={item.label}
                count={item.count}
                pct={stats.totalGames > 0 ? (item.count / stats.totalGames) * 100 : 0}
                color="#3B93FF"
              />
            ))}
          </div>
        </section>

        <section className="bg-[#111419] border border-white/[0.08] rounded-lg p-3.5 space-y-2">
          <h2 className="text-xs font-semibold text-[#F0F2F4]">Top Franchises</h2>
          {stats.ipRows.length === 0 ? (
            <p className="text-xs text-[#6E7681] py-4 text-center">
              No franchises with linked titles yet.
            </p>
          ) : (
            <div className="divide-y divide-white/[0.06]">
              {stats.ipRows.slice(0, 6).map(({ ip, count, completed, hours, avg }) => (
                <button
                  key={ip.id}
                  type="button"
                  onClick={() => onOpenIp(ip.id)}
                  className="w-full flex items-center justify-between gap-2 py-1.5 hover:bg-[#171B22]/60 px-1.5 -mx-1.5 rounded text-left transition-colors cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-[#F0F2F4] truncate">{ip.name}</div>
                    <div className="text-[10px] text-[#6E7681] font-num">
                      {formatNumber(count)} titles · {formatNumber(completed)} done
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-[11px] font-num text-[#D1D5DB]">
                      {formatNumber(hours, 1)}h
                    </div>
                    {avg != null && (
                      <div className="text-[10px] font-num text-[#6E7681]">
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
    </div>
  );
}

function KpiCard({
  label,
  value,
  sub,
}: {
  label: string;
  value: string;
  sub?: string;
}) {
  return (
    <div className="bg-[#111419] border border-white/[0.08] rounded-lg px-3 py-2">
      <div className="text-[10px] text-[#6E7681]">{label}</div>
      <div className="text-base sm:text-lg font-semibold text-[#F0F2F4] font-num">
        {value}
      </div>
      {sub && <div className="text-[10px] text-[#9CA3AC] truncate">{sub}</div>}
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
    <section className="bg-[#111419] border border-white/[0.08] rounded-lg p-3.5 space-y-2">
      <h2 className="text-xs font-semibold text-[#F0F2F4]">{title}</h2>
      {empty ? (
        <p className="text-[11px] text-[#6E7681] py-3 text-center">No data yet.</p>
      ) : (
        <div className="space-y-1.5">{children}</div>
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
    <div className="space-y-1">
      <div className="flex items-center justify-between gap-2 text-[11px]">
        <span className="text-[#D1D5DB] truncate">{label}</span>
        <span className="text-[#6E7681] font-num shrink-0">
          {formatNumber(count)} ({Math.round(pct)}%)
        </span>
      </div>
      <div className="h-1 rounded-full bg-[#090B0E] overflow-hidden">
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
