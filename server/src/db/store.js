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
        await userRef.set(dataToSet, { merge: true });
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

    // Check if the previous week still needs a Weekly Review (only if at least one tracker existed prior to this week)
    const currentWeekMonday = getMonday(todayDate);
    const hasTrackersBeforeThisWeek = trackers.some(t => {
        if (!t.createdAt) return true;
        const createdMs = Date.parse(t.createdAt);
        return !Number.isFinite(createdMs) || createdMs < currentWeekMonday.getTime();
    });

    let pendingWeeklyReview = null;
    if (hasTrackersBeforeThisWeek) {
        const lastWeekMonday = new Date(currentWeekMonday);
        lastWeekMonday.setUTCDate(currentWeekMonday.getUTCDate() - 7);
        const lastWeekSunday = new Date(currentWeekMonday);
        lastWeekSunday.setUTCDate(currentWeekMonday.getUTCDate() - 1);
        const lastWeekStartId = generateId(lastWeekMonday);
        const lastWeekEndId = generateId(lastWeekSunday);

        const reviewDoc = await getWeeklyReviewDoc(userId, lastWeekStartId);
        if (!reviewDoc || (!reviewDoc.completedAt && !reviewDoc.dismissedAt)) {
            pendingWeeklyReview = {
                weekStart: lastWeekStartId,
                weekEnd: lastWeekEndId
            };
        }
    }

    return {
        todayId,
        dateId: activeDateId,
        catchUpCount,
        pendingWeeklyReview,
        items
    };
};

// ---------------------------------------------------------------------------
// Weekly Review & Cross-Tracker Recap
// ---------------------------------------------------------------------------

const round2 = (n) => Math.round(Number(n || 0) * 100) / 100;

const getWeeklyReviewDoc = async (userId, weekStartId) => {
    const doc = await db.doc(`users/${userId}/weeklyReviews/${weekStartId}`).get();
    if (!doc.exists) return null;
    return { weekStart: weekStartId, ...doc.data() };
};

const saveWeeklyReviewDoc = async (userId, weekStartId, data = {}) => {
    const ref = db.doc(`users/${userId}/weeklyReviews/${weekStartId}`);
    const now = new Date().toISOString();
    const updates = { updatedAt: now };

    if (data.reflection !== undefined) {
        updates.reflection = sanitizeString(data.reflection, 500);
    }
    if (data.completedAt !== undefined) {
        updates.completedAt = data.completedAt;
    }
    if (data.dismissedAt !== undefined) {
        updates.dismissedAt = data.dismissedAt;
    }

    await ref.set(updates, { merge: true });
    const saved = await ref.get();
    return { weekStart: weekStartId, ...(saved.data() || updates) };
};

const summarizeTrackerWeek = (tracker, days) => {
    let plannedTotal = 0;
    let actualTotal = 0;
    let loggedDays = 0;
    let winDays = 0;
    let zeroDays = 0;
    let offDays = 0;
    let trackableDays = 0;
    let overTargetDays = 0;
    let skippedDays = 0;
    let extrasCount = 0;

    for (const d of days) {
        if (Array.isArray(d.extras)) {
            extrasCount += d.extras.length;
        }
        if (d.isOffDay) {
            offDays++;
            continue;
        }
        trackableDays++;

        if (tracker.mode === 'count') {
            plannedTotal += Number(d.plannedTarget || 0);
            if (d.logged && d.actualValue !== null) {
                loggedDays++;
                actualTotal += Number(d.actualValue);
                if (d.actualValue === 0) zeroDays++;
            }
            if (d.status === 'on_target') winDays++;
            else if (d.status === 'over_target') overTargetDays++;
            else if (d.status === 'skipped') skippedDays++;
        } else {
            if (d.logged || d.status === 'completed') {
                loggedDays++;
            }
            if (isDayWin(d.status)) {
                winDays++;
            } else if (d.status === 'skipped') {
                skippedDays++;
            }
        }
    }

    const rateDenom = (tracker.mode === 'count' && tracker.direction === 'at_most' && loggedDays > 0)
        ? loggedDays
        : trackableDays;
    const rate = rateDenom > 0 ? Math.round((winDays / rateDenom) * 100) : 0;

    return {
        plannedTotal: round2(plannedTotal),
        actualTotal: round2(actualTotal),
        loggedDays,
        winDays,
        zeroDays,
        offDays,
        trackableDays,
        overTargetDays,
        skippedDays,
        extrasCount,
        rate
    };
};

