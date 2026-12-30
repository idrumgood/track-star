const db = require('./firestore');
const {
    generateId,
    getMonday,
    parseDateId,
    getTrackerMonthDocPath
} = require('../utils/dateUtils');
const {
    sanitizeString,
    sanitizeArray,
    sanitizeColor,
    sanitizeNumber,
    sanitizeDefaultPlan
} = require('../utils/sanitize');
const {
    VALID_MODES,
    VALID_DIRECTIONS,
    createDefaultDay,
    evaluateDayStatus,
    mapDayResponse,
    isDayWin
} = require('../utils/dayEvaluator');

// ---------------------------------------------------------------------------
// Users
// ---------------------------------------------------------------------------

const ensureUser = async (userData) => {
    const { id, email, name, picture } = userData;
    const userRef = db.doc(`users/${id}`);
    const doc = await userRef.get();

    const dataToSet = {
        email,
        name,
        picture,
        lastLogin: new Date().toISOString()
    };

    if (!doc.exists) {
        dataToSet.settings = {
            theme: 'dark'
        };
        await userRef.set(dataToSet);
        return { id, ...dataToSet, settings: dataToSet.settings };
    }

    await userRef.set(dataToSet, { merge: true });
    const existing = doc.data();
    return {
        id,
        ...existing,
        ...dataToSet,
        settings: existing.settings || { theme: 'dark' }
    };
};

const getUserProfile = async (userId) => {
    const doc = await db.doc(`users/${userId}`).get();
    if (!doc.exists) return null;
    const data = doc.data();
    return {
        id: userId,
        ...data,
        settings: data.settings || { theme: 'dark' }
    };
};

const updateUserProfile = async (userId, data) => {
    const userRef = db.doc(`users/${userId}`);
    await userRef.set(data, { merge: true });
    const updated = await userRef.get();
    const updatedData = updated.data() || {};
    return {
        id: userId,
        ...updatedData,
        settings: updatedData.settings || { theme: 'dark' }
    };
};

// ---------------------------------------------------------------------------
// Trackers CRUD
// ---------------------------------------------------------------------------

const getTrackers = async (userId, { includeArchived = false } = {}) => {
    const snapshot = await db.collection(`users/${userId}/trackers`).get();
    const trackers = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));

    const filtered = includeArchived
        ? trackers
        : trackers.filter(t => !t.archived);

    return filtered.sort((a, b) => {
        const orderA = Number.isFinite(a.sortOrder) ? a.sortOrder : 999;
        const orderB = Number.isFinite(b.sortOrder) ? b.sortOrder : 999;
        if (orderA !== orderB) return orderA - orderB;
        return (a.createdAt || '').localeCompare(b.createdAt || '');
    });
};

const getTracker = async (userId, trackerId) => {
    const doc = await db.doc(`users/${userId}/trackers/${trackerId}`).get();
    if (!doc.exists) return null;
    return { id: doc.id, ...doc.data() };
};

const createTracker = async (userId, input) => {
    const name = sanitizeString(input.name, 80);
    if (!name) {
        throw new Error('Tracker name is required');
    }

    const mode = VALID_MODES.includes(input.mode) ? input.mode : 'count';
    const direction = VALID_DIRECTIONS.includes(input.direction)
        ? input.direction
        : 'at_least';

    const existing = await getTrackers(userId, { includeArchived: true });
    const now = new Date().toISOString();

    const trackerDoc = {
        name,
        icon: sanitizeString(input.icon || 'target', 32) || 'target',
        color: sanitizeColor(input.color, '#10b981'),
        mode,
        direction: mode === 'count' ? direction : 'at_least',
        unit: mode === 'count' ? (sanitizeString(input.unit || 'units', 30) || 'units') : '',
        unitSingular: mode === 'count' ? (sanitizeString(input.unitSingular || input.unit || 'unit', 30) || 'unit') : '',
        step: mode === 'count' ? sanitizeNumber(input.step, 1, 0.25, 1000) : 1,
        baselineWeekly: mode === 'count' ? sanitizeNumber(input.baselineWeekly, null, 0, 100000) : null,
        defaultPlan: sanitizeDefaultPlan(input.defaultPlan, mode),
        suggestions: mode === 'activity' ? sanitizeArray(input.suggestions || [], 60) : [],
        archived: false,
        sortOrder: Number.isFinite(input.sortOrder) ? input.sortOrder : existing.length,
        createdAt: now,
        updatedAt: now
    };

    const ref = await db.collection(`users/${userId}/trackers`).add(trackerDoc);
    return { id: ref.id, ...trackerDoc };
};

