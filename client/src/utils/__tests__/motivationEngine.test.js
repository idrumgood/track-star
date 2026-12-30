import { describe, it, expect } from 'vitest';
import { getLogBlip, getWeeklyInsight } from '../motivationEngine';

describe('motivationEngine', () => {
    const drinkingTracker = {
        name: 'Mindful Drinking',
        mode: 'count',
        direction: 'at_most',
        unit: 'drinks',
        unitSingular: 'drink',
        baselineWeekly: 12
    };

    it('celebrates zero-day on at_most count tracker', () => {
        const day = { id: '2026-05-11', plannedTarget: 0, actualValue: 0, logged: true, status: 'on_target', isOffDay: false };
        const blip = getLogBlip(drinkingTracker, day, [day]);
        expect(blip.tone).toBe('zero');
        expect(blip.title).toContain('Zero-Day');
    });

    it('gives gentle non-judgmental blip when over target', () => {
        const day = { id: '2026-05-15', plannedTarget: 2, actualValue: 3, logged: true, status: 'over_target', isOffDay: false };
        const blip = getLogBlip(drinkingTracker, day, [day]);
        expect(blip.tone).toBe('gentle');
        expect(blip.title).toContain('1 over');
    });

    it('computes weekly insight with baseline comparison', () => {
        const week = [
            { id: '2026-05-11', plannedTarget: 0, actualValue: 0, logged: true, status: 'on_target', isOffDay: false },
            { id: '2026-05-12', plannedTarget: 0, actualValue: 0, logged: true, status: 'on_target', isOffDay: false },
            { id: '2026-05-13', plannedTarget: 2, actualValue: 2, logged: true, status: 'on_target', isOffDay: false }
        ];
        const insight = getWeeklyInsight(drinkingTracker, week, '2026-05-13');
        expect(insight.tone).toBe('win');
        expect(insight.headline).toContain('2 zero-days');
        expect(insight.detail).toContain('baseline');
    });
});
