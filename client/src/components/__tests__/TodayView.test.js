import { mount, flushPromises } from '@vue/test-utils';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import TodayView from '../TodayView.vue';
import { useTrackers } from '../../composables/useTrackers';

vi.mock('vue-router', () => ({
    useRouter: () => ({ push: vi.fn() })
}));

vi.mock('../../firebase', () => ({
    auth: { currentUser: null }
}));

global.fetch = vi.fn();

describe('TodayView.vue', () => {
    const user = { id: 'user1', name: 'Bryan Dunk', idToken: 'token123' };

    const drinkingTracker = {
        id: 'trk_drink',
        name: 'Mindful Drinking',
        icon: 'wine',
        color: '#f59e0b',
        mode: 'count',
        direction: 'at_most',
        unit: 'drinks',
        unitSingular: 'drink',
        step: 1,
        archived: false
    };

    const workoutTracker = {
        id: 'trk_workout',
        name: 'Workouts',
        icon: 'dumbbell',
        color: '#fc4c02',
        mode: 'activity',
        direction: 'at_least',
        archived: false,
        suggestions: ['Run', 'Strength']
    };

    const makeTodayResponse = (dateId = '2025-12-30', pendingWeeklyReview = null) => ({
        todayId: '2025-12-30',
        dateId,
        catchUpCount: 2,
        pendingWeeklyReview,
        items: [
            {
                tracker: drinkingTracker,
                today: {
                    id: dateId,
                    date: `${dateId}T12:00:00.000Z`,
                    dayName: dateId === '2025-12-30' ? 'Tuesday' : 'Monday',
                    isOffDay: false,
                    plannedTarget: 0,
                    actualValue: null,
                    logged: false,
                    status: dateId < '2025-12-30' ? 'unlogged' : 'pending',
                    extras: [],
                    note: dateId === '2025-12-30' ? 'Staying dry tonight' : ''
                },
                unloggedRecent: [
                    {
                        id: '2025-12-29',
                        date: '2025-12-29T12:00:00.000Z',
                        dayName: 'Monday',
                        isOffDay: false,
                        plannedTarget: 0,
                        actualValue: null,
                        logged: false,
                        status: 'unlogged',
                        extras: [],
                        note: ''
                    }
                ],
                weekSummary: {
                    plannedTotal: 5,
                    actualTotal: 0,
                    loggedDays: 0,
                    winDays: 0,
                    zeroDays: 0,
                    trackableDays: 7
                }
            },
            {
                tracker: workoutTracker,
                today: {
                    id: dateId,
                    date: `${dateId}T12:00:00.000Z`,
                    dayName: dateId === '2025-12-30' ? 'Tuesday' : 'Monday',
                    isOffDay: false,
                    plannedTarget: null,
                    plannedActivity: 'Strength',
                    actualValue: null,
                    logged: false,
                    status: dateId < '2025-12-30' ? 'skipped' : 'pending',
                    extras: ['Walk'],
                    note: ''
                },
                unloggedRecent: [
                    {
                        id: '2025-12-28',
                        date: '2025-12-28T12:00:00.000Z',
                        dayName: 'Sunday',
                        isOffDay: false,
                        plannedTarget: null,
                        plannedActivity: 'Run',
                        actualValue: null,
                        logged: false,
                        status: 'skipped',
                        extras: [],
                        note: ''
                    }
                ],
                weekSummary: {
                    plannedTotal: 0,
                    actualTotal: 0,
                    loggedDays: 0,
                    winDays: 0,
                    zeroDays: 0,
                    trackableDays: 5
                }
            }
        ]
    });

    let wrapper;

    beforeEach(() => {
        vi.clearAllMocks();
        useTrackers().clearTrackers();
        localStorage.setItem('track_star_user', JSON.stringify(user));

        vi.useFakeTimers();
        vi.setSystemTime(new Date('2025-12-30T15:00:00Z'));

        fetch.mockImplementation((url) => {
            if (url.includes('/api/trackers?')) {
                return Promise.resolve({
                    ok: true,
                    json: () => Promise.resolve([drinkingTracker, workoutTracker])
                });
            }
            if (url.includes('/api/today')) {
                const isYest = url.includes('date=2025-12-29');
                return Promise.resolve({
                    ok: true,
                    json: () => Promise.resolve(makeTodayResponse(isYest ? '2025-12-29' : '2025-12-30'))
                });
            }
            return Promise.resolve({
                ok: true,
                json: () => Promise.resolve({})
            });
        });
    });

    afterEach(() => {
        if (wrapper) wrapper.unmount();
        vi.useRealTimers();
    });

    it('renders catch-up queue for recent unlogged days and note/extra previews on cards', async () => {
        wrapper = mount(TodayView, { props: { user } });
        await flushPromises();

        expect(wrapper.find('.catchup-panel').exists()).toBe(true);
        expect(wrapper.findAll('.catchup-row')).toHaveLength(2);
        expect(wrapper.text()).toContain('2 recent check-ins need catch-up');
        expect(wrapper.text()).toContain('Staying dry tonight');
        expect(wrapper.text()).toContain('+Walk');
    });

    it('switches to Yesterday view and omits yesterday from catch-up queue', async () => {
        wrapper = mount(TodayView, { props: { user } });
        await flushPromises();

        const yesterdayBtn = wrapper.findAll('.date-tab')[0];
        await yesterdayBtn.trigger('click');
        await flushPromises();

        expect(fetch).toHaveBeenCalledWith(
            expect.stringContaining('/api/today?today=2025-12-30&date=2025-12-29'),
            expect.any(Object)
        );
        expect(wrapper.text()).toContain('Reviewing Yesterday');
        // Only the 2025-12-28 item remains in catch-up since 2025-12-29 is now active in the main grid
        expect(wrapper.findAll('.catchup-row')).toHaveLength(1);
        expect(wrapper.find('.catchup-row').text()).toContain('Workouts');
    });

    it('logs a catch-up item in one tap and removes it from the queue', async () => {
        wrapper = mount(TodayView, { props: { user } });
        await flushPromises();

        fetch.mockImplementation((url, opts) => {
            if (url.includes('/api/trackers/trk_drink/day/2025-12-29') && opts?.method === 'POST') {
                return Promise.resolve({
                    ok: true,
                    json: () => Promise.resolve({
                        id: '2025-12-29',
                        actualValue: 0,
                        plannedTarget: 0,
                        logged: true,
                        isOffDay: false,
                        status: 'on_target',
                        extras: [],
                        note: ''
                    })
                });
            }
            if (url.includes('/api/today')) {
                const updated = makeTodayResponse('2025-12-30');
                updated.items[0].unloggedRecent = [];
                return Promise.resolve({ ok: true, json: () => Promise.resolve(updated) });
            }
            return Promise.resolve({ ok: true, json: () => Promise.resolve([]) });
        });

        const firstRow = wrapper.findAll('.catchup-row')[0];
        await firstRow.find('.cu-btn.primary').trigger('click');
        await flushPromises();

        expect(fetch).toHaveBeenCalledWith(
            '/api/trackers/trk_drink/day/2025-12-29',
            expect.objectContaining({
                method: 'POST',
                body: JSON.stringify({ actualValue: 0, logged: true, today: '2025-12-30' })
            })
        );
        expect(wrapper.findAll('.catchup-row')).toHaveLength(1);
    });

    it('opens EditDayModal from a Today card and saves updated note', async () => {
        wrapper = mount(TodayView, { props: { user } });
        await flushPromises();

        const editBtn = wrapper.find('.today-card .icon-action-btn');
        await editBtn.trigger('click');
        await flushPromises();

        expect(wrapper.find('.modal').exists()).toBe(true);

        fetch.mockImplementation((url, opts) => {
            if (url.includes('/api/trackers/trk_drink/day/2025-12-30') && opts?.method === 'POST') {
                return Promise.resolve({
                    ok: true,
                    json: () => Promise.resolve({
                        id: '2025-12-30',
                        date: '2025-12-30T12:00:00.000Z',
                        dayName: 'Tuesday',
                        isOffDay: false,
                        plannedTarget: 0,
                        actualValue: 0,
                        logged: true,
                        status: 'on_target',
                        extras: [],
                        note: 'Updated reflection'
                    })
                });
            }
            if (url.includes('/api/today')) {
                const updated = makeTodayResponse('2025-12-30');
                updated.items[0].today.note = 'Updated reflection';
                return Promise.resolve({ ok: true, json: () => Promise.resolve(updated) });
            }
            return Promise.resolve({ ok: true, json: () => Promise.resolve([]) });
        });

        await wrapper.find('.modal textarea').setValue('Updated reflection');
        await wrapper.find('.modal .save-accent').trigger('click');
        await flushPromises();

        expect(fetch).toHaveBeenCalledWith(
            '/api/trackers/trk_drink/day/2025-12-30',
            expect.objectContaining({
                method: 'POST',
                body: expect.stringContaining('Updated reflection')
            })
        );
        expect(wrapper.text()).toContain('Updated reflection');
    });

    it('renders weekly review banner when pending and persists dismissal', async () => {
        fetch.mockImplementation((url) => {
            if (url.includes('/api/trackers?')) {
                return Promise.resolve({ ok: true, json: () => Promise.resolve([drinkingTracker, workoutTracker]) });
            }
            if (url.includes('/api/today')) {
                return Promise.resolve({
                    ok: true,
                    json: () => Promise.resolve(makeTodayResponse('2025-12-30', { weekStart: '2025-12-22', weekEnd: '2025-12-28' }))
                });
            }
            return Promise.resolve({ ok: true, json: () => Promise.resolve({ review: { dismissedAt: 'now' } }) });
        });

        wrapper = mount(TodayView, { props: { user } });
        await flushPromises();

        expect(wrapper.find('.review-banner').exists()).toBe(true);
        expect(wrapper.text()).toContain('Last week is ready for review');

        await wrapper.find('.review-banner .icon-action-btn').trigger('click');
        await flushPromises();

        expect(wrapper.find('.review-banner').exists()).toBe(false);
        expect(fetch).toHaveBeenCalledWith(
            '/api/review/week/complete',
            expect.objectContaining({
                method: 'POST',
                body: JSON.stringify({ weekStart: '2025-12-22', dismissed: true, today: '2025-12-30' })
            })
        );
    });
});
