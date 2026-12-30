export const ACCENT_PALETTE = [
    { name: 'Signal Green', value: '#16c784' },
    { name: 'Strava Orange', value: '#fc4c02' },
    { name: 'Hevy Cobalt', value: '#267fe8' },
    { name: 'Amber', value: '#f59e0b' },
    { name: 'Cyan', value: '#06b6d4' },
    { name: 'Violet', value: '#8b5cf6' },
    { name: 'Crimson', value: '#ef4444' },
    { name: 'Magenta', value: '#ec4899' }
];

export const ICON_PRESETS = [
    { id: 'wine', label: 'Drinks' },
    { id: 'dumbbell', label: 'Strength' },
    { id: 'footprints', label: 'Run / Walk' },
    { id: 'bike', label: 'Cycling' },
    { id: 'activity', label: 'Cardio' },
    { id: 'book-open', label: 'Reading' },
    { id: 'droplets', label: 'Hydration' },
    { id: 'brain', label: 'Mindfulness' },
    { id: 'smartphone', label: 'Screen Time' },
    { id: 'moon', label: 'Sleep' },
    { id: 'coffee', label: 'Caffeine' },
    { id: 'utensils', label: 'Nutrition' },
    { id: 'pill', label: 'Supplements' },
    { id: 'timer', label: 'Focus' },
    { id: 'pen-line', label: 'Writing' },
    { id: 'music', label: 'Practice' },
    { id: 'heart', label: 'Health' },
    { id: 'target', label: 'Goal' }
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
        tagline: 'Plan daily drink caps, log dry days, and reduce weekly intake.',
        name: 'Mindful Drinking',
        icon: 'wine',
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
        tagline: 'Schedule daily sessions, rest days, and extra work across the week.',
        name: 'Workouts',
        icon: 'dumbbell',
        color: '#fc4c02',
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
            '6': { target: null, label: 'Mobility', isOffDay: false },
            '0': { target: null, label: '', isOffDay: true }
        },
        suggestions: ['Running', 'Strength', 'Cycling', 'Yoga', 'Swimming', 'Walking', 'Hiking', 'HIIT']
    },
    {
        id: 'reading',
        tagline: 'Set a daily page target and track weekly reading volume.',
        name: 'Daily Reading',
        icon: 'book-open',
        color: '#267fe8',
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
        tagline: 'Log daily water intake with single-tap increments.',
        name: 'Hydration',
        icon: 'droplets',
        color: '#06b6d4',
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
        tagline: 'Minimal daily check-in for mindfulness or any routine.',
        name: 'Meditation',
        icon: 'brain',
        color: '#8b5cf6',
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
        tagline: 'Cap daily screen time and stay under your weekly budget.',
        name: 'Screen-Time Cap',
        icon: 'smartphone',
        color: '#ef4444',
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
            ? `LIMIT · ${(tracker.unit || 'UNITS').toUpperCase()}`
            : `TARGET · ${(tracker.unit || 'UNITS').toUpperCase()}`;
    }
    if (tracker.mode === 'activity') return 'PLANNED ACTIVITY';
    return 'DAILY HABIT';
};
