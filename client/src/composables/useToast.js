import { ref } from 'vue';

const toasts = ref([]);
let nextId = 1;

export const useToast = () => {
    const dismissToast = (id) => {
        toasts.value = toasts.value.filter(t => t.id !== id);
    };

    const showBlip = (blip, { color = null, duration = 4200 } = {}) => {
        if (!blip) return;
        const id = nextId++;
        toasts.value.push({
            id,
            icon: blip.icon || '✨',
            title: blip.title || '',
            message: blip.message || '',
            tone: blip.tone || 'win',
            color
        });

        // Cap visible toasts to 3
        if (toasts.value.length > 3) {
            toasts.value.shift();
        }

        if (duration > 0) {
            setTimeout(() => dismissToast(id), duration);
        }
    };

    return {
        toasts,
        showBlip,
        dismissToast
    };
};
