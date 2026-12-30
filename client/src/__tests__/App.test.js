import { mount, flushPromises } from '@vue/test-utils';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { auth } from '../firebase';
import { setupAuthInterceptor } from '../utils/authInterceptor';
import App from '../App.vue';

let authStateCallback = null;

vi.mock('../firebase', () => ({
    auth: { currentUser: null }
}));

vi.mock('firebase/auth', () => ({
    onAuthStateChanged: vi.fn((_auth, cb) => {
        authStateCallback = cb;
        cb(null);
        return vi.fn();
    }),
    signInWithEmailAndPassword: vi.fn(),
    createUserWithEmailAndPassword: vi.fn(),
    signInWithPopup: vi.fn(),
    signInWithRedirect: vi.fn(),
    getRedirectResult: vi.fn(() => Promise.resolve(null)),
    GoogleAuthProvider: vi.fn(),
    signOut: vi.fn(),
    updateProfile: vi.fn()
}));

const mockFetch = vi.fn();
global.fetch = mockFetch;

describe('App.vue', () => {
    let cleanupInterceptor;

    beforeEach(() => {
        vi.clearAllMocks();
        localStorage.clear();
        mockFetch.mockResolvedValue({ ok: true, json: () => Promise.resolve({}) });
        cleanupInterceptor = setupAuthInterceptor();
    });

    afterEach(() => {
        if (cleanupInterceptor) cleanupInterceptor();
    });

    it('renders the Track Anything landing page when signed out', async () => {
        const wrapper = mount(App, {
            global: {
                mocks: { $route: { path: '/' } },
                stubs: {
                    'router-link': { template: '<a><slot /></a>' },
                    'router-view': { template: '<div><slot :Component="{}"></slot></div>' }
                }
            }
        });
        await flushPromises();

        expect(wrapper.text()).toContain('Master Any Habit');
        expect(localStorage.getItem('track_star_user')).toBeNull();
    });

    it('renders public routes like About and Legal even when signed out', async () => {
        const wrapper = mount(App, {
            global: {
                mocks: { $route: { path: '/about', meta: { public: true } } },
                stubs: {
                    'router-link': { template: '<a><slot /></a>' },
                    'router-view': { template: '<div class="public-view-stub">About Page</div>' }
                }
            }
        });
        await flushPromises();

        expect(wrapper.find('.public-view-stub').exists()).toBe(true);
        expect(wrapper.find('.landing-page').exists()).toBe(false);
    });

    it('reloads page and clears user on 401 response when authenticated', async () => {
        const originalLocation = window.location;
        delete window.location;
        window.location = { ...originalLocation, reload: vi.fn() };

        mount(App, {
            global: {
                mocks: { $route: { path: '/' } },
                stubs: {
                    'router-link': { template: '<a><slot /></a>' },
                    'router-view': { template: '<div><slot :Component="{}"></slot></div>' }
                }
            }
        });
        await flushPromises();

        // Simulate signed-in user persisted to localStorage
        await authStateCallback({
            uid: 'user1',
            displayName: 'Test User',
            email: 'test@example.com',
            photoURL: '',
            getIdToken: () => Promise.resolve('valid-token')
        });
        await flushPromises();

        expect(localStorage.getItem('track_star_user')).not.toBeNull();

        mockFetch.mockResolvedValueOnce({ status: 401, ok: false });
        await window.fetch('/api/today');

        expect(window.location.reload).toHaveBeenCalled();
        expect(localStorage.getItem('track_star_user')).toBeNull();

        window.location = originalLocation;
    });

    it('retries once with refreshed Firebase token on transient /api 401 without reloading', async () => {
        const originalLocation = window.location;
        delete window.location;
        window.location = { ...originalLocation, reload: vi.fn() };

        localStorage.setItem('track_star_user', JSON.stringify({ id: 'user1', idToken: 'stale-token' }));
        auth.currentUser = {
            getIdToken: vi.fn(() => Promise.resolve('fresh-token'))
        };

        mockFetch
            .mockResolvedValueOnce({ status: 401, ok: false })
            .mockResolvedValueOnce({ status: 200, ok: true, json: () => Promise.resolve({ ok: true }) });

        const res = await window.fetch('/api/today', {
            headers: { Authorization: 'Bearer stale-token' }
        });

        expect(res.status).toBe(200);
        expect(auth.currentUser.getIdToken).toHaveBeenCalledWith(true);
        expect(window.location.reload).not.toHaveBeenCalled();
        expect(JSON.parse(localStorage.getItem('track_star_user')).idToken).toBe('fresh-token');

        auth.currentUser = null;
        window.location = originalLocation;
    });
});
