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
    if (h <= 0) return 'bg-[var(--bg-elevated)]';
    if (h < 2) return 'bg-[var(--accent)]/30';
    if (h < 6) return 'bg-[var(--accent)]/55';
    if (h < 15) return 'bg-[var(--accent)]/80';
    return 'bg-[var(--accent)]';
  };

  const maxWeekdayHours = Math.max(1, ...stats.weekdayHours);

  return (
    <div className="animate-fade-up space-y-5 pb-6">
      {/* Primary KPI Grid — clean borderless values without verbose subtext */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-x-6 gap-y-4 pb-4 border-b border-[var(--border-subtle)]">
        <KpiCard label="Titles" value={formatNumber(stats.totalGames)} />
        <KpiCard
          label="Completion"
          value={stats.totalGames > 0 ? `${Math.round(stats.completionRate)}%` : '—'}
        />
        <KpiCard label="Hours" value={`${formatNumber(stats.totalHours, 1)}h`} />
        <KpiCard
          label="Avg Score"
          value={stats.avgScore != null ? formatNumber(stats.avgScore, 1) : '—'}
        />
        <KpiCard
          label={stats.hasPrices ? 'Value' : 'Developers'}
          value={
            stats.hasPrices
              ? formatCurrency(stats.totalSpent)
              : formatNumber(stats.uniqueDevelopers)
          }
        />
        <KpiCard
          label={stats.overallCostPerHour != null ? 'Cost / Hour' : 'Avg to Beat'}
          value={
            stats.overallCostPerHour != null
              ? formatCurrency(stats.overallCostPerHour)
              : stats.avgHoursToBeat != null
                ? `${formatNumber(stats.avgHoursToBeat, 1)}h`
                : '—'
          }
        />
        <KpiCard
          label="Verified Backups"
          value={
            stats.totalGames > 0
              ? `${Math.round((stats.verifiedBackups / stats.totalGames) * 100)}%`
              : '—'
          }
        />
        <KpiCard label="DLCs" value={formatNumber(stats.totalDlcs)} />
      </div>

      {/* Time Estimates Plugin Analytics (only shown when plugin enabled) */}
      {timeEstimatesEnabled && (
        <section className="pb-4 border-b border-[var(--border-subtle)] space-y-2.5">
          <h2 className="text-xs font-semibold text-[var(--text-primary)]">Time Estimates</h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
            <div>
              <div className="text-[11px] text-[var(--text-muted)]">Backlog Main</div>
              <div className="text-lg font-semibold font-num text-[var(--text-primary)]">
                {stats.backlogWithEst > 0 ? `${formatNumber(stats.backlogMainEst, 1)}h` : '—'}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-[var(--text-muted)]">Backlog Full</div>
              <div className="text-lg font-semibold font-num text-[var(--text-primary)]">
                {stats.backlogWithEst > 0 ? `${formatNumber(stats.backlogCompEst, 1)}h` : '—'}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-[var(--text-muted)]">Logged vs Est.</div>
              <div className="text-lg font-semibold font-num text-[var(--text-primary)]">
                {stats.estTrackedCount > 0
                  ? `${Math.round((stats.estTrackedLogged / Math.max(1, stats.estTrackedPlanned)) * 100)}%`
                  : '—'}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Row 2: Activity Heatmap + Weekdays */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 pb-4 border-b border-[var(--border-subtle)]">
        <section className="lg:col-span-2 space-y-2.5">
          <div className="flex items-baseline justify-between gap-2 flex-wrap">
            <h2 className="text-xs font-semibold text-[var(--text-primary)]">Activity (16w)</h2>
            <span className="text-[11px] text-[var(--text-muted)] font-num">
              {stats.activeDays16w}d active · {stats.longestStreak}d streak · {stats.mostActiveWeekday}
            </span>
          </div>
          <div className="flex gap-1 overflow-x-auto pb-0.5">
            {stats.weeks.map((week, wIdx) => (
              <div key={wIdx} className="flex flex-col gap-1 shrink-0">
                {week.map((day) => (
                  <div
                    key={day.date}
                    title={`${day.date}: ${day.hours > 0 ? `${formatNumber(day.hours, 1)}h logged` : 'No sessions'}`}
                    className={`w-3 h-3 rounded-[3px] ${heatColor(day.hours)}`}
                  />
                ))}
              </div>
            ))}
          </div>
        </section>

        <section className="space-y-2">
          <h2 className="text-xs font-semibold text-[var(--text-primary)]">Weekdays</h2>
          <div className="space-y-1.5">
            {WEEKDAYS.map((day, idx) => {
              const h = stats.weekdayHours[idx];
              const pct = stats.totalHours > 0 ? (h / maxWeekdayHours) * 100 : 0;
              return (
                <div key={day} className="flex items-center gap-2 text-[11px]">
                  <span className="w-7 text-[var(--text-secondary)] shrink-0">{day}</span>
                  <div className="flex-1 h-1.5 rounded-full bg-[var(--bg-elevated)] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[var(--accent)]"
                      style={{ width: `${Math.min(100, Math.max(0, pct))}%` }}
                    />
                  </div>
                  <span className="w-10 text-right font-num text-[var(--text-secondary)] shrink-0">
                    {formatNumber(h, 1)}h
                  </span>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* Row 3: 12-Month Bar Chart + Score Histogram */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 pb-4 border-b border-[var(--border-subtle)]">
        <section className="lg:col-span-2">
          <div className="flex items-baseline justify-between gap-2 mb-2">
            <h2 className="text-xs font-semibold text-[var(--text-primary)]">Last 12 Months</h2>
            <span className="text-[11px] text-[var(--text-muted)] font-num">
              {formatNumber(stats.hoursLast12m, 1)}h · avg {formatNumber(stats.avgHoursPerMonth, 1)}h/mo
            </span>
          </div>

          <div className="h-[104px] flex items-end gap-1.5 pt-2 border-b border-[var(--border-subtle)]">
            {stats.months.map((m) => {
              const pct = m.hours > 0 ? Math.max(5, (m.hours / stats.maxMonthHours) * 100) : 0;
              return (
                <div
                  key={m.key}
                  className="flex-1 h-full flex flex-col items-center justify-end gap-1 group"
                  title={`${m.label}: ${formatNumber(m.hours, 1)}h (${m.sessions} sessions)`}
                >
                  <span className="text-[10px] text-[var(--text-secondary)] font-num opacity-0 group-hover:opacity-100 transition-opacity">
                    {m.hours > 0 ? formatNumber(m.hours, 1) : ''}
                  </span>
                  <div className="w-full flex-1 flex items-end justify-center">
                    <div
                      className={`w-full max-w-[24px] rounded-t-sm transition-opacity ${
                        pct > 0
                          ? 'bg-[var(--text-secondary)] group-hover:bg-[var(--accent)]'
                          : 'bg-[var(--bg-elevated)]'
                      }`}
                      style={{ height: pct > 0 ? `${pct}%` : '3px' }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
          <div className="flex items-center gap-1.5 pt-1.5">
            {stats.months.map((m) => (
              <div
                key={`${m.key}-lbl`}
                className="flex-1 text-center text-[10px] text-[var(--text-muted)] truncate"
              >
                {m.label}
              </div>
            ))}
          </div>
        </section>

        <section className="flex flex-col justify-between gap-2">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="text-xs font-semibold text-[var(--text-primary)]">Scores</h2>
            <span className="text-[11px] font-num text-[var(--text-muted)]">
              {stats.scoredCount} rated
            </span>
          </div>
          {stats.scoredCount === 0 ? (
            <p className="text-xs text-[var(--text-muted)] py-6 text-center">No data yet.</p>
          ) : (
            <div>
              <div className="h-[104px] flex items-end gap-1 border-b border-[var(--border-subtle)]">
                {stats.scoreHist.map((bin) => {
                  const pct =
                    bin.count > 0 ? Math.max(8, (bin.count / stats.maxScoreHistCount) * 100) : 0;
                  const barColor =
                    bin.score >= 9
                      ? '#5FB37A'
                      : bin.score >= 7
                        ? 'var(--accent)'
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
                        <span className="text-[10px] font-num text-[var(--text-secondary)]">
                          {bin.count}
                        </span>
                      )}
                      <div
                        className="w-full max-w-[20px] rounded-t-sm"
                        style={{
                          height: pct > 0 ? `${pct}%` : '3px',
                          backgroundColor: pct > 0 ? barColor : 'var(--bg-elevated)',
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
                    className="flex-1 text-center text-[10px] font-num text-[var(--text-muted)]"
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
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 pb-4 border-b border-[var(--border-subtle)]">
        <section className="space-y-1.5">
          <h2 className="text-xs font-semibold text-[var(--text-primary)]">Most Played</h2>
          {stats.mostPlayed.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)] py-2">No data yet.</p>
          ) : (
            <div className="divide-y divide-[var(--border-subtle)]">
              {stats.mostPlayed.map(({ game, hours }) => (
                <button
                  key={game.id}
                  type="button"
                  onClick={() => onOpenGame?.(game.id)}
                  className="w-full flex items-center justify-between gap-3 py-1.5 text-left hover:bg-[var(--bg-surface)]/50 px-2 -mx-2 rounded-md transition-colors cursor-pointer"
                >
                  <span className="text-xs font-medium text-[var(--text-primary)] truncate">
                    {game.title}
                  </span>
                  <span className="text-xs font-num text-[var(--text-secondary)] shrink-0">
                    {formatNumber(hours, 1)}h
                  </span>
                </button>
              ))}
            </div>
          )}
        </section>

        <section className="space-y-1.5">
          <h2 className="text-xs font-semibold text-[var(--text-primary)]">Highest Rated</h2>
          {stats.highestRated.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)] py-2">No data yet.</p>
          ) : (
            <div className="divide-y divide-[var(--border-subtle)]">
              {stats.highestRated.map((game) => (
                <button
                  key={game.id}
                  type="button"
                  onClick={() => onOpenGame?.(game.id)}
                  className="w-full flex items-center justify-between gap-3 py-1.5 text-left hover:bg-[var(--bg-surface)]/50 px-2 -mx-2 rounded-md transition-colors cursor-pointer"
                >
                  <span className="text-xs font-medium text-[var(--text-primary)] truncate">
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

        <section className="space-y-1.5">
          <h2 className="text-xs font-semibold text-[var(--text-primary)]">Best Value</h2>
          {stats.bestValue.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)] py-2">No data yet.</p>
          ) : (
            <div className="divide-y divide-[var(--border-subtle)]">
              {stats.bestValue.map(({ game, cph }) => (
                <button
                  key={game.id}
                  type="button"
                  onClick={() => onOpenGame?.(game.id)}
                  className="w-full flex items-center justify-between gap-3 py-1.5 text-left hover:bg-[var(--bg-surface)]/50 px-2 -mx-2 rounded-md transition-colors cursor-pointer"
                >
                  <span className="text-xs font-medium text-[var(--text-primary)] truncate">
                    {game.title}
                  </span>
                  <span className="text-xs font-num text-[var(--text-secondary)] shrink-0">
                    {formatCurrency(cph)}/h
                  </span>
                </button>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Row 5: Distribution Breakdowns */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-x-6 gap-y-4 pb-4 border-b border-[var(--border-subtle)]">
        <BreakdownCard title="Status">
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

        <BreakdownCard title="Completion" empty={stats.topCompletionTypes.length === 0}>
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

        <BreakdownCard title="Formats" empty={stats.topFormats.length === 0}>
          {stats.topFormats.map(([fmt, count]) => (
            <BarRow
              key={fmt}
              label={fmt}
              count={count}
              pct={stats.totalGames > 0 ? (count / stats.totalGames) * 100 : 0}
              color="var(--text-secondary)"
            />
          ))}
        </BreakdownCard>

        <BreakdownCard title="Storefronts" empty={stats.topStorefronts.length === 0}>
          {stats.topStorefronts.map(([store, count]) => (
            <BarRow
              key={store}
              label={store}
              count={count}
              pct={stats.totalGames > 0 ? (count / stats.totalGames) * 100 : 0}
              color="var(--text-secondary)"
            />
          ))}
        </BreakdownCard>

        <BreakdownCard title="Genres" empty={stats.topGenres.length === 0}>
          {stats.topGenres.map(([genre, count]) => (
            <BarRow
              key={genre}
              label={genre}
              count={count}
              pct={stats.totalGames > 0 ? (count / stats.totalGames) * 100 : 0}
              color="var(--text-secondary)"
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
              color="var(--text-secondary)"
            />
          ))}
        </BreakdownCard>

        <BreakdownCard title="Developers" empty={stats.topDevelopers.length === 0}>
          {stats.topDevelopers.map(([dev, count]) => (
            <BarRow
              key={dev}
              label={dev}
              count={count}
              pct={stats.totalGames > 0 ? (count / stats.totalGames) * 100 : 0}
              color="var(--text-secondary)"
            />
          ))}
        </BreakdownCard>
      </div>

      {/* Row 6: Release Eras + Completeness + Franchises */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <section className="space-y-2">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="text-xs font-semibold text-[var(--text-primary)]">Eras</h2>
            {stats.avgYear != null && (
              <span className="text-[11px] font-num text-[var(--text-muted)]">
                avg {stats.avgYear}
              </span>
            )}
          </div>
          {stats.topDecades.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)] py-2">No data yet.</p>
          ) : (
            <div className="space-y-1.5">
              {stats.topDecades.map(([era, count]) => (
                <BarRow
                  key={era}
                  label={era}
                  count={count}
                  pct={stats.totalGames > 0 ? (count / stats.totalGames) * 100 : 0}
                  color="var(--text-secondary)"
                />
              ))}
              {(stats.oldestGame || stats.newestGame) && (
                <div className="grid grid-cols-2 gap-3 pt-2 border-t border-[var(--border-subtle)]">
                  {stats.oldestGame && (
                    <button
                      type="button"
                      onClick={() => onOpenGame?.(stats.oldestGame!.id)}
                      className="text-left min-w-0 cursor-pointer"
                    >
                      <div className="text-[10px] text-[var(--text-muted)]">Oldest</div>
                      <div className="text-xs font-medium text-[var(--text-primary)] truncate">
                        {stats.oldestGame.title}
                      </div>
                    </button>
                  )}
                  {stats.newestGame && (
                    <button
                      type="button"
                      onClick={() => onOpenGame?.(stats.newestGame!.id)}
                      className="text-left min-w-0 cursor-pointer"
                    >
                      <div className="text-[10px] text-[var(--text-muted)]">Newest</div>
                      <div className="text-xs font-medium text-[var(--text-primary)] truncate">
                        {stats.newestGame.title}
                      </div>
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </section>

        <section className="space-y-2">
          <h2 className="text-xs font-semibold text-[var(--text-primary)]">Completeness</h2>
          <div className="space-y-1.5">
            {stats.coverage.map((item) => (
              <BarRow
                key={item.label}
                label={item.label}
                count={item.count}
                pct={stats.totalGames > 0 ? (item.count / stats.totalGames) * 100 : 0}
                color="var(--accent)"
              />
            ))}
          </div>
        </section>

        <section className="space-y-2">
          <h2 className="text-xs font-semibold text-[var(--text-primary)]">Franchises</h2>
          {stats.ipRows.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)] py-2">No data yet.</p>
          ) : (
            <div className="divide-y divide-[var(--border-subtle)]">
              {stats.ipRows.slice(0, 6).map(({ ip, count, hours }) => (
                <button
                  key={ip.id}
                  type="button"
                  onClick={() => onOpenIp(ip.id)}
                  className="w-full flex items-center justify-between gap-2 py-1.5 hover:bg-[var(--bg-surface)]/50 px-2 -mx-2 rounded-md text-left transition-colors cursor-pointer"
                >
                  <span className="text-xs font-medium text-[var(--text-primary)] truncate">
                    {ip.name}
                  </span>
                  <span className="text-xs font-num text-[var(--text-secondary)] shrink-0">
                    {formatNumber(count)} · {formatNumber(hours, 1)}h
                  </span>
                </button>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

function KpiCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="space-y-0.5">
      <div className="text-[11px] text-[var(--text-muted)]">{label}</div>
      <div className="text-lg sm:text-xl font-semibold text-[var(--text-primary)] font-num leading-tight">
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
    <section className="space-y-2">
      <h2 className="text-xs font-semibold text-[var(--text-primary)]">{title}</h2>
      {empty ? (
        <p className="text-[11px] text-[var(--text-muted)] py-1">No data yet.</p>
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
        <span className="text-[var(--text-primary)] truncate">{label}</span>
        <span className="text-[var(--text-muted)] font-num shrink-0">
          {formatNumber(count)}
        </span>
      </div>
      <div className="h-1 rounded-full bg-[var(--bg-elevated)] overflow-hidden">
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
