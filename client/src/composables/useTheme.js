import { ref } from 'vue';

const THEME_STORAGE_KEY = 'ts_theme';
const theme = ref(localStorage.getItem(THEME_STORAGE_KEY) || 'dark');

const applyThemeToDom = (val) => {
    const normalized = val === 'light' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', normalized);
};

// Apply immediately on import
applyThemeToDom(theme.value);

export const useTheme = () => {
    const setTheme = (newTheme) => {
        const normalized = newTheme === 'light' ? 'light' : 'dark';
        theme.value = normalized;
        localStorage.setItem(THEME_STORAGE_KEY, normalized);
        applyThemeToDom(normalized);
    };

    const toggleTheme = () => {
        setTheme(theme.value === 'dark' ? 'light' : 'dark');
    };

    const syncThemeFromProfile = (profileTheme) => {
        if (profileTheme === 'light' || profileTheme === 'dark') {
            setTheme(profileTheme);
        }
    };

    return {
        theme,
        setTheme,
        toggleTheme,
        syncThemeFromProfile
    };
};
