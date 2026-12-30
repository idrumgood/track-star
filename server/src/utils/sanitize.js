/**
 * Sanitizes a string by removing potential HTML tags and trimming whitespace.
 * @param {string} input
 * @param {number} [maxLen=200]
 * @returns {string}
 */
const sanitizeString = (input, maxLen = 200) => {
    if (typeof input !== 'string') return '';
    // Basic protection: Remove <script> tags and their contents
    let sanitized = input.replace(/<script\b[^>]*>([\s\S]*?)<\/script>/gim, '');
    // Strip other HTML tags
    sanitized = sanitized.replace(/<[^>]*>?/gm, '').trim();
    if (maxLen && sanitized.length > maxLen) {
        sanitized = sanitized.slice(0, maxLen);
    }
    return sanitized;
};

/**
 * Sanitizes an array of strings.
 * @param {Array} arr
 * @param {number} [maxItems=50]
 * @returns {Array<string>}
 */
const sanitizeArray = (arr, maxItems = 50) => {
    if (!Array.isArray(arr)) return [];
    const seen = new Set();
    const result = [];
    for (const item of arr) {
        const clean = sanitizeString(item, 100);
        if (clean && !seen.has(clean)) {
            seen.add(clean);
            result.push(clean);
            if (result.length >= maxItems) break;
        }
    }
    return result;
};

/**
 * Sanitizes a hex color string, falling back to emerald if invalid.
 * @param {string} color
 * @param {string} [fallback='#10b981']
 * @returns {string}
 */
const sanitizeColor = (color, fallback = '#10b981') => {
    if (typeof color !== 'string') return fallback;
    const trimmed = color.trim();
    return /^#[0-9a-fA-F]{6}$/.test(trimmed) ? trimmed : fallback;
};

/**
 * Sanitizes a non-negative finite number (or null).
 * @param {*} val
 * @param {number|null} [fallback=null]
 * @param {number} [min=0]
 * @param {number} [max=1000000]
 * @returns {number|null}
 */
const sanitizeNumber = (val, fallback = null, min = 0, max = 1000000) => {
    if (val === null || val === undefined || val === '') return fallback;
    const num = Number(val);
    if (!Number.isFinite(num)) return fallback;
    const clamped = Math.min(max, Math.max(min, num));
    // Round to at most 2 decimal places to avoid float drift (e.g., 0.5 steps)
    return Math.round(clamped * 100) / 100;
};

/**
 * Sanitizes a tracker's defaultPlan map keyed by weekday "0".."6".
 * @param {Object} plan
 * @param {string} mode
 * @returns {Object}
 */
const sanitizeDefaultPlan = (plan, mode = 'count') => {
    const result = {};
    for (let day = 0; day <= 6; day++) {
        const key = String(day);
        const raw = (plan && typeof plan === 'object' && plan[key]) ? plan[key] : {};
        result[key] = {
            target: mode === 'count' ? sanitizeNumber(raw.target, 0, 0, 100000) : null,
            label: mode === 'activity' ? sanitizeString(raw.label || '', 120) : '',
            isOffDay: Boolean(raw.isOffDay)
        };
    }
    return result;
};

module.exports = {
    sanitizeString,
    sanitizeArray,
    sanitizeColor,
    sanitizeNumber,
    sanitizeDefaultPlan
};
