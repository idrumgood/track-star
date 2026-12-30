import { mount, flushPromises } from '@vue/test-utils';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import WeeklyReviewView from '../WeeklyReviewView.vue';

const mockPush = vi.fn();

vi.mock('vue-router', () => ({
    useRoute: () => ({ query: {} }),
    useRouter: () => ({ push: mockPush })
}));

vi.mock('../../firebase', () => ({
    auth: { currentUser: null }
}));

global.fetch = vi.fn();

describe('WeeklyReviewView.vue', () => {
    const user = { id: 'user1', name: 'Bryan Dunk', idToken: 'token123' };

    const mockReviewResponse = {
        todayId: '2025-12-30',
        weekStart: '2025-12-22',
        weekEnd: '2025-12-28',
        nextWeekStart: '2025-12-29',
        nextWeekEnd: '2026-01-04',
        review: null,
        overall: {
            trackersCount: 2,
            overallRate: 86,
            totalWins: 12,
            totalTrackable: 14,
            perfectDays: 5,
            totalDryDays: 4,
            totalExtras: 1,
            hasAtMostTracker: true,
            bestDay: { id: '2025-12-25', dayName: 'Thursday', wins: 2, trackable: 2, winRate: 100 }
        },
        trackers: [
            {
                tracker: {
                    id: 'trk_drink',
                    name: 'Mindful Drinking',
                    icon: 'wine',
                    color: '#f59e0b',
                    mode: 'count',
                    direction: 'at_most',
                    unit: 'drinks',
                    unitSingular: 'drink',
                    step: 1,
                    defaultPlan: {
                        '1': { target: 0, isOffDay: false },
                        '2': { target: 0, isOffDay: false },
                        '3': { target: 0, isOffDay: false },
                        '4': { target: 1, isOffDay: false },
                        '5': { target: 2, isOffDay: false },
                        '6': { target: 2, isOffDay: false },
                        '0': { target: 1, isOffDay: false }
                    }
                },
                days: [
                    { id: '2025-12-22', dayName: 'Monday', isOffDay: false, plannedTarget: 0, actualValue: 0, logged: true, status: 'on_target', note: 'Dry Monday' },
                    { id: '2025-12-23', dayName: 'Tuesday', isOffDay: false, plannedTarget: 0, actualValue: 0, logged: true, status: 'on_target', note: '' },
                    { id: '2025-12-24', dayName: 'Wednesday', isOffDay: false, plannedTarget: 0, actualValue: 0, logged: true, status: 'on_target', note: '' },
                    { id: '2025-12-25', dayName: 'Thursday', isOffDay: false, plannedTarget: 1, actualValue: 1, logged: true, status: 'on_target', note: '' },
                    { id: '2025-12-26', dayName: 'Friday', isOffDay: false, plannedTarget: 2, actualValue: 2, logged: true, status: 'on_target', note: '' },
                    { id: '2025-12-27', dayName: 'Saturday', isOffDay: false, plannedTarget: 2, actualValue: 3, logged: true, status: 'over_target', note: '' },
                    { id: '2025-12-28', dayName: 'Sunday', isOffDay: false, plannedTarget: 1, actualValue: 0, logged: true, status: 'on_target', note: '' }
                ],
                nextWeekDays: [
                    { id: '2025-12-29', dayName: 'Monday', isOffDay: false, plannedTarget: 0 },
                    { id: '2025-12-30', dayName: 'Tuesday', isOffDay: false, plannedTarget: 0 },
                    { id: '2025-12-31', dayName: 'Wednesday', isOffDay: false, plannedTarget: 0 },
                    { id: '2026-01-01', dayName: 'Thursday', isOffDay: false, plannedTarget: 1 },
                    { id: '2026-01-02', dayName: 'Friday', isOffDay: false, plannedTarget: 2 },
                    { id: '2026-01-03', dayName: 'Saturday', isOffDay: false, plannedTarget: 2 },
                    { id: '2026-01-04', dayName: 'Sunday', isOffDay: false, plannedTarget: 1 }
                ],
                summary: {
                    plannedTotal: 6,
                    actualTotal: 6,
                    loggedDays: 7,
                    winDays: 6,
                    zeroDays: 4,
                    trackableDays: 7,
                    rate: 86,
                    deltaActual: -2,
                    deltaWinDays: 1,
                    priorLoggedDays: 7,
                    baselineDeltaPct: -50
                },
                highlights: [
                    { icon: 'check-circle', label: '4 Dry Days', tone: 'win' },
                    { icon: 'trending-down', label: '50% Below Baseline', tone: 'win' }
                ],
                notes: [
                    { id: '2025-12-22', dayName: 'Monday', note: 'Dry Monday' }
                ]
            }
        ]
    };

    let wrapper;

    beforeEach(() => {
        vi.clearAllMocks();
        localStorage.setItem('track_star_user', JSON.stringify(user));
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2025-12-30T15:00:00Z'));

        fetch.mockImplementation((url) => {
            if (url.includes('/api/review/week?')) {
                return Promise.resolve({
                    ok: true,
                    json: () => Promise.resolve(JSON.parse(JSON.stringify(mockReviewResponse)))
                });
            }
            if (url.includes('/api/review/week/complete')) {
                return Promise.resolve({
                    ok: true,
                    json: () => Promise.resolve({
                        review: { weekStart: '2025-12-22', reflection: 'Great week', completedAt: '2025-12-30T15:00:00Z' },
                        plannedTrackersCount: 1
                    })
                });
            }
            return Promise.resolve({ ok: true, json: () => Promise.resolve({}) });
        });
    });

    afterEach(() => {
        if (wrapper) wrapper.unmount();
        vi.useRealTimers();
    });

    it('renders cross-tracker KPIs, highlights, delta badge, and week notes in Step 1', async () => {
        wrapper = mount(WeeklyReviewView, {
            props: { user },
            global: { stubs: { RouterLink: true } }
        });
        await flushPromises();

        expect(wrapper.text()).toContain('Last Week Recap');
        expect(wrapper.text()).toContain('86%');
        expect(wrapper.text()).toContain('Mindful Drinking');
        expect(wrapper.text()).toContain('-2 drinks vs prior wk');
        expect(wrapper.text()).toContain('4 Dry Days');
        expect(wrapper.text()).toContain('Dry Monday');
    });

    it('advances to Step 2, steps down a reduction tracker, and submits all plans on completion', async () => {
        wrapper = mount(WeeklyReviewView, {
            props: { user },
            global: { stubs: { RouterLink: true } }
        });
        await flushPromises();

        await wrapper.find('.reflection-card textarea').setValue('Keep dry weekdays going');
        await wrapper.find('.reflection-footer .btn-primary').trigger('click');
        await flushPromises();

        expect(wrapper.text()).toContain('Plan Dec 29 – Jan 4');
        // Initial total for next week is 6 drinks
        expect(wrapper.find('.draft-summary').text()).toContain('6 drinks');

        // Click Step Down (-1)
        await wrapper.find('.plan-chip-btn.accent').trigger('click');
        expect(wrapper.find('.draft-summary').text()).toContain('5 drinks');

        // Complete review and save plans
        await wrapper.find('.complete-btn').trigger('click');
        await flushPromises();

        const postCall = fetch.mock.calls.find(([u, o]) => u.includes('/api/review/week/complete') && o?.method === 'POST');
        expect(postCall).toBeTruthy();
        const body = JSON.parse(postCall[1].body);
        expect(body.weekStart).toBe('2025-12-22');
        expect(body.reflection).toBe('Keep dry weekdays going');
        expect(body.plans).toHaveLength(1);
        expect(body.plans[0].trackerId).toBe('trk_drink');
        // Friday (first day with max value 2) stepped down from 2 -> 1
        expect(body.plans[0].days.reduce((sum, d) => sum + d.plannedTarget, 0)).toBe(5);
        expect(mockPush).toHaveBeenCalledWith('/');
    });
});
