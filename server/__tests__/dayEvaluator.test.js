const { evaluateDayStatus, createDefaultDay, mapDayResponse, isDayWin } = require('../src/utils/dayEvaluator');

describe('dayEvaluator', () => {
    const todayId = '2026-05-15';

    describe('count mode - at_most (e.g., Mindful Drinking)', () => {
        const drinkingTracker = {
            mode: 'count',
            direction: 'at_most',
            unit: 'drinks',
            defaultPlan: {
                '5': { target: 2, label: '', isOffDay: false }, // Fri
                '1': { target: 0, label: '', isOffDay: false }  // Mon
            }
        };

        test('returns pending for today when not yet logged', () => {
            const status = evaluateDayStatus(drinkingTracker, '2026-05-15', {
                plannedTarget: 2,
                actualValue: null,
                logged: false,
                isOffDay: false
            }, todayId);
            expect(status).toBe('pending');
        });

        test('returns unlogged for past day when not yet logged', () => {
            const status = evaluateDayStatus(drinkingTracker, '2026-05-14', {
                plannedTarget: 0,
                actualValue: null,
                logged: false,
                isOffDay: false
            }, todayId);
            expect(status).toBe('unlogged');
        });

        test('returns on_target when logged at or under target (including 0 dry day)', () => {
            expect(evaluateDayStatus(drinkingTracker, '2026-05-15', {
                plannedTarget: 0,
                actualValue: 0,
                logged: true,
                isOffDay: false
            }, todayId)).toBe('on_target');

            expect(evaluateDayStatus(drinkingTracker, '2026-05-15', {
                plannedTarget: 2,
                actualValue: 2,
                logged: true,
                isOffDay: false
            }, todayId)).toBe('on_target');
        });

        test('returns over_target when actual exceeds plannedTarget', () => {
            expect(evaluateDayStatus(drinkingTracker, '2026-05-15', {
                plannedTarget: 2,
                actualValue: 3,
                logged: true,
                isOffDay: false
            }, todayId)).toBe('over_target');
        });
    });

    describe('count mode - at_least (e.g., Reading Pages)', () => {
        const readingTracker = {
            mode: 'count',
            direction: 'at_least',
            unit: 'pages'
        };

        test('returns partial when logged > 0 but under target', () => {
            expect(evaluateDayStatus(readingTracker, '2026-05-15', {
                plannedTarget: 20,
                actualValue: 10,
                logged: true,
                isOffDay: false
            }, todayId)).toBe('partial');
        });

        test('returns on_target when actual meets or exceeds target', () => {
            expect(evaluateDayStatus(readingTracker, '2026-05-15', {
                plannedTarget: 20,
                actualValue: 25,
                logged: true,
                isOffDay: false
            }, todayId)).toBe('on_target');
        });

        test('returns skipped for past day with no logged progress', () => {
            expect(evaluateDayStatus(readingTracker, '2026-05-14', {
                plannedTarget: 20,
                actualValue: null,
                logged: false,
                isOffDay: false
            }, todayId)).toBe('skipped');
        });
    });

    describe('activity & binary modes', () => {
        const workoutTracker = { mode: 'activity', direction: 'at_least' };
        const habitTracker = { mode: 'binary', direction: 'at_least' };

        test('marks off_day regardless of date', () => {
            expect(evaluateDayStatus(workoutTracker, '2026-05-10', {
                isOffDay: true,
                status: 'skipped'
            }, todayId)).toBe('off_day');
        });

        test('marks completed as win, past incomplete as skipped, today incomplete as pending', () => {
            expect(evaluateDayStatus(habitTracker, '2026-05-15', { status: 'completed', isOffDay: false }, todayId)).toBe('completed');
            expect(evaluateDayStatus(habitTracker, '2026-05-14', { status: 'pending', isOffDay: false }, todayId)).toBe('skipped');
            expect(evaluateDayStatus(habitTracker, '2026-05-15', { status: 'pending', isOffDay: false }, todayId)).toBe('pending');
            expect(isDayWin('completed')).toBe(true);
            expect(isDayWin('on_target')).toBe(true);
            expect(isDayWin('over_target')).toBe(false);
        });

        test('createDefaultDay pulls from defaultPlan by UTC weekday', () => {
            const tracker = {
                mode: 'activity',
                defaultPlan: {
                    '1': { target: null, label: 'Upper Body', isOffDay: false },
                    '2': { target: null, label: '', isOffDay: true }
                }
            };
            // 2026-05-11 is Monday (1), 2026-05-12 is Tuesday (2)
            const mon = createDefaultDay(tracker, '2026-05-11');
            const tue = createDefaultDay(tracker, '2026-05-12');
            expect(mon.plannedActivity).toBe('Upper Body');
            expect(mon.isOffDay).toBe(false);
            expect(tue.isOffDay).toBe(true);

            const mapped = mapDayResponse(tracker, '2026-05-11', mon, todayId);
            expect(mapped.dayName).toBe('Monday');
            expect(mapped.status).toBe('skipped');
        });
    });
});