const updateTracker = async (userId, trackerId, input) => {
    const trackerRef = db.doc(`users/${userId}/trackers/${trackerId}`);
    const existingDoc = await trackerRef.get();
    if (!existingDoc.exists) return null;

    const current = existingDoc.data();
    const mode = current.mode || 'count';
    const updates = { updatedAt: new Date().toISOString() };

    if (input.name !== undefined) {
        const cleanName = sanitizeString(input.name, 80);
        if (cleanName) updates.name = cleanName;
    }
    if (input.icon !== undefined) {
        const cleanIcon = sanitizeString(input.icon, 32);
        if (cleanIcon) updates.icon = cleanIcon;
    }
    if (input.color !== undefined) {
        updates.color = sanitizeColor(input.color, current.color || '#10b981');
    }
    if (input.direction !== undefined && mode === 'count' && VALID_DIRECTIONS.includes(input.direction)) {
        updates.direction = input.direction;
    }
    if (input.unit !== undefined && mode === 'count') {
        updates.unit = sanitizeString(input.unit, 30) || 'units';
    }
    if (input.unitSingular !== undefined && mode === 'count') {
        updates.unitSingular = sanitizeString(input.unitSingular, 30) || updates.unit || current.unit || 'unit';
    }
    if (input.step !== undefined && mode === 'count') {
        updates.step = sanitizeNumber(input.step, 1, 0.25, 1000);
    }
    if (input.baselineWeekly !== undefined && mode === 'count') {
        updates.baselineWeekly = sanitizeNumber(input.baselineWeekly, null, 0, 100000);
    }
    if (input.defaultPlan !== undefined) {
        updates.defaultPlan = sanitizeDefaultPlan(input.defaultPlan, mode);
    }
    if (input.suggestions !== undefined && mode === 'activity') {
        updates.suggestions = sanitizeArray(input.suggestions, 60);
    }
    if (input.archived !== undefined) {
        updates.archived = Boolean(input.archived);
    }
    if (input.sortOrder !== undefined && Number.isFinite(Number(input.sortOrder))) {
        updates.sortOrder = Number(input.sortOrder);
    }

    await trackerRef.set(updates, { merge: true });
    return { id: trackerId, ...current, ...updates };
};

const deleteTracker = async (userId, trackerId) => {
    const trackerRef = db.doc(`users/${userId}/trackers/${trackerId}`);
    const doc = await trackerRef.get();
    if (!doc.exists) return false;

    // Delete month subcollection documents
    const monthsSnap = await db.collection(`users/${userId}/trackers/${trackerId}/months`).get();
    if (monthsSnap && monthsSnap.docs && monthsSnap.docs.length > 0) {
        await Promise.all(monthsSnap.docs.map(m => m.ref.delete()));
    }

    await trackerRef.delete();
    return true;
};

// ---------------------------------------------------------------------------
// Weekly Planning & Daily Logging
// ---------------------------------------------------------------------------

const fetchMonthsMap = async (paths) => {
    const monthsData = {};
    await Promise.all(paths.map(async (path) => {
        const doc = await db.doc(path).get();
        monthsData[path] = (doc.exists && doc.data().days) ? doc.data().days : {};
    }));
    return monthsData;
};

