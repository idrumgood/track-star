const store = require('../db/store');
const { isValidDateId, generateId } = require('../utils/dateUtils');

const getStats = async (req, res) => {
    try {
        const userId = req.user.id;
        const { trackerId } = req.params;
        const { start, end, today } = req.query;

        if (!start || !end) {
            return res.status(400).json({ error: 'Missing start or end date' });
        }

        if (!isValidDateId(start) || !isValidDateId(end)) {
            return res.status(400).json({ error: 'Invalid start or end date format' });
        }

        const todayId = isValidDateId(today) ? today : generateId(new Date());
        const days = await store.getTrackerDaysInRange(userId, trackerId, start, end, todayId);

        if (days === null) {
            return res.status(404).json({ error: 'Tracker not found' });
        }

        res.json({
            rawDays: days
        });
    } catch (error) {
        console.error('Error fetching stats:', error);
        res.status(500).json({ error: 'Internal Server Error' });
    }
};

module.exports = { getStats };
