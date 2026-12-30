import { formatUnit } from './trackerTemplates';

/**
 * Generates a contextual, grounded motivational blip when a user logs a day.
 * Returns Lucide icon names (rendered via TrackerIcon) — no emojis.
 */
export const getLogBlip = (tracker, day, weekDays = []) => {
    if (!tracker || !day) return null;

    const unit = formatUnit(day.actualValue ?? 0, tracker);
    const unitPlural = tracker.unit || 'units';

    if (tracker.mode === 'count') {
        const target = Number(day.plannedTarget ?? 0);
        const actual = Number(day.actualValue ?? 0);

        if (tracker.direction === 'at_most') {
            if (!day.logged) return null;

            const zeroDaysThisWeek = weekDays.filter(
                d => !d.isOffDay && d.logged && d.actualValue === 0
            ).length;

            if (actual === 0) {
                const detail = zeroDaysThisWeek > 1
                    ? `${zeroDaysThisWeek} zero-${unitPlural} days logged this week.`
                    : `Zero ${unitPlural} logged. Strong discipline.`;
                return {
                    tone: 'zero',
                    icon: 'award',
                    title: 'Zero-Day Logged',
                    message: detail
                };
            }

            if (actual <= target) {
                const underBy = Math.round((target - actual) * 100) / 100;
                const detail = underBy > 0
                    ? `${underBy} under your daily cap of ${target}. Solid pacing.`
                    : `Right on your target of ${target} ${unit}.`;
                return {
                    tone: 'win',
                    icon: 'check-circle',
                    title: 'On Target',
                    message: detail
                };
            }

            const overBy = Math.round((actual - target) * 100) / 100;
            return {
                tone: 'gentle',
                icon: 'trending-down',
                title: `Logged (${overBy} over plan)`,
                message: 'Honest logging drives long-term progress. Reset tomorrow.'
            };
        }

        // direction === 'at_least'
        if (actual >= target && target > 0) {
            const bonus = Math.round((actual - target) * 100) / 100;
            if (bonus > 0) {
                return {
                    tone: 'zero',
                    icon: 'zap',
                    title: 'Above Target',
                    message: `${actual} ${unit} logged — ${bonus} past today’s goal.`
                };
            }
            return {
                tone: 'win',
                icon: 'check-circle',
                title: 'Target Hit',
                message: `${actual} ${unit} completed for ${tracker.name}.`
            };
        }

        if (actual > 0) {
            const remaining = Math.round((target - actual) * 100) / 100;
            return {
                tone: 'progress',
                icon: 'trending-up',
                title: 'Progress Logged',
                message: `${actual} / ${target} ${unitPlural} — ${remaining} remaining today.`
            };
        }

        return null;
    }

    if (day.status === 'completed') {
        const completedCount = weekDays.filter(d => d.status === 'completed').length;
        const suffix = completedCount > 1
            ? ` ${completedCount} completed this week.`
            : ' Solid start to the week.';
        const label = tracker.mode === 'activity' && day.plannedActivity
            ? `${day.plannedActivity} completed.`
            : `${tracker.name} completed.`;
        return {
            tone: 'win',
            icon: 'check-circle',
            title: 'Session Logged',
            message: `${label}${suffix}`
        };
    }

    return null;
};

/**
 * Computes a concise weekly reflection strip for a tracker's weekly view.
 */
