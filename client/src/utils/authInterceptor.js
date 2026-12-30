import { auth } from '../firebase';

const isApiRequest = (input) => {
    const url = typeof input === 'string'
        ? input
        : (input && typeof input.url === 'string' ? input.url : '');
    if (!url) return false;
    return url.startsWith('/api/') || url.includes('/api/');
};

export const setupAuthInterceptor = () => {
    const originalFetch = window.fetch;

    window.fetch = async (input, init, ...rest) => {
        const response = await originalFetch(input, init, ...rest);

        if (response.status === 401 && isApiRequest(input)) {
            const alreadyRetried = Boolean(init && init._authRetried);

            // If Firebase still has an active user, refresh token and retry once before reloading
            if (!alreadyRetried && auth?.currentUser && typeof auth.currentUser.getIdToken === 'function') {
                try {
                    const freshToken = await auth.currentUser.getIdToken(true);
                    if (freshToken) {
                        const headers = new Headers(init?.headers || {});
                        headers.set('Authorization', `Bearer ${freshToken}`);

                        // Keep stored token in sync
                        try {
                            const saved = localStorage.getItem('track_star_user');
                            if (saved) {
                                const parsed = JSON.parse(saved);
                                parsed.idToken = freshToken;
                                localStorage.setItem('track_star_user', JSON.stringify(parsed));
                            }
                        } catch {
                            // Ignore storage errors
                        }

                        const retryResponse = await originalFetch(
                            input,
                            { ...(init || {}), headers, _authRetried: true },
                            ...rest
                        );
                        if (retryResponse.status !== 401) {
                            return retryResponse;
                        }
                    }
                } catch (err) {
                    console.warn('Token refresh retry failed:', err);
                }
            }

            const savedUser = localStorage.getItem('track_star_user');
            if (savedUser) {
                console.warn('Session expired or unauthorized. Logging out...');
                localStorage.removeItem('track_star_user');
                window.location.reload();
            }
        }

        return response;
    };

    return () => { window.fetch = originalFetch; }; // Return cleanup function
};
