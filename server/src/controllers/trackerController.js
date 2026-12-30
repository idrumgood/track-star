const store = require('../db/store');
const { isValidDateId, generateId } = require('../utils/dateUtils');

const listTrackers = async (req, res) => {
    try {
        const userId = req.user.id;
        const includeArchived = req.query.includeArchived === 'true';
        const trackers = await store.getTrackers(userId, { includeArchived });
        res.json(trackers);
    } catch (error) {
        console.error('Error listing trackers:', error);
        res.status(500).json({ error: 'Internal Server Error' });
    }
};

const createTracker = async (req, res) => {
    try {
        const userId = req.user.id;
        const {
            name,
            icon,
            color,
            mode,
            direction,
            unit,
            unitSingular,
            step,
            baselineWeekly,
            defaultPlan,
            suggestions,
            sortOrder
        } = req.body || {};

        if (!name || typeof name !== 'string' || !name.trim()) {
            return res.status(400).json({ error: 'Tracker name is required' });
        }

        const tracker = await store.createTracker(userId, {
            name,
            icon,
            color,
            mode,
            direction,
            unit,
            unitSingular,
            step,
            baselineWeekly,
            defaultPlan,
            suggestions,
            sortOrder
        });

        res.status(201).json(tracker);
    } catch (error) {
        if (error.message === 'Tracker name is required') {
            return res.status(400).json({ error: error.message });
        }
        console.error('Error creating tracker:', error);
        res.status(500).json({ error: 'Internal Server Error' });
    }
};

const updateTracker = async (req, res) => {
    try {
        const userId = req.user.id;
        const { trackerId } = req.params;
        const allowedKeys = [
            'name',
            'icon',
            'color',
            'direction',
            'unit',
            'unitSingular',
            'step',
            'baselineWeekly',
            'defaultPlan',
            'suggestions',
            'archived',
            'sortOrder'
        ];

        const payload = {};
        for (const key of allowedKeys) {
            if (req.body && req.body[key] !== undefined) {
                payload[key] = req.body[key];
            }
        }

        if (Object.keys(payload).length === 0) {
            return res.status(400).json({ error: 'No valid fields provided for update' });
        }

        const updated = await store.updateTracker(userId, trackerId, payload);
        if (!updated) {
            return res.status(404).json({ error: 'Tracker not found' });
        }

        res.json(updated);
    } catch (error) {
        console.error('Error updating tracker:', error);
        res.status(500).json({ error: 'Internal Server Error' });
    }
};

const deleteTracker = async (req, res) => {
    try {
        const userId = req.user.id;
        const { trackerId } = req.params;
        const deleted = await store.deleteTracker(userId, trackerId);
        if (!deleted) {
            return res.status(404).json({ error: 'Tracker not found' });
        }
        res.json({ success: true });
    } catch (error) {
        console.error('Error deleting tracker:', error);
        res.status(500).json({ error: 'Internal Server Error' });
    }
};

const getTodayOverview = async (req, res) => {
    try {
        const userId = req.user.id;
        const todayId = isValidDateId(req.query.today)
            ? req.query.today
            : generateId(new Date());

        if (req.query.date !== undefined && !isValidDateId(req.query.date)) {
            return res.status(400).json({ error: 'Invalid date format (expected YYYY-MM-DD)' });
        }

        const dateId = req.query.date && req.query.date <= todayId
            ? req.query.date
            : todayId;

        const overview = await store.getTodayOverview(userId, todayId, dateId);
        res.json(overview);
    } catch (error) {
        console.error('Error fetching today overview:', error);
        res.status(500).json({ error: 'Internal Server Error' });
    }
};

module.exports = {
    listTrackers,
    createTracker,
    updateTracker,
    deleteTracker,
    getTodayOverview
};
