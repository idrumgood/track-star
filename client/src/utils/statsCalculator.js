import { getLocalTodayId, getMondayId, WEEKDAY_ORDER, WEEKDAY_SHORT } from './dateHelpers';

const isWinDay = (day) => day.status === 'completed' || day.status === 'on_target';

const isOffDay = (day) => Boolean(day.isOffDay || day.isRestDay || day.status === 'off_day');

const round2 = (n) => Math.round(Number(n || 0) * 100) / 100;

export const calculateStats = (rawDays, startDate, endDate, tracker = null, todayId = getLocalTodayId()) => {
    const mode = tracker?.mode || 'activity';
    const direction = tracker?.direction || 'at_least';

    const daysInRange = (rawDays || []).filter(d => d.id >= startDate && d.id <= endDate);

    const summary = {
        totalDays: daysInRange.length,
        completed: 0,
        onTarget: 0,
        overTarget: 0,
        partial: 0,
        skipped: 0,
        unlogged: 0,
        offDays: 0,
        restDays: 0, // alias kept for compatibility
        loggedDays: 0,
        zeroDays: 0,
        extraActivitiesCount: 0,
        totalActual: 0,
        totalPlanned: 0,
        weeklyAverage: 0,
        baselineDeltaPct: null,
        consistency: 0
    };

    const activitiesMap = {};
    const weeksMap = {};
    const weekdayBuckets = {};
    WEEKDAY_ORDER.forEach(w => {
        weekdayBuckets[w] = { sum: 0, wins: 0, count: 0 };
    });

    daysInRange.forEach(day => {
        const off = isOffDay(day);
        const mondayKey = getMondayId(day.id);
        if (!weeksMap[mondayKey]) {
            weeksMap[mondayKey] = {
                weekStart: mondayKey,
                planned: 0,
                actual: 0,
                wins: 0,
                trackable: 0,
                logged: 0
            };
        }
        const wk = weeksMap[mondayKey];
        const wd = new Date(`${day.id}T12:00:00Z`).getUTCDay();
        const bucket = weekdayBuckets[wd];

        if (off) {
            summary.offDays++;
            summary.restDays++;
        } else {
            wk.trackable++;

            if (mode === 'count') {
                const planned = Number(day.plannedTarget || 0);
                summary.totalPlanned += planned;
                wk.planned += planned;

                if (day.logged && day.actualValue !== null && day.actualValue !== undefined) {
                    const actual = Number(day.actualValue);
                    summary.loggedDays++;
                    summary.totalActual += actual;
                    wk.logged++;
                    wk.actual += actual;

                    if (actual === 0) summary.zeroDays++;

                    if (bucket) {
                        bucket.sum += actual;
                        bucket.count++;
                    }
                }

                if (day.status === 'on_target') {
                    summary.onTarget++;
                    summary.completed++;
                    wk.wins++;
                    if (bucket) bucket.wins++;
                } else if (day.status === 'over_target') {
                    summary.overTarget++;
                } else if (day.status === 'partial') {
                    summary.partial++;
                } else if (day.status === 'unlogged') {
                    summary.unlogged++;
                } else if (day.status === 'skipped') {
                    summary.skipped++;
                }
            } else {
                if (bucket) bucket.count++;
                if (day.status === 'completed') {
                    summary.completed++;
                    summary.onTarget++;
                    summary.loggedDays++;
                    wk.wins++;
                    wk.logged++;
                    if (bucket) bucket.wins++;
                    if (day.plannedActivity) {
                        activitiesMap[day.plannedActivity] = (activitiesMap[day.plannedActivity] || 0) + 1;
                    }
                } else if (day.status === 'skipped') {
                    summary.skipped++;
                }
            }
        }

        if (Array.isArray(day.extras) && day.extras.length > 0) {
            summary.extraActivitiesCount += day.extras.length;
            day.extras.forEach(extra => {
                const name = typeof extra === 'string' ? extra : extra?.name;
                if (name) {
                    activitiesMap[name] = (activitiesMap[name] || 0) + 1;
                }
            });
        }
    });

    summary.totalActual = round2(summary.totalActual);
    summary.totalPlanned = round2(summary.totalPlanned);

    // Consistency %:
    // For count/at_most, calculate over logged trackable days if available; otherwise all trackable days
    const trackableDays = summary.totalDays - summary.offDays;
    if (mode === 'count' && direction === 'at_most') {
        const denom = summary.loggedDays > 0 ? summary.loggedDays : trackableDays;
        summary.consistency = denom > 0 ? Math.round((summary.onTarget / denom) * 100) : 0;
    } else {
        summary.consistency = trackableDays > 0 ? Math.round((summary.completed / trackableDays) * 100) : 0;
    }

    // Weekly trends sorted chronologically
    const weeklyTrend = Object.values(weeksMap)
        .sort((a, b) => a.weekStart.localeCompare(b.weekStart))
        .map(w => ({
            weekStart: w.weekStart,
            label: w.weekStart.slice(5),
            planned: round2(w.planned),
            actual: round2(w.actual),
            logged: w.logged,
            completionPct: w.trackable > 0 ? Math.round((w.wins / w.trackable) * 100) : 0
        }));

    // Weekly average across weeks that have logged data (for count mode)
    const activeWeeks = weeklyTrend.filter(w => w.logged > 0);
    if (mode === 'count' && activeWeeks.length > 0) {
        const avg = activeWeeks.reduce((acc, w) => acc + w.actual, 0) / activeWeeks.length;
        summary.weeklyAverage = round2(avg);

        if (tracker?.baselineWeekly && Number(tracker.baselineWeekly) > 0) {
            const baseline = Number(tracker.baselineWeekly);
            summary.baselineDeltaPct = Math.round(((summary.weeklyAverage - baseline) / baseline) * 100);
        }
    }

    // Day-of-week breakdown (Mon -> Sun)
    const dayOfWeekBreakdown = WEEKDAY_ORDER.map(wd => {
        const b = weekdayBuckets[wd];
        return {
            weekday: wd,
            label: WEEKDAY_SHORT[wd],
            average: b.count > 0 ? round2(b.sum / b.count) : 0,
            winRate: b.count > 0 ? Math.round((b.wins / b.count) * 100) : 0
        };
    });

    const streaks = calculateStreaks(rawDays || [], todayId);

    const activities = Object.entries(activitiesMap)
        .map(([name, count]) => ({ name, count }))
        .sort((a, b) => b.count - a.count);

    return {
        summary,
        streaks,
        activities,
        weeklyTrend,
        dayOfWeekBreakdown,
        rawDays: daysInRange
    };
};

const calculateStreaks = (allDays, todayId) => {
    const sorted = [...allDays].sort((a, b) => a.id.localeCompare(b.id));

    let longestStreak = 0;
    let tempStreak = 0;

    sorted.forEach(day => {
        if (day.id > todayId) return;

        if (isWinDay(day) || isOffDay(day)) {
            tempStreak++;
        } else if (
            day.status === 'skipped' ||
            day.status === 'over_target' ||
            day.status === 'unlogged' ||
            (day.status === 'partial' && day.id < todayId)
        ) {
            longestStreak = Math.max(longestStreak, tempStreak);
            tempStreak = 0;
        }
    });

    longestStreak = Math.max(longestStreak, tempStreak);

    // Current streak walking backwards from today (skip today if still pending so morning doesn't wipe streak)
    let currentStreak = 0;
    for (let i = sorted.length - 1; i >= 0; i--) {
        const day = sorted[i];
        if (day.id > todayId) continue;
        if (day.id === todayId && (day.status === 'pending' || day.status === 'partial')) {
            continue;
        }

        if (isWinDay(day) || isOffDay(day)) {
            currentStreak++;
        } else {
            break;
        }
    }

    return {
        current: currentStreak,
        longest: longestStreak
    };
};
