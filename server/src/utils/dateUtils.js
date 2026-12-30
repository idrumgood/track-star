const getMonday = (d) => {
    const date = new Date(d);
    const day = date.getUTCDay();
    const diff = date.getUTCDate() - day + (day === 0 ? -6 : 1);

    // Create new date in UTC
    return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), diff));
};

const generateId = (dateObj) => {
    const y = dateObj.getUTCFullYear();
    const m = String(dateObj.getUTCMonth() + 1).padStart(2, '0');
    const d = String(dateObj.getUTCDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
};

const parseDateId = (dateId) => {
    return new Date(`${dateId}T12:00:00Z`);
};

const isValidDateId = (str) => {
    if (typeof str !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(str)) return false;
    const d = new Date(`${str}T12:00:00Z`);
    return !isNaN(d.getTime()) && generateId(d) === str;
};

const getRangeMondays = (start, end) => {
    const mondays = [];
    let current = getMonday(start);
    const last = getMonday(end);

    while (current <= last) {
        mondays.push(new Date(current));
        current.setUTCDate(current.getUTCDate() + 7);
    }
    return mondays;
};

const getMonthDocPath = (userId, date) => {
    const d = new Date(date);
    const monthId = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
    return `users/${userId}/months/${monthId}`;
};

const getTrackerMonthDocPath = (userId, trackerId, date) => {
    const d = new Date(date);
    const monthId = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
    return `users/${userId}/trackers/${trackerId}/months/${monthId}`;
};

module.exports = {
    getMonday,
    generateId,
    parseDateId,
    isValidDateId,
    getRangeMondays,
    getMonthDocPath,
    getTrackerMonthDocPath
};
