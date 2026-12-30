import { ref, computed } from 'vue';
import { apiFetch } from '../utils/api';
import { invalidateTrackerCache } from '../utils/statsCache';

const trackers = ref([]);
const isLoadingTrackers = ref(false);
const hasLoadedTrackers = ref(false);
const trackersError = ref(null);

export const useTrackers = () => {
    const activeTrackers = computed(() => trackers.value.filter(t => !t.archived));
    const archivedTrackers = computed(() => trackers.value.filter(t => t.archived));

    const loadTrackers = async ({ includeArchived = true, force = false } = {}) => {
        if (hasLoadedTrackers.value && !force) return trackers.value;
        isLoadingTrackers.value = true;
        trackersError.value = null;
        try {
            const res = await apiFetch(`/api/trackers?includeArchived=${includeArchived}`);
            if (res.ok) {
                trackers.value = await res.json();
                hasLoadedTrackers.value = true;
            } else {
                trackersError.value = 'Failed to load trackers.';
            }
        } catch (err) {
            console.error('Failed to load trackers:', err);
            trackersError.value = 'Unable to connect to the server.';
        } finally {
            isLoadingTrackers.value = false;
        }
        return trackers.value;
    };

    const createTracker = async (payload) => {
        const res = await apiFetch('/api/trackers', {
            method: 'POST',
            body: JSON.stringify(payload)
        });
        if (!res.ok) {
            const err = await res.json().catch(() => ({}));
            throw new Error(err.error || 'Failed to create tracker');
        }
        const created = await res.json();
        trackers.value = [...trackers.value, created];
        hasLoadedTrackers.value = true;
        return created;
    };

    const updateTracker = async (trackerId, payload) => {
        const res = await apiFetch(`/api/trackers/${trackerId}`, {
            method: 'PATCH',
            body: JSON.stringify(payload)
        });
        if (!res.ok) {
            const err = await res.json().catch(() => ({}));
            throw new Error(err.error || 'Failed to update tracker');
        }
        const updated = await res.json();
        trackers.value = trackers.value.map(t => (t.id === trackerId ? updated : t));
        return updated;
    };

    const deleteTracker = async (trackerId, userId = null) => {
        const res = await apiFetch(`/api/trackers/${trackerId}`, {
            method: 'DELETE'
        });
        if (!res.ok) {
            throw new Error('Failed to delete tracker');
        }
        trackers.value = trackers.value.filter(t => t.id !== trackerId);
        if (userId) invalidateTrackerCache(userId, trackerId);
        return true;
    };

    const clearTrackers = () => {
        trackers.value = [];
        hasLoadedTrackers.value = false;
        trackersError.value = null;
    };

    return {
        trackers,
        activeTrackers,
        archivedTrackers,
        isLoadingTrackers,
        hasLoadedTrackers,
        trackersError,
        loadTrackers,
        createTracker,
        updateTracker,
        deleteTracker,
        clearTrackers
    };
};
