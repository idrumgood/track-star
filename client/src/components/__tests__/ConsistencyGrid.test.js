import { describe, it, expect } from 'vitest';
import { mount } from '@vue/test-utils';
import ConsistencyGrid from '../ConsistencyGrid.vue';

describe('ConsistencyGrid', () => {
    const workoutTracker = { mode: 'activity', direction: 'at_least', color: '#10b981' };
    const drinkingTracker = { mode: 'count', direction: 'at_most', color: '#f59e0b', unit: 'drinks' };

    const mockDays = [
        { id: '2026-01-01', status: 'completed', plannedActivity: 'Run', extras: [] },
        { id: '2026-01-02', status: 'skipped', plannedActivity: 'Gym', extras: [] },
        { id: '2026-01-03', isOffDay: true, status: 'off_day', plannedActivity: '', extras: [] },
        { id: '2026-01-04', status: 'completed', plannedActivity: 'Bike', extras: ['Walk'] }
    ];

    it('renders the grid header and legend', () => {
        const wrapper = mount(ConsistencyGrid, {
            props: {
                days: mockDays,
                year: 2026,
                tracker: workoutTracker
            }
        });

        expect(wrapper.find('h3').text().toUpperCase()).toContain('CONSISTENCY TIMELINE');
        expect(wrapper.find('.legend').exists()).toBe(true);
        expect(wrapper.find('.year-label').text()).toBe('2026');
    });

    it('calculates levels correctly for activity mode', () => {
        const wrapper = mount(ConsistencyGrid, {
            props: {
                days: mockDays,
                year: 2026,
                tracker: workoutTracker
            }
        });

        const squares = wrapper.findAll('.square');
        const findSquare = (text) => squares.find(s => s.attributes('title')?.includes(text));

        const completedSquare = findSquare('Run');
        expect(completedSquare).toBeDefined();
        expect(completedSquare.classes()).toContain('level-2');

        const extraSquare = findSquare('Bike');
        expect(extraSquare).toBeDefined();
        expect(extraSquare.classes()).toContain('level-4');
    });

    it('calculates zero-day and over-target levels for count at_most mode', () => {
        const countDays = [
            { id: '2026-01-01', status: 'on_target', plannedTarget: 0, actualValue: 0, logged: true },
            { id: '2026-01-02', status: 'over_target', plannedTarget: 1, actualValue: 3, logged: true }
        ];
        const wrapper = mount(ConsistencyGrid, {
            props: {
                days: countDays,
                year: 2026,
                tracker: drinkingTracker
            }
        });

        const squares = wrapper.findAll('.square');
        expect(squares.some(s => s.classes().includes('level-4'))).toBe(true);
        expect(squares.some(s => s.classes().includes('level-over'))).toBe(true);
    });

    it('emits year-change event', async () => {
        const wrapper = mount(ConsistencyGrid, {
            props: {
                days: [],
                year: 2026,
                tracker: workoutTracker
            }
        });

        const buttons = wrapper.findAll('.nav-btn-sm');
        await buttons[0].trigger('click');
        expect(wrapper.emitted('year-change')[0]).toEqual([-1]);

        await buttons[1].trigger('click');
        expect(wrapper.emitted('year-change')[1]).toEqual([1]);
    });
});
