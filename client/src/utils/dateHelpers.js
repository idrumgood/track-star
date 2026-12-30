export const WEEKDAY_ORDER = [1, 2, 3, 4, 5, 6, 0]; // Mon -> Sun

export const WEEKDAY_SHORT = {
    0: 'Sun',
    1: 'Mon',
    2: 'Tue',
    3: 'Wed',
    4: 'Thu',
    5: 'Fri',
    6: 'Sat'
};

export const WEEKDAY_FULL = {
    0: 'Sunday',
    1: 'Monday',
    2: 'Tuesday',
    3: 'Wednesday',
    4: 'Thursday',
    5: 'Friday',
    6: 'Saturday'
};

export const getLocalTodayId = (date = new Date()) => {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
};

export const formatDisplayDate = (dateId) => {
    if (!dateId) return '';
    const d = new Date(`${dateId}T12:00:00Z`);
    return d.toLocaleDateString('en-US', {
        weekday: 'long',
        month: 'long',
        day: 'numeric',
        timeZone: 'UTC'
    });
};

export const getMondayId = (dateId) => {
    const d = new Date(`${dateId}T12:00:00Z`);
    const day = d.getUTCDay();
    const diff = d.getUTCDate() - day + (day === 0 ? -6 : 1);
    const mon = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), diff));
    return mon.toISOString().split('T')[0];
};

export const shiftDateId = (dateId, offsetDays) => {
    const d = new Date(`${dateId}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() + offsetDays);
    return d.toISOString().split('T')[0];
};

export const formatShortRelativeDate = (dateId, todayId = getLocalTodayId()) => {
    if (!dateId) return '';
    if (dateId === todayId) return 'Today';
    if (dateId === shiftDateId(todayId, -1)) return 'Yesterday';
    const d = new Date(`${dateId}T12:00:00Z`);
    const wd = WEEKDAY_SHORT[d.getUTCDay()];
    return `${wd} ${d.getUTCMonth() + 1}/${d.getUTCDate()}`;
};

export const formatWeekRangeLabel = (weekStart, weekEnd) => {
    if (!weekStart || !weekEnd) return '';
    const s = new Date(`${weekStart}T12:00:00Z`);
    const e = new Date(`${weekEnd}T12:00:00Z`);
    const fmt = (d) => d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
    return `${fmt(s)} – ${fmt(e)}`;
};