const getTrackerWeek = async (userId, trackerId, date, todayId = generateId(new Date())) => {
    const tracker = await getTracker(userId, trackerId);
    if (!tracker) return null;

    const monday = getMonday(date);
    const sunday = new Date(monday);
    sunday.setUTCDate(monday.getUTCDate() + 6);

    const startMonth = getTrackerMonthDocPath(userId, trackerId, monday);
    const endMonth = getTrackerMonthDocPath(userId, trackerId, sunday);
    const uniqueMonths = [...new Set([startMonth, endMonth])];

    const monthsData = await fetchMonthsMap(uniqueMonths);
    const weekDays = [];

    for (let i = 0; i < 7; i++) {
        const d = new Date(monday);
        d.setUTCDate(monday.getUTCDate() + i);
        const dayDateId = generateId(d);
        const monthPath = getTrackerMonthDocPath(userId, trackerId, d);

        const storedDay = monthsData[monthPath][dayDateId];
        const rawDay = storedDay || createDefaultDay(tracker, dayDateId, d);
        weekDays.push(mapDayResponse(tracker, dayDateId, rawDay, todayId));
    }

    return weekDays;
};

const updateTrackerDay = async (userId, trackerId, dayDateId, data, todayId = generateId(new Date())) => {
    const tracker = await getTracker(userId, trackerId);
    if (!tracker) return null;

    const dateObj = parseDateId(dayDateId);
    const monthPath = getTrackerMonthDocPath(userId, trackerId, dateObj);
    const docRef = db.doc(monthPath);
    const doc = await docRef.get();

    const storedDay = (doc.exists && doc.data().days) ? doc.data().days[dayDateId] : null;
    const dayData = storedDay
        ? { ...createDefaultDay(tracker, dayDateId, dateObj), ...storedDay }
        : createDefaultDay(tracker, dayDateId, dateObj);

    if (data.isOffDay !== undefined) {
        dayData.isOffDay = Boolean(data.isOffDay);
    }

    if (tracker.mode === 'count') {
        if (data.plannedTarget !== undefined) {
            dayData.plannedTarget = sanitizeNumber(data.plannedTarget, 0, 0, 100000);
        }
        if (data.actualValue !== undefined) {
            if (data.actualValue === null) {
                dayData.actualValue = null;
                dayData.logged = false;
            } else {
                dayData.actualValue = sanitizeNumber(data.actualValue, 0, 0, 100000);
                dayData.logged = true;
            }
        }
        if (data.logged !== undefined) {
            dayData.logged = Boolean(data.logged);
            if (dayData.logged && dayData.actualValue === null) {
                dayData.actualValue = 0;
            } else if (!dayData.logged) {
                dayData.actualValue = null;
            }
        }
    } else {
        if (tracker.mode === 'activity' && data.plannedActivity !== undefined) {
            const cleanActivity = sanitizeString(data.plannedActivity, 120);
            dayData.plannedActivity = cleanActivity;

            // Auto-save custom suggestion to the tracker if new
            if (cleanActivity && !(tracker.suggestions || []).includes(cleanActivity)) {
                const updatedSuggestions = [...(tracker.suggestions || []), cleanActivity].slice(0, 60);
                await db.doc(`users/${userId}/trackers/${trackerId}`).set(
                    { suggestions: updatedSuggestions, updatedAt: new Date().toISOString() },
                    { merge: true }
                );
            }
        }

        if (data.status !== undefined) {
            if (data.status === 'completed') {
                dayData.status = 'completed';
                dayData.logged = true;
            } else if (data.status === 'pending' || data.status === 'skipped') {
                dayData.status = data.status;
                dayData.logged = false;
            }
        }

        if (data.logged !== undefined) {
            dayData.logged = Boolean(data.logged);
            dayData.status = dayData.logged ? 'completed' : 'pending';
        }
    }

    if (data.extras !== undefined) {
        dayData.extras = sanitizeArray(data.extras, 20);
    }

    if (data.note !== undefined) {
        dayData.note = sanitizeString(data.note, 300);
    }

    dayData.status = evaluateDayStatus(tracker, dayDateId, dayData, todayId);
    dayData.updatedAt = new Date().toISOString();

    await docRef.set({ days: { [dayDateId]: dayData } }, { merge: true });

    return mapDayResponse(tracker, dayDateId, dayData, todayId);
};

