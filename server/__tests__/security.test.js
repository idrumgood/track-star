const { updateDay, batchPlanWeek } = require('../src/controllers/weekController');
const { getStats } = require('../src/controllers/statsController');
const { createTracker, updateTracker, getTodayOverview } = require('../src/controllers/trackerController');
const { getWeeklyReview, completeWeeklyReview } = require('../src/controllers/reviewController');
const store = require('../src/db/store');

jest.mock('../src/db/store');

describe('Security and Validation', () => {
    let req, res;

    beforeEach(() => {
        jest.clearAllMocks();
        req = {
            user: { id: 'user123' },
            params: { trackerId: 'trk_1', id: '2025-12-30' },
            body: {},
            query: {}
        };
        res = {
            json: jest.fn(),
            status: jest.fn().mockReturnThis()
        };
    });

    describe('trackerController', () => {
        test('rejects creating tracker without name', async () => {
            req.body = { mode: 'count' };
            await createTracker(req, res);
            expect(res.status).toHaveBeenCalledWith(400);
            expect(store.createTracker).not.toHaveBeenCalled();
        });

        test('whitelists allowed tracker update fields', async () => {
            req.body = { name: 'Hydration', isAdmin: true };
            store.updateTracker.mockResolvedValue({ id: 'trk_1', name: 'Hydration' });

            await updateTracker(req, res);

            expect(store.updateTracker).toHaveBeenCalledWith('user123', 'trk_1', { name: 'Hydration' });
        });

        test('getTodayOverview rejects invalid date param and clamps future date to today', async () => {
            req.query = { today: '2025-12-30', date: 'bad-date' };
            await getTodayOverview(req, res);
            expect(res.status).toHaveBeenCalledWith(400);
            expect(store.getTodayOverview).not.toHaveBeenCalled();

            res.status.mockClear();
            req.query = { today: '2025-12-30', date: '2026-01-05' };
            store.getTodayOverview.mockResolvedValue({ todayId: '2025-12-30', dateId: '2025-12-30', items: [] });
            await getTodayOverview(req, res);
            expect(store.getTodayOverview).toHaveBeenCalledWith('user123', '2025-12-30', '2025-12-30');

            req.query = { today: '2025-12-30', date: '2025-12-29' };
            await getTodayOverview(req, res);
            expect(store.getTodayOverview).toHaveBeenCalledWith('user123', '2025-12-30', '2025-12-29');
        });
    });

    describe('weekController.updateDay', () => {
        test('whitelists allowed fields and ignores malicious ones', async () => {
            req.body = {
                plannedActivity: 'Running',
                isAdmin: true,
                otherField: 'malicious'
            };
            store.updateTrackerDay.mockResolvedValue({ id: '2025-12-30', plannedActivity: 'Running' });

            await updateDay(req, res);

            expect(store.updateTrackerDay).toHaveBeenCalledWith(
                'user123',
                'trk_1',
                '2025-12-30',
                { plannedActivity: 'Running' },
                expect.any(String)
            );
        });

        test('sanitizes HTML from plannedActivity and note', async () => {
            req.body = {
                plannedActivity: '<script>alert("xss")</script>Gym',
                note: '<b>Great</b> session'
            };
            store.updateTrackerDay.mockResolvedValue({ id: '2025-12-30', plannedActivity: 'Gym', note: 'Great session' });

            await updateDay(req, res);

            expect(store.updateTrackerDay).toHaveBeenCalledWith(
                'user123',
                'trk_1',
                '2025-12-30',
                { plannedActivity: 'Gym', note: 'Great session' },
                expect.any(String)
            );
        });

        test('sanitizes HTML from extras array', async () => {
            req.body = {
                extras: ['<button>Click</button> Stretching', 'Yoga']
            };
            store.updateTrackerDay.mockResolvedValue({ id: '2025-12-30', extras: ['Click Stretching', 'Yoga'] });

            await updateDay(req, res);

            expect(store.updateTrackerDay).toHaveBeenCalledWith(
                'user123',
                'trk_1',
                '2025-12-30',
                { extras: ['Click Stretching', 'Yoga'] },
                expect.any(String)
            );
        });

        test('rejects invalid day ID or negative numeric values', async () => {
            req.params.id = 'not-a-date';
            req.body = { actualValue: 1 };
            await updateDay(req, res);
            expect(res.status).toHaveBeenCalledWith(400);

            req.params.id = '2025-12-30';
            req.body = { actualValue: -5 };
            await updateDay(req, res);
            expect(res.status).toHaveBeenCalledWith(400);
        });

        test('returns 400 if no valid fields provided', async () => {
            req.body = { invalidField: 'test' };

            await updateDay(req, res);

            expect(res.status).toHaveBeenCalledWith(400);
            expect(store.updateTrackerDay).not.toHaveBeenCalled();
        });
    });

    describe('weekController.batchPlanWeek', () => {
        test('rejects empty or invalid day payloads', async () => {
            req.body = { days: [] };
            await batchPlanWeek(req, res);
            expect(res.status).toHaveBeenCalledWith(400);

            req.body = { days: [{ id: 'bad-id', plannedTarget: 1 }] };
            await batchPlanWeek(req, res);
            expect(res.status).toHaveBeenCalledWith(400);
        });
    });

    describe('statsController.getStats', () => {
        test('returns 400 for invalid date format', async () => {
            req.query = { start: 'not-a-date', end: '2025-12-31' };

            await getStats(req, res);

            expect(res.status).toHaveBeenCalledWith(400);
            expect(res.json).toHaveBeenCalledWith({ error: 'Invalid start or end date format' });
        });
    });

    describe('reviewController', () => {
        test('getWeeklyReview rejects invalid date format and defaults to previous week', async () => {
            req.query = { today: '2025-12-30', date: 'bad-date' };
            await getWeeklyReview(req, res);
            expect(res.status).toHaveBeenCalledWith(400);
            expect(store.getWeeklyReview).not.toHaveBeenCalled();

            res.status.mockClear();
            req.query = { today: '2025-12-30' }; // Tuesday -> current Mon 12/29 -> prev Mon 12/22
            store.getWeeklyReview.mockResolvedValue({ weekStart: '2025-12-22', trackers: [] });
            await getWeeklyReview(req, res);
            expect(store.getWeeklyReview).toHaveBeenCalledWith(
                'user123',
                new Date('2025-12-22T00:00:00.000Z'),
                '2025-12-30'
            );
        });

        test('completeWeeklyReview validates payload, sanitizes reflection, and saves batch plans', async () => {
            req.body = { weekStart: 'invalid' };
            await completeWeeklyReview(req, res);
            expect(res.status).toHaveBeenCalledWith(400);

            res.status.mockClear();
            req.body = {
                weekStart: '2025-12-22',
                reflection: '<script>x</script>Great week',
                plans: [
                    {
                        trackerId: 'trk_1',
                        days: [{ id: '2025-12-29', plannedTarget: 1, isOffDay: false }]
                    }
                ],
                today: '2025-12-30'
            };
            store.saveWeeklyReviewDoc.mockResolvedValue({ weekStart: '2025-12-22', reflection: 'Great week' });
            store.batchPlanWeek.mockResolvedValue([{ id: '2025-12-29' }]);

            await completeWeeklyReview(req, res);

            expect(store.saveWeeklyReviewDoc).toHaveBeenCalledWith(
                'user123',
                '2025-12-22',
                expect.objectContaining({ reflection: 'Great week', completedAt: expect.any(String) })
            );
            expect(store.batchPlanWeek).toHaveBeenCalledWith(
                'user123',
                'trk_1',
                [{ id: '2025-12-29', plannedTarget: 1, isOffDay: false }],
                '2025-12-30'
            );
            expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ plannedTrackersCount: 1 }));
        });

        test('completeWeeklyReview supports dismissing prompt', async () => {
            req.body = { weekStart: '2025-12-22', dismissed: true };
            store.saveWeeklyReviewDoc.mockResolvedValue({ weekStart: '2025-12-22', dismissedAt: 'now' });

            await completeWeeklyReview(req, res);

            expect(store.saveWeeklyReviewDoc).toHaveBeenCalledWith(
                'user123',
                '2025-12-22',
                expect.objectContaining({ dismissedAt: expect.any(String) })
            );
            expect(store.batchPlanWeek).not.toHaveBeenCalled();
        });
    });
});
