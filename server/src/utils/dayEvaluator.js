const { parseDateId } = require('./dateUtils');

const VALID_MODES = ['count', 'activity', 'binary'];
const VALID_DIRECTIONS = ['at_least', 'at_most'];

/**
 * Looks up the default plan slot for a given UTC date.
 * @param {Object} tracker
 * @param {Date} dateObj
 */
const getDefaultPlanForDate = (tracker, dateObj) => {
    const weekday = String(dateObj.getUTCDay()); // "0" (Sun) .. "6" (Sat)
    const slot = tracker?.defaultPlan?.[weekday];
    if (slot) return slot;
    return {
        target: tracker?.mode === 'count' ? 0 : null,
        label: '',
        isOffDay: false
    };
};

/**
 * Creates a default day record from a tracker's default weekly plan.
 */
const createDefaultDay = (tracker, dateId, dateObj = parseDateId(dateId)) => {
    const slot = getDefaultPlanForDate(tracker, dateObj);
    const mode = tracker?.mode || 'activity';

    return {
        date: dateObj.toISOString(),
        isOffDay: Boolean(slot.isOffDay),
        plannedTarget: mode === 'count' ? Number(slot.target ?? 0) : null,
        plannedActivity: mode === 'activity' ? (slot.label || '') : '',
        actualValue: null,
        logged: false,
        status: slot.isOffDay ? 'off_day' : 'pending',
        extras: [],
        note: ''
    };
};

/**
 * Evaluates canonical status for a day based on tracker mode, direction, and todayId.
 *
 * Status values:
 * - 'off_day'     : Scheduled rest/off day (neutral, preserves streaks)
 * - 'completed'   : activity or binary day marked complete
 * - 'on_target'   : count day logged and meeting goal (<= target for at_most, >= target for at_least)
 * - 'over_target' : count (at_most) day logged above planned target
 * - 'partial'     : count (at_least) day logged > 0 but below planned target
 * - 'unlogged'    : past count (at_most) day not yet checked in
 * - 'skipped'     : past activity/binary or at_least count day with no completion
 * - 'pending'     : today or future day not yet logged/completed
 */
const evaluateDayStatus = (tracker, dateId, dayData, todayId) => {
    if (dayData.isOffDay) {
        return 'off_day';
    }

    const mode = tracker?.mode || 'activity';
    const direction = tracker?.direction || 'at_least';
    const isPast = dateId < todayId;

    if (mode === 'count') {
        const target = Number(dayData.plannedTarget ?? 0);
        const hasValue = dayData.actualValue !== null && dayData.actualValue !== undefined;
        const isLogged = Boolean(dayData.logged) || hasValue;

        if (!isLogged) {
            if (isPast) {
                return direction === 'at_most' ? 'unlogged' : 'skipped';
            }
            return 'pending';
        }

        const actual = Number(dayData.actualValue ?? 0);

        if (direction === 'at_most') {
            return actual <= target ? 'on_target' : 'over_target';
        }

        // direction === 'at_least'
        if (actual >= target && target > 0) {
            return 'on_target';
        }
        if (target === 0 && actual >= 0) {
            return 'on_target';
        }
        if (actual > 0) {
            return 'partial';
        }
        return isPast ? 'skipped' : 'pending';
    }

    // activity or binary mode
    if (dayData.status === 'completed' || dayData.logged) {
        return 'completed';
    }
    if (isPast) {
        return 'skipped';
    }
    return 'pending';
};

/**
 * Formats a stored day record into the API response shape.
 */
const mapDayResponse = (tracker, dateId, rawDay, todayId) => {
    const dateObj = rawDay.date ? new Date(rawDay.date) : parseDateId(dateId);
    const mode = tracker?.mode || 'activity';
    const isOffDay = Boolean(rawDay.isOffDay);
    const plannedTarget = mode === 'count'
        ? (rawDay.plannedTarget !== undefined && rawDay.plannedTarget !== null ? Number(rawDay.plannedTarget) : 0)
        : null;
    const actualValue = mode === 'count' && rawDay.actualValue !== undefined && rawDay.actualValue !== null
        ? Number(rawDay.actualValue)
        : null;
    const logged = Boolean(rawDay.logged) || actualValue !== null || rawDay.status === 'completed';

    const normalized = {
        date: dateObj.toISOString(),
        isOffDay,
        plannedTarget,
        plannedActivity: rawDay.plannedActivity || '',
        actualValue,
        logged,
        status: rawDay.status || 'pending',
        extras: Array.isArray(rawDay.extras) ? rawDay.extras : [],
        note: rawDay.note || ''
    };

    const evaluatedStatus = evaluateDayStatus(tracker, dateId, normalized, todayId);

    return {
        id: dateId,
        date: normalized.date,
        dayName: dateObj.toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' }),
        isOffDay: normalized.isOffDay,
        plannedTarget: normalized.plannedTarget,
        plannedActivity: normalized.plannedActivity,
        actualValue: normalized.actualValue,
        logged: normalized.logged,
        status: evaluatedStatus,
        extras: normalized.extras,
        note: normalized.note
    };
};

const isDayWin = (status) => status === 'completed' || status === 'on_target';

module.exports = {
    VALID_MODES,
    VALID_DIRECTIONS,
    getDefaultPlanForDate,
    createDefaultDay,
    evaluateDayStatus,
    mapDayResponse,
    isDayWin
};