const batchPlanWeek = async (userId, trackerId, daysPayload, todayId = generateId(new Date())) => {
    const tracker = await getTracker(userId, trackerId);
    if (!tracker) return null;

    // Group updates by month document
    const byMonth = {};
    const orderedIds = [];

    for (const item of daysPayload) {
        const dateObj = parseDateId(item.id);
        const monthPath = getTrackerMonthDocPath(userId, trackerId, dateObj);
        if (!byMonth[monthPath]) byMonth[monthPath] = [];
        byMonth[monthPath].push({ item, dateObj });
        orderedIds.push(item.id);
    }

    const monthPaths = Object.keys(byMonth);
    const monthsData = await fetchMonthsMap(monthPaths);
    const newSuggestions = new Set(tracker.suggestions || []);
    let suggestionsChanged = false;
    const savedDaysById = {};

    for (const monthPath of monthPaths) {
        const existingDays = monthsData[monthPath] || {};
        const monthUpdates = { days: {} };

        for (const { item, dateObj } of byMonth[monthPath]) {
            const stored = existingDays[item.id];
            const dayData = stored
                ? { ...createDefaultDay(tracker, item.id, dateObj), ...stored }
                : createDefaultDay(tracker, item.id, dateObj);

            if (item.isOffDay !== undefined) {
                dayData.isOffDay = Boolean(item.isOffDay);
            }
            if (tracker.mode === 'count' && item.plannedTarget !== undefined) {
                dayData.plannedTarget = sanitizeNumber(item.plannedTarget, 0, 0, 100000);
            }
            if (tracker.mode === 'activity' && item.plannedActivity !== undefined) {
                const cleanAct = sanitizeString(item.plannedActivity, 120);
                dayData.plannedActivity = cleanAct;
                if (cleanAct && !newSuggestions.has(cleanAct) && newSuggestions.size < 60) {
                    newSuggestions.add(cleanAct);
                    suggestionsChanged = true;
                }
            }
            if (item.note !== undefined) {
                dayData.note = sanitizeString(item.note, 300);
            }

            dayData.status = evaluateDayStatus(tracker, item.id, dayData, todayId);
            dayData.updatedAt = new Date().toISOString();

            monthUpdates.days[item.id] = dayData;
            savedDaysById[item.id] = mapDayResponse(tracker, item.id, dayData, todayId);
        }

        await db.doc(monthPath).set(monthUpdates, { merge: true });
    }

    if (suggestionsChanged) {
        await db.doc(`users/${userId}/trackers/${trackerId}`).set(
            { suggestions: [...newSuggestions], updatedAt: new Date().toISOString() },
            { merge: true }
        );
    }

    return orderedIds.map(id => savedDaysById[id]);
};

// ---------------------------------------------------------------------------
// Stats & Today Hub
// ---------------------------------------------------------------------------

const getTrackerDaysInRange = async (userId, trackerId, startDate, endDate, todayId = generateId(new Date())) => {
    const tracker = await getTracker(userId, trackerId);
    if (!tracker) return null;

    const start = parseDateId(startDate);
    const end = parseDateId(endDate);

    const monthsToFetch = [];
    const current = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), 1));
    const endMonth = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth(), 1));

    while (current <= endMonth) {
        monthsToFetch.push(getTrackerMonthDocPath(userId, trackerId, current));
        current.setUTCMonth(current.getUTCMonth() + 1);
    }

    const monthsData = await fetchMonthsMap(monthsToFetch);
    const allDays = [];

    for (const path of monthsToFetch) {
        const daysMap = monthsData[path] || {};
        Object.keys(daysMap).sort().forEach(dateId => {
            if (dateId >= startDate && dateId <= endDate) {
                allDays.push(mapDayResponse(tracker, dateId, daysMap[dateId], todayId));
            }
        });
    }

    return allDays;
};

