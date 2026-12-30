const CACHE_PREFIX = 'ts_stats_cache_v2_';

export const getCacheKey = (userId, trackerId, yearMonth) =>
    `${CACHE_PREFIX}${userId}_${trackerId}_${yearMonth}`;

export const getMonthFromCache = (userId, trackerId, yearMonth) => {
    const data = localStorage.getItem(getCacheKey(userId, trackerId, yearMonth));
    if (!data) return null;
    try {
        return JSON.parse(data);
    } catch (e) {
        console.error('Failed to parse stats cache', e);
        return null;
    }
};

export const saveMonthToCache = (userId, trackerId, yearMonth, days) => {
    localStorage.setItem(getCacheKey(userId, trackerId, yearMonth), JSON.stringify(days));
};

export const invalidateMonthCache = (userId, trackerId, date) => {
    if (!userId || !trackerId || !date) return;
    const d = typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date)
        ? new Date(`${date}T12:00:00Z`)
        : new Date(date);
    if (isNaN(d.getTime())) return;
    const yearMonth = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
    localStorage.removeItem(getCacheKey(userId, trackerId, yearMonth));
};

export const invalidateTrackerCache = (userId, trackerId) => {
    const prefix = `${CACHE_PREFIX}${userId}_${trackerId}_`;
    Object.keys(localStorage).forEach(key => {
        if (key.startsWith(prefix)) {
            localStorage.removeItem(key);
        }
    });
};

export const invalidateAllCache = () => {
    Object.keys(localStorage).forEach(key => {
        if (key.startsWith(CACHE_PREFIX) || key.startsWith('ts_stats_cache_v1_')) {
            localStorage.removeItem(key);
        }
    });
};
