import { describe, it, expect } from 'vitest';
import { calculateStats } from '../statsCalculator';

describe('statsCalculator', () => {
    describe('activity mode (classic Track Star)', () => {
        const workoutTracker = { mode: 'activity', direction: 'at_least' };
        const mockDays = [
            { id: '2026-01-01', status: 'completed', plannedActivity: 'Run', extras: [] },
            { id: '2026-01-02', status: 'skipped', plannedActivity: 'Gym', extras: [] },
            { id: '2026-01-03', isOffDay: true, status: 'off_day', plannedActivity: '', extras: [] },
            { id: '2026-01-04', status: 'completed', plannedActivity: 'Bike', extras: ['Walk'] }
        ];

        it('calculates summary metrics and string extras correctly', () => {
            const stats = calculateStats(mockDays, '2026-01-01', '2026-01-04', workoutTracker, '2026-01-05');
            expect(stats.summary.totalDays).toBe(4);
            expect(stats.summary.completed).toBe(2);
            expect(stats.summary.skipped).toBe(1);
            expect(stats.summary.offDays).toBe(1);
            expect(stats.summary.extraActivitiesCount).toBe(1);
            expect(stats.summary.consistency).toBe(67);

            const bike = stats.activities.find(a => a.name === 'Bike');
            const walk = stats.activities.find(a => a.name === 'Walk');
            expect(bike.count).toBe(1);
            expect(walk.count).toBe(1);
        });

        it('calculates streaks preserving off days', () => {
            const stats = calculateStats(mockDays, '2026-01-01', '2026-01-04', workoutTracker, '2026-01-04');
            expect(stats.streaks.longest).toBe(2);
            expect(stats.streaks.current).toBe(2);
        });
    });

    describe('count mode - at_most (Mindful Drinking)', () => {
        const drinkingTracker = {
            mode: 'count',
            direction: 'at_most',
            unit: 'drinks',
            baselineWeekly: 10
        };

        const mockDays = [
            { id: '2026-01-05', plannedTarget: 0, actualValue: 0, logged: true, status: 'on_target', isOffDay: false },
            { id: '2026-01-06', plannedTarget: 0, actualValue: 0, logged: true, status: 'on_target', isOffDay: false },
            { id: '2026-01-07', plannedTarget: 2, actualValue: 2, logged: true, status: 'on_target', isOffDay: false },
            { id: '2026-01-08', plannedTarget: 2, actualValue: 3, logged: true, status: 'over_target', isOffDay: false }
        ];

        it('computes zeroDays, weeklyAverage, baselineDeltaPct, and on-target consistency', () => {
            const stats = calculateStats(mockDays, '2026-01-05', '2026-01-08', drinkingTracker, '2026-01-09');
            expect(stats.summary.zeroDays).toBe(2);
            expect(stats.summary.totalActual).toBe(5);
            expect(stats.summary.totalPlanned).toBe(4);
            expect(stats.summary.onTarget).toBe(3);
            expect(stats.summary.overTarget).toBe(1);
            expect(stats.summary.consistency).toBe(75);
            expect(stats.summary.weeklyAverage).toBe(5);
            expect(stats.summary.baselineDeltaPct).toBe(-50); // 50% down vs baseline 10!
            expect(stats.weeklyTrend).toHaveLength(1);
            expect(stats.weeklyTrend[0].actual).toBe(5);
            expect(stats.weeklyTrend[0].planned).toBe(4);
        });
    });
});