const getTodayOverview = async (userId, todayId = generateId(new Date()), targetDateId = todayId) => {
    const trackers = await getTrackers(userId, { includeArchived: false });
    const activeDateId = (targetDateId && targetDateId <= todayId) ? targetDateId : todayId;

    const todayDate = parseDateId(todayId);
    const activeDate = parseDateId(activeDateId);
    const monday = getMonday(activeDate);
    const sunday = new Date(monday);
    sunday.setUTCDate(monday.getUTCDate() + 6);

    // Recent catch-up window: up to 3 days strictly before todayId (most recent first)
    const recentDates = [];
    for (let offset = 1; offset <= 3; offset++) {
        const d = new Date(todayDate);
        d.setUTCDate(todayDate.getUTCDate() - offset);
        recentDates.push({ dateObj: d, id: generateId(d) });
    }

    const items = await Promise.all(trackers.map(async (tracker) => {
        const monthPathSet = new Set([
            getTrackerMonthDocPath(userId, tracker.id, monday),
            getTrackerMonthDocPath(userId, tracker.id, sunday)
        ]);
        recentDates.forEach(({ dateObj }) => {
            monthPathSet.add(getTrackerMonthDocPath(userId, tracker.id, dateObj));
        });

        const monthsData = await fetchMonthsMap([...monthPathSet]);

        let activeDay = null;
        let plannedTotal = 0;
        let actualTotal = 0;
        let loggedDays = 0;
        let winDays = 0;
        let zeroDays = 0;
        let trackableDays = 0;

        for (let i = 0; i < 7; i++) {
            const d = new Date(monday);
            d.setUTCDate(monday.getUTCDate() + i);
            const id = generateId(d);
            const mPath = getTrackerMonthDocPath(userId, tracker.id, d);
            const stored = monthsData[mPath][id];
            const raw = stored || createDefaultDay(tracker, id, d);
            const mapped = mapDayResponse(tracker, id, raw, todayId);

            if (id === activeDateId) {
                activeDay = mapped;
            }

            if (!mapped.isOffDay) {
                trackableDays++;
                if (tracker.mode === 'count') {
                    plannedTotal += Number(mapped.plannedTarget || 0);
                    if (mapped.logged && mapped.actualValue !== null) {
                        loggedDays++;
                        actualTotal += Number(mapped.actualValue);
                        if (mapped.actualValue === 0) zeroDays++;
                    }
                } else {
                    if (mapped.logged) loggedDays++;
                }

                if (isDayWin(mapped.status)) {
                    winDays++;
                }
            }
        }

        // Collect recent unlogged past days (skip days prior to tracker creation)
        const createdMs = tracker.createdAt ? Date.parse(tracker.createdAt) : NaN;
        const unloggedRecent = [];
        for (const { dateObj, id } of recentDates) {
            if (Number.isFinite(createdMs)) {
                const endOfCatchUpDayMs = Date.parse(`${id}T23:59:59.999Z`);
                if (createdMs > endOfCatchUpDayMs) {
                    continue;
                }
            }
            const mPath = getTrackerMonthDocPath(userId, tracker.id, dateObj);
            const stored = monthsData[mPath][id];
            const raw = stored || createDefaultDay(tracker, id, dateObj);
            const mapped = mapDayResponse(tracker, id, raw, todayId);

            if (!mapped.isOffDay && !mapped.logged && (mapped.status === 'unlogged' || mapped.status === 'skipped')) {
                unloggedRecent.push(mapped);
            }
        }

        return {
            tracker,
            today: activeDay,
            day: activeDay,
            unloggedRecent,
            weekSummary: {
                plannedTotal: Math.round(plannedTotal * 100) / 100,
                actualTotal: Math.round(actualTotal * 100) / 100,
                loggedDays,
                winDays,
                zeroDays,
                trackableDays
            }
        };
    }));

    const catchUpCount = items.reduce((sum, item) => sum + item.unloggedRecent.length, 0);

    return {
        todayId,
        dateId: activeDateId,
        catchUpCount,
        items
    };
};

module.exports = {
    ensureUser,
    getUserProfile,
    updateUserProfile,
    getTrackers,
    getTracker,
    createTracker,
    updateTracker,
    deleteTracker,
    getTrackerWeek,
    updateTrackerDay,
    batchPlanWeek,
    getTrackerDaysInRange,
    getTodayOverview
};
