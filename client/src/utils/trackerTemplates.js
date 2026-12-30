export const ACCENT_PALETTE = [
    { name: 'Emerald', value: '#10b981' },
    { name: 'Amber', value: '#f59e0b' },
    { name: 'Indigo', value: '#6366f1' },
    { name: 'Sky', value: '#0ea5e9' },
    { name: 'Violet', value: '#a855f7' },
    { name: 'Rose', value: '#f43f5e' },
    { name: 'Pink', value: '#ec4899' },
    { name: 'Teal', value: '#14b8a6' }
];

export const ICON_PRESETS = [
    '🍷', '🏋️', '📚', '💧', '🧘', '🏃', '🎸', '📵',
    '🥗', '💤', '✍️', '💊', '🚶', '☕', '🎯', '⭐'
];

export const createEmptyDefaultPlan = (mode = 'count', defaultTarget = 0) => {
    const plan = {};
    for (let d = 0; d <= 6; d++) {
        plan[String(d)] = {
            target: mode === 'count' ? defaultTarget : null,
            label: '',
            isOffDay: false
        };
    }
    return plan;
};

export const TRACKER_TEMPLATES = [
    {
        id: 'mindful-drinking',
        tagline: 'Plan daily drink targets, celebrate dry days & cut back over time',
        name: 'Mindful Drinking',
        icon: '🍷',
        color: '#f59e0b',
        mode: 'count',
        direction: 'at_most',
        unit: 'drinks',
        unitSingular: 'drink',
        step: 1,
        baselineWeekly: 12,
        defaultPlan: {
            '1': { target: 0, label: '', isOffDay: false },
            '2': { target: 0, label: '', isOffDay: false },
            '3': { target: 0, label: '', isOffDay: false },
            '4': { target: 1, label: '', isOffDay: false },
            '5': { target: 2, label: '', isOffDay: false },
            '6': { target: 2, label: '', isOffDay: false },
            '0': { target: 1, label: '', isOffDay: false }
        },
        suggestions: []
    },
    {
        id: 'workouts',
        tagline: 'Classic Track Star — plan each day’s workout, rest days & extras',
        name: 'Workouts',
        icon: '🏋️',
        color: '#10b981',
        mode: 'activity',
        direction: 'at_least',
        unit: '',
        unitSingular: '',
        step: 1,
        baselineWeekly: null,
        defaultPlan: {
            '1': { target: null, label: 'Strength', isOffDay: false },
            '2': { target: null, label: 'Run', isOffDay: false },
            '3': { target: null, label: '', isOffDay: true },
            '4': { target: null, label: 'Strength', isOffDay: false },
            '5': { target: null, label: 'Cardio', isOffDay: false },
            '6': { target: null, label: 'Mobility / Walk', isOffDay: false },
            '0': { target: null, label: '', isOffDay: true }
        },
        suggestions: ['Running', 'Strength', 'Cycling', 'Yoga', 'Swimming', 'Walking', 'Hiking', 'HIIT']
    },
    {
        id: 'reading',
        tagline: 'Set a daily page target and build a steady reading habit',
        name: 'Daily Reading',
        icon: '📚',
        color: '#6366f1',
        mode: 'count',
        direction: 'at_least',
        unit: 'pages',
        unitSingular: 'page',
        step: 5,
        baselineWeekly: 50,
        defaultPlan: createEmptyDefaultPlan('count', 20),
        suggestions: []
    },
    {
        id: 'hydration',
        tagline: 'Track daily water intake with quick one-tap increments',
        name: 'Hydration',
        icon: '💧',
        color: '#0ea5e9',
        mode: 'count',
        direction: 'at_least',
        unit: 'glasses',
        unitSingular: 'glass',
        step: 1,
        baselineWeekly: null,
        defaultPlan: createEmptyDefaultPlan('count', 8),
        suggestions: []
    },
    {
        id: 'meditation',
        tagline: 'Simple daily yes/no check-in for mindfulness or any routine',
        name: 'Meditation',
        icon: '🧘',
        color: '#a855f7',
        mode: 'binary',
        direction: 'at_least',
        unit: '',
        unitSingular: '',
        step: 1,
        baselineWeekly: null,
        defaultPlan: createEmptyDefaultPlan('binary', null),
        suggestions: []
    },
    {
        id: 'screen-limit',
        tagline: 'Cap daily social media or screen time and reclaim your focus',
        name: 'Screen-Time Cap',
        icon: '📵',
        color: '#f43f5e',
        mode: 'count',
        direction: 'at_most',
        unit: 'hrs',
        unitSingular: 'hr',
        step: 0.5,
        baselineWeekly: 21,
        defaultPlan: createEmptyDefaultPlan('count', 2),
        suggestions: []
    }
];

export const formatUnit = (value, tracker) => {
    const num = Number(value ?? 0);
    const plural = tracker?.unit || 'units';
    const singular = tracker?.unitSingular || plural;
    return num === 1 ? singular : plural;
};

export const formatValueWithUnit = (value, tracker) => {
    const num = Number(value ?? 0);
    return `${num} ${formatUnit(num, tracker)}`;
};

export const getModeLabel = (tracker) => {
    if (!tracker) return '';
    if (tracker.mode === 'count') {
        return tracker.direction === 'at_most'
            ? `Limit (${tracker.unit || 'units'})`
            : `Target (${tracker.unit || 'units'})`;
    }
    if (tracker.mode === 'activity') return 'Planned Activity';
    return 'Daily Habit';
};
