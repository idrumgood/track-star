import { auth } from '../firebase';

export const getAuthToken = async (fallbackToken = null) => {
    try {
        if (auth && auth.currentUser && typeof auth.currentUser.getIdToken === 'function') {
            return await auth.currentUser.getIdToken();
        }
    } catch (e) {
        console.warn('Could not refresh Firebase token, falling back to stored token:', e);
    }

    if (fallbackToken) return fallbackToken;

    try {
        const saved = localStorage.getItem('track_star_user');
        if (saved) {
            return JSON.parse(saved).idToken || null;
        }
    } catch {
        // ignore storage parse errors
    }

    return null;
};

export const apiFetch = async (url, options = {}) => {
    const token = await getAuthToken(options.token);
    const headers = {
        ...(options.headers || {})
    };

    if (token) {
        headers['Authorization'] = `Bearer ${token}`;
    }

    if (options.body && !headers['Content-Type']) {
        headers['Content-Type'] = 'application/json';
    }

    const { token: _unused, ...fetchOptions } = options;

    return fetch(url, {
        ...fetchOptions,
        headers
    });
};