export const getWeeklyInsight = (tracker, weekDays = [], todayId = '') => {
    if (!tracker || !weekDays.length) return null;

    const trackable = weekDays.filter(d => !d.isOffDay);
    if (!trackable.length) {
        return {
            tone: 'neutral',
            icon: 'moon',
            headline: 'Scheduled Off Week',
            detail: 'All days this week are marked as off days.'
        };
    }

    if (tracker.mode === 'count') {
        const unitPlural = tracker.unit || 'units';
        const plannedTotal = Math.round(trackable.reduce((s, d) => s + Number(d.plannedTarget || 0), 0) * 100) / 100;
        const loggedDays = trackable.filter(d => d.logged && d.actualValue !== null);
        const actualTotal = Math.round(loggedDays.reduce((s, d) => s + Number(d.actualValue || 0), 0) * 100) / 100;
        const zeroDays = loggedDays.filter(d => d.actualValue === 0).length;
        const onTargetDays = loggedDays.filter(d => d.status === 'on_target').length;
        const unloggedPast = trackable.filter(d => d.status === 'unlogged').length;

        if (tracker.direction === 'at_most') {
            if (loggedDays.length === 0) {
                const baselineNote = tracker.baselineWeekly && plannedTotal < tracker.baselineWeekly
                    ? ` ${Math.round(((tracker.baselineWeekly - plannedTotal) / tracker.baselineWeekly) * 100)}% below your ${tracker.baselineWeekly}/wk baseline.`
                    : '';
                return {
                    tone: 'neutral',
                    icon: 'calendar',
                    headline: `Weekly cap: ${plannedTotal} ${unitPlural}`,
                    detail: `Log each day to stay calibrated.${baselineNote}`
                };
            }

            if (unloggedPast > 0) {
                return {
                    tone: 'gentle',
                    icon: 'calendar',
                    headline: `${unloggedPast} past ${unloggedPast === 1 ? 'day' : 'days'} need check-in`,
                    detail: `${actualTotal} of ${plannedTotal} ${unitPlural} logged${zeroDays ? ` · ${zeroDays} zero-days` : ''}.`
                };
            }

            if (actualTotal <= plannedTotal) {
                const remaining = Math.round((plannedTotal - actualTotal) * 100) / 100;
                const baselineNote = tracker.baselineWeekly && actualTotal < tracker.baselineWeekly
                    ? ` Down from your ${tracker.baselineWeekly}/wk baseline.`
                    : '';
                return {
                    tone: 'win',
                    icon: 'award',
                    headline: `${onTargetDays}/${loggedDays.length} days on target${zeroDays ? ` · ${zeroDays} zero-days` : ''}`,
                    detail: `${remaining} ${unitPlural} remaining in this week’s budget.${baselineNote}`
                };
            }

            const over = Math.round((actualTotal - plannedTotal) * 100) / 100;
            return {
                tone: 'gentle',
                icon: 'trending-down',
                headline: `${over} ${unitPlural} over weekly plan`,
                detail: `${loggedDays.length} days logged${zeroDays ? ` · ${zeroDays} zero-days banked` : ''}. Stay consistent with check-ins.`
            };
        }

        const pct = plannedTotal > 0 ? Math.min(100, Math.round((actualTotal / plannedTotal) * 100)) : 0;
        if (actualTotal >= plannedTotal && plannedTotal > 0) {
            return {
                tone: 'win',
                icon: 'award',
                headline: `Weekly goal reached (${actualTotal} / ${plannedTotal} ${unitPlural})`,
                detail: `${onTargetDays} days hit target this week.`
            };
        }
        return {
            tone: loggedDays.length > 0 ? 'progress' : 'neutral',
            icon: 'trending-up',
            headline: `${actualTotal} / ${plannedTotal} ${unitPlural} logged (${pct}%)`,
            detail: loggedDays.length > 0
                ? `${onTargetDays} of ${trackable.length} days at target so far.`
                : 'Log daily progress to build weekly volume.'
        };
    }

    const completed = trackable.filter(d => d.status === 'completed').length;
    const dueTrackable = trackable.filter(d => !todayId || d.id <= todayId).length;
    const pct = trackable.length > 0 ? Math.round((completed / trackable.length) * 100) : 0;

    if (completed === trackable.length) {
        return {
            tone: 'win',
            icon: 'award',
            headline: 'Perfect Week',
            detail: `All ${completed} planned sessions completed.`
        };
    }

    if (completed > 0 && completed >= dueTrackable) {
        return {
            tone: 'win',
            icon: 'flame',
            headline: `On pace — ${completed}/${trackable.length} completed (${pct}%)`,
            detail: 'Every scheduled day to date is checked off.'
        };
    }

    return {
        tone: completed > 0 ? 'progress' : 'neutral',
        icon: 'calendar',
        headline: `${completed} of ${trackable.length} planned days completed`,
        detail: 'Click any day to log completion or open Plan Week to adjust targets.'
    };
};
