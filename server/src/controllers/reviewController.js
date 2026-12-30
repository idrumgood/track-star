const store = require('../db/store');
const { isValidDateId, generateId, parseDateId, getMonday } = require('../utils/dateUtils');
const { sanitizeString } = require('../utils/sanitize');

const resolveTodayId = (rawToday) => {
    return isValidDateId(rawToday) ? rawToday : generateId(new Date());
};

const getWeeklyReview = async (req, res) => {
    try {
        const userId = req.user.id;
        const todayId = resolveTodayId(req.query.today);

        let targetDate;
        if (req.query.date !== undefined) {
            if (!isValidDateId(req.query.date)) {
                return res.status(400).json({ error: 'Invalid date format (expected YYYY-MM-DD)' });
            }
            targetDate = parseDateId(req.query.date);
        } else {
            // Default to the previous week's Monday relative to todayId
            const currentMonday = getMonday(parseDateId(todayId));
            currentMonday.setUTCDate(currentMonday.getUTCDate() - 7);
            targetDate = currentMonday;
        }

        const review = await store.getWeeklyReview(userId, targetDate, todayId);
        res.json(review);
    } catch (error) {
        console.error('Error fetching weekly review:', error);
        res.status(500).json({ error: 'Internal Server Error' });
    }
};

const completeWeeklyReview = async (req, res) => {
    try {
        const userId = req.user.id;
        const { weekStart, reflection, dismissed, plans, today } = req.body || {};

        if (!isValidDateId(weekStart)) {
            return res.status(400).json({ error: 'Valid weekStart (YYYY-MM-DD) is required' });
        }

        const todayId = resolveTodayId(today || req.query.today);
        const now = new Date().toISOString();

        if (dismissed === true) {
            const review = await store.saveWeeklyReviewDoc(userId, weekStart, {
                dismissedAt: now
            });
            return res.json({ review, plannedTrackersCount: 0 });
        }

        const cleanedPlans = [];
        if (plans !== undefined) {
            if (!Array.isArray(plans) || plans.length > 50) {
                return res.status(400).json({ error: 'plans must be an array of tracker week plans' });
            }

            for (const plan of plans) {
                if (!plan || typeof plan.trackerId !== 'string' || !plan.trackerId.trim()) {
                    return res.status(400).json({ error: 'Each plan must include a valid trackerId' });
                }
                if (!Array.isArray(plan.days) || plan.days.length === 0 || plan.days.length > 7) {
                    return res.status(400).json({ error: 'Each plan must include 1 to 7 day entries' });
                }

                const cleanedDays = [];
                for (const item of plan.days) {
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

                cleanedPlans.push({
                    trackerId: plan.trackerId.trim(),
                    days: cleanedDays
                });
            }
        }

        const reviewPayload = {
            completedAt: now
        };
        if (reflection !== undefined) {
            reviewPayload.reflection = sanitizeString(reflection, 500);
        }

        const [review, planResults] = await Promise.all([
            store.saveWeeklyReviewDoc(userId, weekStart, reviewPayload),
            Promise.all(
                cleanedPlans.map(p => store.batchPlanWeek(userId, p.trackerId, p.days, todayId))
            )
        ]);

        const plannedTrackersCount = planResults.filter(Boolean).length;

        res.json({
            review,
            plannedTrackersCount
        });
    } catch (error) {
        console.error('Error completing weekly review:', error);
        res.status(500).json({ error: 'Internal Server Error' });
    }
};

module.exports = {
    getWeeklyReview,
    completeWeeklyReview
};
