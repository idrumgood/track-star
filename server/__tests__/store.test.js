const store = require('../src/db/store');
const db = require('../src/db/firestore');

jest.mock('../src/db/firestore', () => {
    const mockDoc = {
        get: jest.fn(),
        set: jest.fn(),
        delete: jest.fn()
    };
    const mockCollection = {
        get: jest.fn(),
        add: jest.fn()
    };
    return {
        doc: jest.fn(() => mockDoc),
        collection: jest.fn(() => mockCollection)
    };
});

describe('store.js (Multi-Tracker Firestore)', () => {
    let mockDocRef;
    let mockColRef;

    beforeEach(() => {
        jest.clearAllMocks();
        mockDocRef = db.doc();
        mockColRef = db.collection();
    });

    describe('ensureUser & Profile', () => {
        test('creates user with default dark theme if new', async () => {
            mockDocRef.get.mockResolvedValue({ exists: false });

            const result = await store.ensureUser({
                id: 'user1',
                email: 'test@example.com',
                name: 'Test User',
                picture: 'pic'
            });

            expect(mockDocRef.set).toHaveBeenCalledWith(expect.objectContaining({
                email: 'test@example.com',
                settings: { theme: 'dark' }
            }), { merge: true });
            expect(result.settings.theme).toBe('dark');
        });

        test('merges user data and preserves existing theme', async () => {
            mockDocRef.get.mockResolvedValue({
                exists: true,
                data: () => ({ email: 'old@example.com', settings: { theme: 'light' } })
            });

            const result = await store.ensureUser({
                id: 'user1',
                email: 'new@example.com',
                name: 'New Name',
                picture: ''
            });

            expect(mockDocRef.set).toHaveBeenCalledWith(expect.objectContaining({
                email: 'new@example.com'
            }), { merge: true });
            expect(result.settings.theme).toBe('light');
        });
    });

    describe('Trackers CRUD', () => {
        test('createTracker validates, sanitizes, and stores defaults', async () => {
            mockColRef.get.mockResolvedValue({ docs: [] });
            mockColRef.add.mockResolvedValue({ id: 'trk_1' });

            const created = await store.createTracker('user1', {
                name: '<b>Mindful Drinking</b>',
                icon: '🍷',
                color: '#f59e0b',
                mode: 'count',
                direction: 'at_most',
                unit: 'drinks',
                unitSingular: 'drink',
                baselineWeekly: 14,
                defaultPlan: {
                    '5': { target: 2, isOffDay: false }
                }
            });

            expect(created.id).toBe('trk_1');
            expect(created.name).toBe('Mindful Drinking');
            expect(created.mode).toBe('count');
            expect(created.direction).toBe('at_most');
            expect(created.baselineWeekly).toBe(14);
            expect(created.defaultPlan['5'].target).toBe(2);
            expect(created.defaultPlan['1'].target).toBe(0);
        });

        test('getTrackers filters archived by default and sorts by sortOrder', async () => {
            mockColRef.get.mockResolvedValue({
                docs: [
                    { id: 't2', data: () => ({ name: 'Reading', sortOrder: 2, archived: false }) },
                    { id: 't1', data: () => ({ name: 'Drinks', sortOrder: 0, archived: false }) },
                    { id: 't3', data: () => ({ name: 'Old Habit', sortOrder: 1, archived: true }) }
                ]
            });

            const active = await store.getTrackers('user1');
            expect(active.map(t => t.id)).toEqual(['t1', 't2']);

            const all = await store.getTrackers('user1', { includeArchived: true });
            expect(all.map(t => t.id)).toEqual(['t1', 't3', 't2']);
        });
    });

    describe('getTrackerWeek', () => {
        test('populates 7 days from tracker defaultPlan without writing empty docs', async () => {
            const tracker = {
                name: 'Mindful Drinking',
                mode: 'count',
                direction: 'at_most',
                unit: 'drinks',
                defaultPlan: {
                    '1': { target: 0, isOffDay: false },
                    '2': { target: 0, isOffDay: false },
                    '3': { target: 0, isOffDay: false },
                    '4': { target: 0, isOffDay: false },
                    '5': { target: 2, isOffDay: false },
                    '6': { target: 3, isOffDay: false },
                    '0': { target: 1, isOffDay: false }
                }
            };

            // 1st doc.get = getTracker, 2nd & 3rd = month docs (week spans Dec -> Jan)
            mockDocRef.get
                .mockResolvedValueOnce({ exists: true, id: 'trk_1', data: () => tracker })
                .mockResolvedValueOnce({ exists: false })
                .mockResolvedValueOnce({ exists: false });

            const week = await store.getTrackerWeek('user1', 'trk_1', new Date('2025-12-30T12:00:00Z'), '2025-12-30');

            expect(week).toHaveLength(7);
            expect(week[0].id).toBe('2025-12-29'); // Monday
            expect(week[0].plannedTarget).toBe(0);
            expect(week[0].status).toBe('unlogged'); // Past day for at_most
            expect(week[4].plannedTarget).toBe(2); // Friday
            expect(week[4].status).toBe('pending');
            expect(mockDocRef.set).not.toHaveBeenCalled();
        });
    });

    describe('updateTrackerDay', () => {
        test('evaluates count at_most day as on_target when logged at 0', async () => {
            const tracker = {
                name: 'Mindful Drinking',
                mode: 'count',
                direction: 'at_most',
                defaultPlan: { '2': { target: 0, isOffDay: false } }
            };

            mockDocRef.get
                .mockResolvedValueOnce({ exists: true, id: 'trk_1', data: () => tracker })
                .mockResolvedValueOnce({ exists: false });

            const updated = await store.updateTrackerDay(
                'user1',
                'trk_1',
                '2025-12-30',
                { actualValue: 0, logged: true, note: 'Dry Tuesday!' },
                '2025-12-30'
            );

            expect(updated.status).toBe('on_target');
            expect(updated.actualValue).toBe(0);
            expect(updated.logged).toBe(true);
            expect(updated.note).toBe('Dry Tuesday!');
            expect(mockDocRef.set).toHaveBeenCalled();
        });

        test('evaluates uncompleted past activity day as skipped', async () => {
            const tracker = {
                name: 'Workouts',
                mode: 'activity',
                direction: 'at_least',
                suggestions: ['Run'],
                defaultPlan: {}
            };

            mockDocRef.get
                .mockResolvedValueOnce({ exists: true, id: 'trk_2', data: () => tracker })
                .mockResolvedValueOnce({
                    exists: true,
                    data: () => ({
                        days: {
                            '2025-12-29': {
                                date: '2025-12-29T12:00:00.000Z',
                                status: 'completed',
                                logged: true,
                                isOffDay: false,
                                plannedActivity: 'Run',
                                extras: []
                            }
                        }
                    })
                });

            const updated = await store.updateTrackerDay(
                'user1',
                'trk_2',
                '2025-12-29',
                { status: 'pending' },
                '2025-12-30'
            );

            expect(updated.status).toBe('skipped');
        });
    });

    describe('batchPlanWeek', () => {
        test('groups day updates across month boundary and saves cleanly', async () => {
            const tracker = {
                name: 'Mindful Drinking',
                mode: 'count',
                direction: 'at_most',
                defaultPlan: {}
            };

            mockDocRef.get
                .mockResolvedValueOnce({ exists: true, id: 'trk_1', data: () => tracker })
                .mockResolvedValueOnce({ exists: false })
                .mockResolvedValueOnce({ exists: false });

            const result = await store.batchPlanWeek(
                'user1',
                'trk_1',
                [
                    { id: '2025-12-31', plannedTarget: 2, isOffDay: false },
                    { id: '2026-01-01', plannedTarget: 0, isOffDay: false }
                ],
                '2025-12-30'
            );

            expect(result).toHaveLength(2);
            expect(result[0].plannedTarget).toBe(2);
            expect(result[1].plannedTarget).toBe(0);
            expect(mockDocRef.set).toHaveBeenCalledTimes(2);
        });
    });

    describe('getTrackerDaysInRange', () => {
        test('fetches multiple months spanning year boundary', async () => {
            const tracker = { name: 'Workouts', mode: 'activity', direction: 'at_least' };

            mockDocRef.get
                .mockResolvedValueOnce({ exists: true, id: 'trk_1', data: () => tracker })
                .mockResolvedValueOnce({
                    exists: true,
                    data: () => ({
                        days: {
                            '2025-12-30': { status: 'completed', logged: true, plannedActivity: 'Run' },
                            '2025-12-31': { status: 'pending', logged: false, plannedActivity: 'Yoga' }
                        }
                    })
                })
                .mockResolvedValueOnce({
                    exists: true,
                    data: () => ({
                        days: {
                            '2026-01-01': { isOffDay: true },
                            '2026-01-02': { status: 'completed', logged: true, plannedActivity: 'Walk' }
                        }
                    })
                });

            const result = await store.getTrackerDaysInRange('user1', 'trk_1', '2025-12-30', '2026-01-02', '2026-01-03');

            expect(result).toHaveLength(4);
            expect(result[0].status).toBe('completed');
            expect(result[1].status).toBe('skipped');
            expect(result[2].status).toBe('off_day');
            expect(result[3].status).toBe('completed');
        });
    });

    describe('getTodayOverview', () => {
        test('supports targetDateId (yesterday) and returns recent unlogged catch-up days respecting createdAt', async () => {
            const trackerOld = {
                name: 'Mindful Drinking',
                mode: 'count',
                direction: 'at_most',
                unit: 'drinks',
                archived: false,
                sortOrder: 0,
                createdAt: '2025-12-01T10:00:00.000Z',
                defaultPlan: {
                    '0': { target: 1, isOffDay: false },
                    '1': { target: 0, isOffDay: false },
                    '2': { target: 0, isOffDay: false },
                    '3': { target: 0, isOffDay: false },
                    '4': { target: 1, isOffDay: false },
                    '5': { target: 2, isOffDay: false },
                    '6': { target: 2, isOffDay: false }
                }
            };
            const trackerBrandNew = {
                name: 'Meditation',
                mode: 'binary',
                direction: 'at_least',
                archived: false,
                sortOrder: 1,
                createdAt: '2025-12-30T15:00:00.000Z',
                defaultPlan: {}
            };

            mockColRef.get.mockResolvedValueOnce({
                docs: [
                    { id: 'trk_1', data: () => trackerOld },
                    { id: 'trk_2', data: () => trackerBrandNew }
                ]
            });

            // Mock month docs for both trackers (Dec 2025 & Jan 2026 since week of Dec 30 spans month boundary)
            db.doc.mockImplementation((path) => ({
                get: jest.fn().mockImplementation(async () => {
                    if (path === 'users/user1/trackers/trk_1/months/2025-12') {
                        return {
                            exists: true,
                            data: () => ({
                                days: {
                                    // 2025-12-28 was logged; 2025-12-29 & 2025-12-27 are unlogged
                                    '2025-12-28': {
                                        date: '2025-12-28T12:00:00.000Z',
                                        actualValue: 0,
                                        logged: true,
                                        plannedTarget: 1,
                                        isOffDay: false
                                    }
                                }
                            })
                        };
                    }
                    return { exists: false };
                })
            }));

            const overview = await store.getTodayOverview('user1', '2025-12-30', '2025-12-29');

            expect(overview.todayId).toBe('2025-12-30');
            expect(overview.dateId).toBe('2025-12-29');
            expect(overview.items).toHaveLength(2);

            const drinkingItem = overview.items[0];
            expect(drinkingItem.today.id).toBe('2025-12-29');
            expect(drinkingItem.day.id).toBe('2025-12-29');
            // 2025-12-29 and 2025-12-27 are unlogged; 2025-12-28 was logged
            expect(drinkingItem.unloggedRecent.map(d => d.id)).toEqual(['2025-12-29', '2025-12-27']);

            // Brand new tracker created on 2025-12-30 should NOT flag prior days in catch-up
            const meditationItem = overview.items[1];
            expect(meditationItem.unloggedRecent).toEqual([]);
            expect(overview.catchUpCount).toBe(2);
            // Tracker existed prior to this week (2025-12-29) and last week wasn't reviewed yet
            expect(overview.pendingWeeklyReview).toEqual({
                weekStart: '2025-12-22',
                weekEnd: '2025-12-28'
            });
        });
    });

    describe('getWeeklyReview', () => {
        test('aggregates cross-tracker recap, prior-week deltas, highlights, notes, and next-week drafts', async () => {
            const drinkingTracker = {
                name: 'Mindful Drinking',
                mode: 'count',
                direction: 'at_most',
                unit: 'drinks',
                baselineWeekly: 10,
                archived: false,
                sortOrder: 0,
                defaultPlan: {
                    '0': { target: 1, isOffDay: false },
                    '1': { target: 0, isOffDay: false },
                    '2': { target: 0, isOffDay: false },
                    '3': { target: 0, isOffDay: false },
                    '4': { target: 1, isOffDay: false },
                    '5': { target: 2, isOffDay: false },
                    '6': { target: 2, isOffDay: false }
                }
            };
            const workoutTracker = {
                name: 'Workouts',
                mode: 'activity',
                direction: 'at_least',
                archived: false,
                sortOrder: 1,
                defaultPlan: {
                    '0': { target: null, label: '', isOffDay: true },
                    '1': { target: null, label: 'Strength', isOffDay: false },
                    '2': { target: null, label: 'Run', isOffDay: false },
                    '3': { target: null, label: '', isOffDay: true },
                    '4': { target: null, label: 'Strength', isOffDay: false },
                    '5': { target: null, label: 'Cardio', isOffDay: false },
                    '6': { target: null, label: 'Mobility', isOffDay: false }
                }
            };

            mockColRef.get.mockResolvedValueOnce({
                docs: [
                    { id: 'trk_1', data: () => drinkingTracker },
                    { id: 'trk_2', data: () => workoutTracker }
                ]
            });

            db.doc.mockImplementation((path) => ({
                get: jest.fn().mockImplementation(async () => {
                    if (path === 'users/user1/weeklyReviews/2025-12-22') {
                        return {
                            exists: true,
                            data: () => ({ reflection: 'Solid holiday pacing', completedAt: '2025-12-29T10:00:00.000Z' })
                        };
                    }
                    if (path === 'users/user1/trackers/trk_1/months/2025-12') {
                        return {
                            exists: true,
                            data: () => ({
                                days: {
                                    // Prior week (Dec 15-21): logged 6 drinks
                                    '2025-12-19': { actualValue: 3, logged: true, plannedTarget: 2, isOffDay: false },
                                    '2025-12-20': { actualValue: 3, logged: true, plannedTarget: 2, isOffDay: false },
                                    // Reviewed week (Dec 22-28): logged 3 drinks + 2 dry days + note
                                    '2025-12-22': { actualValue: 0, logged: true, plannedTarget: 0, isOffDay: false, note: 'Easy dry Monday' },
                                    '2025-12-23': { actualValue: 0, logged: true, plannedTarget: 0, isOffDay: false },
                                    '2025-12-26': { actualValue: 1, logged: true, plannedTarget: 2, isOffDay: false },
                                    '2025-12-27': { actualValue: 2, logged: true, plannedTarget: 2, isOffDay: false }
                                }
                            })
                        };
                    }
                    if (path === 'users/user1/trackers/trk_2/months/2025-12') {
                        return {
                            exists: true,
                            data: () => ({
                                days: {
                                    // Prior week: 1 session
                                    '2025-12-15': { status: 'completed', logged: true, plannedActivity: 'Strength', isOffDay: false },
                                    // Reviewed week: 2 sessions + 1 bonus extra
                                    '2025-12-22': { status: 'completed', logged: true, plannedActivity: 'Strength', isOffDay: false, extras: ['Walk'] },
                                    '2025-12-23': { status: 'completed', logged: true, plannedActivity: 'Run', isOffDay: false }
                                }
                            })
                        };
                    }
                    return { exists: false };
                })
            }));

            const result = await store.getWeeklyReview('user1', new Date('2025-12-22T12:00:00Z'), '2025-12-30');

            expect(result.weekStart).toBe('2025-12-22');
            expect(result.weekEnd).toBe('2025-12-28');
            expect(result.nextWeekStart).toBe('2025-12-29');
            expect(result.nextWeekEnd).toBe('2026-01-04');
            expect(result.review.reflection).toBe('Solid holiday pacing');

            const drinkReview = result.trackers[0];
            expect(drinkReview.summary.actualTotal).toBe(3);
            expect(drinkReview.summary.zeroDays).toBe(2);
            expect(drinkReview.summary.deltaActual).toBe(-3); // 3 vs 6 prior week
            expect(drinkReview.summary.baselineDeltaPct).toBe(-70); // 3 vs 10 baseline
            expect(drinkReview.notes).toEqual([
                { id: '2025-12-22', dayName: 'Monday', note: 'Easy dry Monday' }
            ]);
            expect(drinkReview.nextWeekDays).toHaveLength(7);
            expect(drinkReview.nextWeekDays[0].id).toBe('2025-12-29');
            expect(drinkReview.highlights.length).toBeGreaterThan(0);

            const workoutReview = result.trackers[1];
            expect(workoutReview.summary.winDays).toBe(2);
            expect(workoutReview.summary.deltaWinDays).toBe(1);
            expect(workoutReview.summary.extrasCount).toBe(1);

            expect(result.overall.trackersCount).toBe(2);
            expect(result.overall.totalDryDays).toBe(2);
            expect(result.overall.perfectDays).toBe(2); // Mon & Tue won on both trackers
            expect(result.overall.bestDay.dayName).toBe('Monday');
        });
    });
});