const buildTrackerHighlights = (tracker, summary) => {
    const highlights = [];

    if (summary.trackableDays > 0 && summary.winDays === summary.trackableDays) {
        highlights.push({ icon: 'award', label: 'Perfect Week', tone: 'win' });
    }

    if (tracker.mode === 'count' && tracker.direction === 'at_most') {
        if (summary.zeroDays > 0) {
            highlights.push({
                icon: 'check-circle',
                label: `${summary.zeroDays} Dry ${summary.zeroDays === 1 ? 'Day' : 'Days'}`,
                tone: 'win'
            });
        }
        if (summary.baselineDeltaPct !== null && summary.baselineDeltaPct < 0) {
            highlights.push({
                icon: 'trending-down',
                label: `${Math.abs(summary.baselineDeltaPct)}% Below Baseline`,
                tone: 'win'
            });
        }
        if (summary.deltaActual !== null && summary.deltaActual < 0) {
            highlights.push({
                icon: 'trending-down',
                label: `${summary.deltaActual} vs Prior Wk`,
                tone: 'win'
            });
        }
    } else if (tracker.mode === 'count') {
        if (summary.plannedTotal > 0 && summary.actualTotal >= summary.plannedTotal) {
            highlights.push({ icon: 'zap', label: 'Weekly Goal Hit', tone: 'win' });
        }
        if (summary.deltaActual !== null && summary.deltaActual > 0) {
            highlights.push({
                icon: 'trending-up',
                label: `+${summary.deltaActual} vs Prior Wk`,
                tone: 'win'
            });
        }
    } else {
        if (summary.extrasCount > 0) {
            highlights.push({
                icon: 'zap',
                label: `+${summary.extrasCount} Bonus ${summary.extrasCount === 1 ? 'Extra' : 'Extras'}`,
                tone: 'progress'
            });
        }
        if (summary.deltaWinDays > 0) {
            highlights.push({
                icon: 'trending-up',
                label: `+${summary.deltaWinDays} ${summary.deltaWinDays === 1 ? 'Day' : 'Days'} vs Prior Wk`,
                tone: 'win'
            });
        }
    }

    return highlights.slice(0, 3);
};

