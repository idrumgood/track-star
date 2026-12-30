const store = require('../db/store');
const { isValidDateId, generateId } = require('../utils/dateUtils');
const { sanitizeString, sanitizeArray } = require('../utils/sanitize');

const resolveTodayId = (rawToday) => {
    return isValidDateId(rawToday) ? rawToday : generateId(new Date());
};

const getWeek = async (req, res) => {
    try {
        const userId = req.user.id;
        const { trackerId } = req.params;
        const targetDate = req.query.date ? new Date(req.query.date) : new Date();

        if (isNaN(targetDate.getTime())) {
            return res.status(400).json({ error: 'Invalid date format' });
        }

        const todayId = resolveTodayId(req.query.today);
        const week = await store.getTrackerWeek(userId, trackerId, targetDate, todayId);

        if (!week) {
            return res.status(404).json({ error: 'Tracker not found' });
        }

        res.json(week);
    } catch (error) {
        console.error('Error fetching week:', error);
        res.status(500).json({ error: 'Internal Server Error' });
    }
};

const updateDay = async (req, res) => {
    try {
        const userId = req.user.id;
        const { trackerId, id } = req.params;

        if (!isValidDateId(id)) {
            return res.status(400).json({ error: 'Invalid day ID format (expected YYYY-MM-DD)' });
        }

        const {
            plannedActivity,
            plannedTarget,
            actualValue,
            logged,
            isOffDay,
            status,
            extras,
            note,
            today
        } = req.body || {};

        const sanitizedData = {};

        if (plannedActivity !== undefined) {
            sanitizedData.plannedActivity = sanitizeString(plannedActivity, 120);
        }

        if (plannedTarget !== undefined) {
            const num = Number(plannedTarget);
            if (!Number.isFinite(num) || num < 0) {
                return res.status(400).json({ error: 'plannedTarget must be a non-negative number' });
            }
            sanitizedData.plannedTarget = num;
        }

        if (actualValue !== undefined) {
            if (actualValue === null) {
                sanitizedData.actualValue = null;
            } else {
                const num = Number(actualValue);
                if (!Number.isFinite(num) || num < 0) {
                    return res.status(400).json({ error: 'actualValue must be a non-negative number or null' });
                }
                sanitizedData.actualValue = num;
            }
        }

        if (logged !== undefined) {
            sanitizedData.logged = Boolean(logged);
        }

        if (isOffDay !== undefined) {
            sanitizedData.isOffDay = Boolean(isOffDay);
        }

        if (status !== undefined) {
            const allowedStatuses = ['pending', 'completed', 'skipped'];
            if (allowedStatuses.includes(status)) {
                sanitizedData.status = status;
            }
        }

        if (extras !== undefined) {
            sanitizedData.extras = sanitizeArray(extras, 20);
        }

        if (note !== undefined) {
            sanitizedData.note = sanitizeString(note, 300);
        }

        if (Object.keys(sanitizedData).length === 0) {
            return res.status(400).json({ error: 'No valid fields provided for update' });
        }

        const todayId = resolveTodayId(today || req.query.today);
        const result = await store.updateTrackerDay(userId, trackerId, id, sanitizedData, todayId);

        if (!result) {
            return res.status(404).json({ error: 'Tracker not found' });
        }

        res.json(result);
    } catch (error) {
        console.error('Error updating day:', error);
        res.status(500).json({ error: 'Internal Server Error' });
    }
};

const batchPlanWeek = async (req, res) => {
    try {
        const userId = req.user.id;
        const { trackerId } = req.params;
        const { days, today } = req.body || {};

        if (!Array.isArray(days) || days.length === 0 || days.length > 7) {
            return res.status(400).json({ error: 'days must be a non-empty array of up to 7 day entries' });
        }

        const cleanedDays = [];
        for (const item of days) {
            if (!item || !isValidDateId(item.id)) {
                return res.status(400).json({ error: 'Each day entry must include a valid YYYY-MM-DD id' });
            }
            const entry = { id: item.id };
            if (item.isOffDay !== undefined) entry.isOffDay = Boolean(item.isOffDay);
            if (item.plannedTarget !== undefined) {
                const num = Number(item.plannedTarget);
                if (!Number.isFinite(num) || num < 0) {
                    return res.status(400).json({ error: 'plannedTarget must be a non-negative number' });
                }
                entry.plannedTarget = num;
            }
            if (item.plannedActivity !== undefined) {
                entry.plannedActivity = sanitizeString(item.plannedActivity, 120);
            }
            if (item.note !== undefined) {
                entry.note = sanitizeString(item.note, 300);
            }
            cleanedDays.push(entry);
        }

        const todayId = resolveTodayId(today || req.query.today);
        const updated = await store.batchPlanWeek(userId, trackerId, cleanedDays, todayId);

        if (!updated) {
            return res.status(404).json({ error: 'Tracker not found' });
        }

        res.json(updated);
    } catch (error) {
        console.error('Error batch planning week:', error);
        res.status(500).json({ error: 'Internal Server Error' });
    }
};

module.exports = {
    getWeek,
    updateDay,
    batchPlanWeek
};
