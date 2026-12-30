import { formatUnit } from './trackerTemplates';

/**
 * Generates a contextual, non-judgmental motivational blip when a user logs a day.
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
                    ? `That's ${zeroDaysThisWeek} zero-${unitPlural} days this week — awesome momentum!`
                    : `Zero ${unitPlural} logged. Your future self is cheering for you.`;
                return {
                    tone: 'zero',
                    icon: '🌟',
                    title: 'Zero-Day Logged!',
                    message: detail
                };
            }

            if (actual <= target) {
                const underBy = Math.round((target - actual) * 100) / 100;
                const detail = underBy > 0
                    ? `${underBy} under your daily target of ${target}. Great mindful pacing!`
                    : `Right on your target of ${target} ${unit}. Consistency wins!`;
                return {
                    tone: 'win',
                    icon: '✨',
                    title: 'On Target!',
                    message: detail
                };
            }

            // Over target — supportive & non-judgmental (Sunnyside philosophy)
            const overBy = Math.round((actual - target) * 100) / 100;
            return {
                tone: 'gentle',
                icon: '💛',
                title: `Logged (${overBy} over plan)`,
                message: 'Honest tracking is what drives real change. No guilt — tomorrow is a fresh slate!'
            };
        }

        // direction === 'at_least'
        if (actual >= target && target > 0) {
            const bonus = Math.round((actual - target) * 100) / 100;
            if (bonus > 0) {
                return {
                    tone: 'zero',
                    icon: '🚀',
                    title: 'Above & Beyond!',
                    message: `${actual} ${unit} logged — ${bonus} past today's goal!`
                };
            }
            return {
                tone: 'win',
                icon: '🎯',
                title: 'Target Hit!',
                message: `You hit ${actual} ${unit} for ${tracker.name}. Nice work!`
            };
        }

        if (actual > 0) {
            const remaining = Math.round((target - actual) * 100) / 100;
            return {
                tone: 'progress',
                icon: '💪',
                title: 'Progress Logged',
                message: `${actual} / ${target} ${unitPlural} — ${remaining} more to hit today's goal.`
            };
        }

        return null;
    }

    // activity or binary
    if (day.status === 'completed') {
        const completedCount = weekDays.filter(d => d.status === 'completed').length;
        const suffix = completedCount > 1
            ? ` That's ${completedCount} completed this week!`
            : ' Strong start to the week!';
        const label = tracker.mode === 'activity' && day.plannedActivity
            ? `"${day.plannedActivity}" checked off!`
            : `${tracker.name} checked off!`;
        return {
            tone: 'win',
            icon: '✅',
            title: 'Nice Work!',
            message: `${label}${suffix}`
        };
    }

    return null;
};

/**
 * Computes a weekly reflection / insight banner for a tracker's current week view.
 */
export const getWeeklyInsight = (tracker, weekDays = [], todayId = '') => {
    if (!tracker || !weekDays.length) return null;

    const trackable = weekDays.filter(d => !d.isOffDay);
    if (!trackable.length) {
        return {
            tone: 'neutral',
            icon: '😌',
            headline: 'Rest Week',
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
                    ? ` That's ${Math.round(((tracker.baselineWeekly - plannedTotal) / tracker.baselineWeekly) * 100)}% below your ${tracker.baselineWeekly}/${unitPlural} baseline.`
                    : '';
                return {
                    tone: 'neutral',
                    icon: '🗓️',
                    headline: `Weekly plan: ${plannedTotal} ${unitPlural}`,
                    detail: `Check in each day to build awareness and stay on track.${baselineNote}`
                };
            }

            if (unloggedPast > 0) {
                return {
                    tone: 'gentle',
                    icon: '📝',
                    headline: `${unloggedPast} past ${unloggedPast === 1 ? 'day' : 'days'} waiting for check-in`,
                    detail: `${actualTotal} of ${plannedTotal} ${unitPlural} logged so far${zeroDays ? ` • ${zeroDays} zero-days!` : ''}.`
                };
            }

            if (actualTotal <= plannedTotal) {
                const remaining = Math.round((plannedTotal - actualTotal) * 100) / 100;
                const baselineNote = tracker.baselineWeekly && actualTotal < tracker.baselineWeekly
                    ? ` Down from your ${tracker.baselineWeekly}/wk baseline!`
                    : '';
                return {
                    tone: 'win',
                    icon: '🌟',
                    headline: `${onTargetDays}/${loggedDays.length} logged days on target${zeroDays ? ` • ${zeroDays} zero-days` : ''}`,
                    detail: `${remaining} ${unitPlural} remaining in this week's plan.${baselineNote}`
                };
            }

            const over = Math.round((actualTotal - plannedTotal) * 100) / 100;
            return {
                tone: 'gentle',
                icon: '💛',
                headline: `${over} ${unitPlural} over this week's plan`,
                detail: `You've still logged ${loggedDays.length} days${zeroDays ? ` and banked ${zeroDays} zero-days` : ''} — every check-in builds momentum.`
            };
        }

        // count + at_least
        const pct = plannedTotal > 0 ? Math.min(100, Math.round((actualTotal / plannedTotal) * 100)) : 0;
        if (actualTotal >= plannedTotal && plannedTotal > 0) {
            return {
                tone: 'win',
                icon: '🏆',
                headline: `Weekly goal reached! (${actualTotal} / ${plannedTotal} ${unitPlural})`,
                detail: `${onTargetDays} days hit target this week. Keep rolling!`
            };
        }
        return {
            tone: loggedDays.length > 0 ? 'progress' : 'neutral',
            icon: '📈',
            headline: `${actualTotal} / ${plannedTotal} ${unitPlural} logged (${pct}%)`,
            detail: loggedDays.length > 0
                ? `${onTargetDays} of ${trackable.length} days at target so far.`
                : `Log your daily progress to watch your week fill up.`
        };
    }

    // activity or binary
    const completed = trackable.filter(d => d.status === 'completed').length;
    const dueTrackable = trackable.filter(d => !todayId || d.id <= todayId).length;
    const pct = trackable.length > 0 ? Math.round((completed / trackable.length) * 100) : 0;

    if (completed === trackable.length) {
        return {
            tone: 'win',
            icon: '🏆',
            headline: 'Perfect Week!',
            detail: `All ${completed} planned days completed. Incredible consistency!`
        };
    }

    if (completed > 0 && completed >= dueTrackable) {
        return {
            tone: 'win',
            icon: '🔥',
            headline: `On pace — ${completed}/${trackable.length} done (${pct}%)`,
            detail: 'You have completed every scheduled day so far this week!'
        };
    }

    return {
        tone: completed > 0 ? 'progress' : 'neutral',
        icon: '📅',
        headline: `${completed} of ${trackable.length} planned days completed`,
        detail: 'Tap any day card to check it off, or use Plan Week to adjust your schedule.'
    };
};
