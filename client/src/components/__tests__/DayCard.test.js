import { mount } from '@vue/test-utils';
import { describe, it, expect } from 'vitest';
import DayCard from '../DayCard.vue';

describe('DayCard.vue', () => {
    const activityTracker = {
        mode: 'activity',
        direction: 'at_least',
        color: '#10b981',
        icon: '🏋️'
    };

    const drinkingTracker = {
        mode: 'count',
        direction: 'at_most',
        color: '#f59e0b',
        unit: 'drinks',
        unitSingular: 'drink',
        step: 1,
        icon: '🍷'
    };

    const day = {
        id: '2025-12-29',
        date: '2025-12-29T12:00:00.000Z',
        dayName: 'Monday',
        plannedActivity: 'Running',
        isOffDay: false,
        status: 'pending',
        extras: [],
        note: ''
    };

    it('renders planned activity and emits toggle-complete when clicked', async () => {
        const wrapper = mount(DayCard, {
            props: { day, tracker: activityTracker, isFuture: false }
        });
        expect(wrapper.text()).toContain('Running');
        await wrapper.trigger('click');
        expect(wrapper.emitted('toggle-complete')).toBeTruthy();
        expect(wrapper.emitted('toggle-complete')[0]).toEqual([day.id]);
    });

    it('shows DONE overlay when activity day is completed', () => {
        const completedDay = { ...day, status: 'completed', logged: true };
        const wrapper = mount(DayCard, {
            props: { day: completedDay, tracker: activityTracker }
        });
        expect(wrapper.find('.stamp-overlay').exists()).toBe(true);
        expect(wrapper.find('.stamp-overlay').text()).toBe('DONE');
    });

    it('shows Rest Day indicator for off days', () => {
        const restDay = { ...day, isOffDay: true, status: 'off_day', plannedActivity: '' };
        const wrapper = mount(DayCard, {
            props: { day: restDay, tracker: activityTracker }
        });
        expect(wrapper.find('.rest-indicator').exists()).toBe(true);
        expect(wrapper.text()).toContain('Rest Day');
    });

    it('emits log-count when logging 0 drinks on an unlogged at_most count day', async () => {
        const countDay = {
            id: '2025-12-29',
            date: '2025-12-29T12:00:00.000Z',
            dayName: 'Monday',
            plannedTarget: 0,
            actualValue: null,
            logged: false,
            isOffDay: false,
            status: 'pending',
            extras: [],
            note: ''
        };

        const wrapper = mount(DayCard, {
            props: { day: countDay, tracker: drinkingTracker, isFuture: false }
        });

        await wrapper.find('.zero-btn').trigger('click');
        expect(wrapper.emitted('log-count')).toBeTruthy();
        expect(wrapper.emitted('log-count')[0][0]).toEqual({
            id: '2025-12-29',
            actualValue: 0,
            logged: true
        });
    });
});
