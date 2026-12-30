import { mount, flushPromises } from '@vue/test-utils';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import WeekView from '../WeekView.vue';
import { useTrackers } from '../../composables/useTrackers';

vi.mock('vue-router', () => ({
    useRoute: () => ({ params: {} }),
    useRouter: () => ({ replace: vi.fn(), push: vi.fn() })
}));

vi.mock('../../firebase', () => ({
    auth: { currentUser: null }
}));

global.fetch = vi.fn();

describe('WeekView.vue', () => {
    const user = { id: 'user1', name: 'Test User', idToken: 'token123' };
    const mockTracker = {
        id: 'trk_1',
        name: 'Workouts',
        icon: '🏋️',
        color: '#10b981',
        mode: 'activity',
        direction: 'at_least',
        archived: false,
        suggestions: ['Run']
    };

    let mockDays;
    let wrapper;

    const generateMockDays = () => {
        const days = [];
        for (let i = 0; i < 7; i++) {
            const d = new Date('2025-12-22T12:00:00.000Z');
            d.setUTCDate(d.getUTCDate() + i);
            const id = d.toISOString().split('T')[0];
            days.push({
                id,
                date: d.toISOString(),
                dayName: d.toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' }),
                isOffDay: i === 1 || i === 6,
                status: i === 0 ? 'completed' : (i === 1 || i === 6 ? 'off_day' : 'pending'),
                plannedActivity: 'Activity ' + i,
                logged: i === 0,
                extras: [],
                note: ''
            });
        }
        return days;
    };

    beforeEach(() => {
        vi.clearAllMocks();
        useTrackers().clearTrackers();
        localStorage.setItem('track_star_user', JSON.stringify(user));
        mockDays = generateMockDays();

        fetch.mockImplementation((url) => {
            if (url.includes('/api/trackers?')) {
                return Promise.resolve({
                    ok: true,
                    json: () => Promise.resolve([mockTracker])
                });
            }
            if (url.includes('/week')) {
                return Promise.resolve({
                    ok: true,
                    json: () => Promise.resolve(mockDays)
                });
            }
            return Promise.resolve({
                ok: true,
                json: () => Promise.resolve({})
            });
        });

        vi.useFakeTimers();
        vi.setSystemTime(new Date('2025-12-24T12:00:00Z')); // Wednesday
    });

    afterEach(() => {
        if (wrapper) wrapper.unmount();
        vi.useRealTimers();
    });

    it('loads tracker and calculates weekly completion including past off days', async () => {
        wrapper = mount(WeekView, { props: { user } });
        await flushPromises();

        // Mon (completed) + Tue (past off day) = 2
        expect(wrapper.vm.weeklyStats.completedCount).toBe(2);
        expect(wrapper.vm.isPastWeek).toBe(false);
        expect(wrapper.vm.isFutureWeek).toBe(false);
    });

    it('correctly identifies a past week', async () => {
        vi.setSystemTime(new Date('2025-12-30T12:00:00Z')); // Next week
        wrapper = mount(WeekView, { props: { user } });
        await flushPromises();

        expect(wrapper.vm.isPastWeek).toBe(true);
    });

    it('toggles completion and syncs with tracker day endpoint', async () => {
        wrapper = mount(WeekView, { props: { user } });
        await flushPromises();

        fetch.mockResolvedValueOnce({
            ok: true,
            json: () => Promise.resolve({ ...mockDays[0], status: 'skipped', logged: false })
        });

        await wrapper.vm.handleToggleComplete(mockDays[0].id);
        await flushPromises();

        expect(wrapper.vm.weekDays[0].status).toBe('skipped');
        expect(fetch).toHaveBeenCalledWith(
            expect.stringContaining('/api/trackers/trk_1/day/2025-12-22'),
            expect.objectContaining({ method: 'POST' })
        );
    });

    it('displays error message when week fetch fails', async () => {
        fetch.mockImplementation((url) => {
            if (url.includes('/api/trackers?')) {
                return Promise.resolve({ ok: true, json: () => Promise.resolve([mockTracker]) });
            }
            return Promise.resolve({ ok: false, status: 500 });
        });

        wrapper = mount(WeekView, { props: { user } });
        await flushPromises();

        expect(wrapper.find('.error-container').exists()).toBe(true);
        expect(wrapper.text()).toContain('Failed to load this week');
    });
});