const getWeeklyReview = async (userId, targetDate, todayId = generateId(new Date())) => {
    const monday = getMonday(targetDate);
    const sunday = new Date(monday);
    sunday.setUTCDate(monday.getUTCDate() + 6);

    const prevMonday = new Date(monday);
    prevMonday.setUTCDate(monday.getUTCDate() - 7);

    const nextMonday = new Date(monday);
    nextMonday.setUTCDate(monday.getUTCDate() + 7);
    const nextSunday = new Date(monday);
    nextSunday.setUTCDate(monday.getUTCDate() + 13);

    const weekStart = generateId(monday);
    const weekEnd = generateId(sunday);
    const nextWeekStart = generateId(nextMonday);
    const nextWeekEnd = generateId(nextSunday);

    const [trackers, reviewDoc] = await Promise.all([
        getTrackers(userId, { includeArchived: false }),
        getWeeklyReviewDoc(userId, weekStart)
    ]);

    const dayWinBuckets = {};
    for (let i = 0; i < 7; i++) {
        const d = new Date(monday);
        d.setUTCDate(monday.getUTCDate() + i);
        const id = generateId(d);
        dayWinBuckets[id] = {
            id,
            dayName: d.toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' }),
            wins: 0,
            trackable: 0
        };
    }

    const trackerEntries = await Promise.all(trackers.map(async (tracker) => {
        // Deduplicate all month doc paths spanning prevMonday..nextSunday
        const monthPaths = new Set();
        for (let offset = -7; offset <= 13; offset++) {
            const d = new Date(monday);
            d.setUTCDate(monday.getUTCDate() + offset);
            monthPaths.add(getTrackerMonthDocPath(userId, tracker.id, d));
        }
        const monthsData = await fetchMonthsMap([...monthPaths]);

        const buildWeekSlice = (startDateObj) => {
            const slice = [];
            for (let i = 0; i < 7; i++) {
                const d = new Date(startDateObj);
                d.setUTCDate(startDateObj.getUTCDate() + i);
                const id = generateId(d);
                const mPath = getTrackerMonthDocPath(userId, tracker.id, d);
                const stored = monthsData[mPath][id];
                const raw = stored || createDefaultDay(tracker, id, d);
                slice.push(mapDayResponse(tracker, id, raw, todayId));
            }
            return slice;
        };

        const priorDays = buildWeekSlice(prevMonday);
        const days = buildWeekSlice(monday);
        const nextWeekDays = buildWeekSlice(nextMonday);

        const currentSum = summarizeTrackerWeek(tracker, days);
        const priorSum = summarizeTrackerWeek(tracker, priorDays);

        const deltaActual = (tracker.mode === 'count' && priorSum.loggedDays > 0 && currentSum.loggedDays > 0)
            ? round2(currentSum.actualTotal - priorSum.actualTotal)
            : null;
        const deltaWinDays = priorSum.loggedDays > 0 ? currentSum.winDays - priorSum.winDays : 0;

        let baselineDeltaPct = null;
        if (tracker.mode === 'count' && currentSum.loggedDays > 0 && tracker.baselineWeekly && Number(tracker.baselineWeekly) > 0) {
            baselineDeltaPct = Math.round(((currentSum.actualTotal - Number(tracker.baselineWeekly)) / Number(tracker.baselineWeekly)) * 100);
        }

        const summary = {
            ...currentSum,
            priorActualTotal: priorSum.actualTotal,
            priorWinDays: priorSum.winDays,
            priorLoggedDays: priorSum.loggedDays,
            priorRate: priorSum.rate,
            deltaActual,
            deltaWinDays,
            baselineDeltaPct
        };

        days.forEach(d => {
            if (!d.isOffDay && dayWinBuckets[d.id]) {
                dayWinBuckets[d.id].trackable++;
                if (isDayWin(d.status)) {
                    dayWinBuckets[d.id].wins++;
                }
            }
        });

        const notes = days
            .filter(d => d.note && d.note.trim())
            .map(d => ({
                id: d.id,
                dayName: d.dayName,
                note: d.note
            }));

        return {
            tracker,
            days,
            nextWeekDays,
            summary,
            highlights: buildTrackerHighlights(tracker, summary),
            notes
        };
    }));

    const totalWins = trackerEntries.reduce((s, e) => s + e.summary.winDays, 0);
    const totalTrackable = trackerEntries.reduce((s, e) => s + e.summary.trackableDays, 0);
    const totalDryDays = trackerEntries.reduce(
        (s, e) => s + (e.tracker.mode === 'count' && e.tracker.direction === 'at_most' ? e.summary.zeroDays : 0),
        0
    );
    const totalExtras = trackerEntries.reduce((s, e) => s + e.summary.extrasCount, 0);
    const hasAtMostTracker = trackerEntries.some(e => e.tracker.mode === 'count' && e.tracker.direction === 'at_most');

    const bucketList = Object.values(dayWinBuckets);
    const perfectDays = bucketList.filter(b => b.trackable > 0 && b.wins === b.trackable).length;

    let bestDay = null;
    for (const b of bucketList) {
        if (b.trackable === 0 || b.wins === 0) continue;
        const winRate = Math.round((b.wins / b.trackable) * 100);
        if (!bestDay || winRate > bestDay.winRate || (winRate === bestDay.winRate && b.wins > bestDay.wins)) {
            bestDay = { id: b.id, dayName: b.dayName, wins: b.wins, trackable: b.trackable, winRate };
        }
    }

    const overallRate = totalTrackable > 0 ? Math.round((totalWins / totalTrackable) * 100) : 0;

    return {
        todayId,
        weekStart,
        weekEnd,
        nextWeekStart,
        nextWeekEnd,
        review: reviewDoc,
        overall: {
            trackersCount: trackerEntries.length,
            overallRate,
            totalWins,
            totalTrackable,
            perfectDays,
            totalDryDays,
            totalExtras,
            hasAtMostTracker,
            bestDay
        },
        trackers: trackerEntries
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
    getTodayOverview,
    getWeeklyReviewDoc,
    saveWeeklyReviewDoc,
    getWeeklyReview
};
