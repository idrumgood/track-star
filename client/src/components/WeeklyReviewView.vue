<script setup>
import { ref, computed, onMounted, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import {
    AlertCircle,
    ArrowLeft,
    ArrowRight,
    Check,
    CheckCircle2,
    ChevronDown,
    ChevronLeft,
    ChevronRight,
    ChevronUp,
    ClipboardCheck,
    Copy,
    Download,
    FileText,
    Minus,
    Plus,
    RotateCcw,
    TrendingDown,
    TrendingUp
} from 'lucide-vue-next';
import TrackerIcon from './TrackerIcon.vue';
import { apiFetch } from '../utils/api';
import {
    getLocalTodayId,
    getMondayId,
    shiftDateId,
    formatWeekRangeLabel
} from '../utils/dateHelpers';
import { formatUnit, getModeLabel } from '../utils/trackerTemplates';
import { exportWeeklyRecapPng, getRecapTitle } from '../utils/recapCardExporter';
import { invalidateMonthCache } from '../utils/statsCache';
import { useTheme } from '../composables/useTheme';
import { useToast } from '../composables/useToast';

const props = defineProps({
    user: { type: Object, required: true }
});

const route = useRoute();
const router = useRouter();
const { theme } = useTheme();
const { showBlip } = useToast();

const todayId = ref(getLocalTodayId());
const currentMondayId = computed(() => getMondayId(todayId.value));
const lastWeekMondayId = computed(() => shiftDateId(currentMondayId.value, -7));

const targetWeekStart = ref(
    typeof route.query.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(route.query.date)
        ? getMondayId(route.query.date)
        : lastWeekMondayId.value
);

const activeStep = ref(1); // 1 = Recap & Reflect, 2 = Plan Next Week
const reviewData = ref(null);
const isLoading = ref(true);
const error = ref(null);

const reflectionText = ref('');
const isSaving = ref(false);
const draftPlans = ref({}); // { [trackerId]: Array<dayDraft> }
const expandedTrackers = ref({}); // { [trackerId]: boolean }
const helperMessages = ref({}); // { [trackerId]: string }

const weekdayShort = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

const weekRangeLabel = computed(() => {
    if (!reviewData.value) return '';
    return formatWeekRangeLabel(reviewData.value.weekStart, reviewData.value.weekEnd);
});

const nextWeekRangeLabel = computed(() => {
    if (!reviewData.value) return '';
    return formatWeekRangeLabel(reviewData.value.nextWeekStart, reviewData.value.nextWeekEnd);
});

const weekHeading = computed(() => {
    if (!reviewData.value) return 'Weekly Review';
    if (reviewData.value.weekStart === lastWeekMondayId.value) return 'Last Week Recap';
    if (reviewData.value.weekStart === currentMondayId.value) return 'This Week So Far';
    return `Week of ${formatWeekRangeLabel(reviewData.value.weekStart, reviewData.value.weekEnd)}`;
});

const recapTitle = computed(() => getRecapTitle(reviewData.value?.overall));
const isCompleted = computed(() => Boolean(reviewData.value?.review?.completedAt));

const initializeDraftPlans = (data) => {
    const nextDrafts = {};
    const nextExpanded = {};
    const nextHelpers = {};

    (data?.trackers || []).forEach(({ tracker, nextWeekDays }) => {
        nextDrafts[tracker.id] = (nextWeekDays || []).map(d => ({
            id: d.id,
            dayName: d.dayName,
            isOffDay: Boolean(d.isOffDay),
            plannedTarget: tracker.mode === 'count' ? Number(d.plannedTarget ?? 0) : null,
            plannedActivity: tracker.mode === 'activity' ? (d.plannedActivity || '') : ''
        }));
        nextExpanded[tracker.id] = false;
        nextHelpers[tracker.id] = '';
    });

    draftPlans.value = nextDrafts;
    expandedTrackers.value = nextExpanded;
    helperMessages.value = nextHelpers;
};

const fetchReview = async () => {
    if (!props.user) return;
    isLoading.value = true;
    error.value = null;
    todayId.value = getLocalTodayId();

    try {
        const res = await apiFetch(
            `/api/review/week?date=${targetWeekStart.value}&today=${todayId.value}`
        );
        if (res.ok) {
            const data = await res.json();
            reviewData.value = data;
            reflectionText.value = data.review?.reflection || '';
            initializeDraftPlans(data);
        } else {
            error.value = 'Could not load your weekly review. Please try again.';
        }
    } catch (e) {
        console.error('Failed to fetch weekly review:', e);
        error.value = 'Unable to connect to the server.';
    } finally {
        isLoading.value = false;
    }
};

onMounted(fetchReview);

watch(() => props.user?.id, fetchReview);

watch(() => route.query.date, (newDate) => {
    if (typeof newDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(newDate)) {
        const normalized = getMondayId(newDate);
        if (normalized !== targetWeekStart.value) {
            targetWeekStart.value = normalized;
            fetchReview();
        }
    }
});

const changeWeek = (offsetWeeks) => {
    targetWeekStart.value = shiftDateId(targetWeekStart.value, offsetWeeks * 7);
    activeStep.value = 1;
    fetchReview();
};

const jumpToWeek = (mondayId) => {
    if (targetWeekStart.value === mondayId) return;
    targetWeekStart.value = mondayId;
    activeStep.value = 1;
    fetchReview();
};

const getDayCellClass = (day) => {
    if (day.isOffDay || day.status === 'off_day') return 'cell-off';
    if (day.status === 'completed' || day.status === 'on_target') return 'cell-win';
    if (day.status === 'over_target') return 'cell-over';
    if (day.status === 'partial') return 'cell-partial';
    if (day.status === 'skipped') return 'cell-skipped';
    if (day.status === 'unlogged') return 'cell-unlogged';
    return 'cell-pending';
};

const getDayTooltip = (tracker, day) => {
    if (day.isOffDay) return `${day.dayName}: ${tracker.mode === 'activity' ? 'Rest Day' : 'Off Day'}`;
    if (tracker.mode === 'count') {
        if (!day.logged) return `${day.dayName}: Unlogged (Plan ${day.plannedTarget ?? 0})`;
        return `${day.dayName}: ${day.actualValue} / ${day.plannedTarget ?? 0} ${formatUnit(day.actualValue, tracker)}`;
    }
    const label = tracker.mode === 'activity' && day.plannedActivity ? ` · ${day.plannedActivity}` : '';
    return `${day.dayName}: ${day.status}${label}`;
};

const formatDeltaBadge = (tracker, summary) => {
    if (tracker.mode === 'count') {
        if (summary.deltaActual === null) return null;
        if (summary.deltaActual === 0) return { text: 'Same as prior wk', positive: true, neutral: true };
        const sign = summary.deltaActual > 0 ? '+' : '';
        const positive = tracker.direction === 'at_most'
            ? summary.deltaActual < 0
            : summary.deltaActual > 0;
        return {
            text: `${sign}${summary.deltaActual} ${formatUnit(Math.abs(summary.deltaActual), tracker)} vs prior wk`,
            positive,
            neutral: false
        };
    }

    if (!summary.priorLoggedDays) return null;
    if (summary.deltaWinDays === 0) return { text: 'Same as prior wk', positive: true, neutral: true };
    const sign = summary.deltaWinDays > 0 ? '+' : '';
    return {
        text: `${sign}${summary.deltaWinDays} ${Math.abs(summary.deltaWinDays) === 1 ? 'day' : 'days'} vs prior wk`,
        positive: summary.deltaWinDays > 0,
        neutral: false
    };
};

// Step 2: Next-week draft summary & quick actions
const getDraftSummary = (tracker) => {
    const days = draftPlans.value[tracker.id] || [];
    const active = days.filter(d => !d.isOffDay);
    if (tracker.mode === 'count') {
        const total = Math.round(active.reduce((s, d) => s + Number(d.plannedTarget || 0), 0) * 100) / 100;
        const zeroDays = active.filter(d => Number(d.plannedTarget || 0) === 0).length;
        return { total, zeroDays, activeCount: active.length };
    }
    return { total: active.length, zeroDays: 0, activeCount: active.length };
};

const applyDefaultForTracker = (tracker) => {
    const days = draftPlans.value[tracker.id];
    if (!days || !tracker.defaultPlan) return;
    draftPlans.value[tracker.id] = days.map(d => {
        const wd = String(new Date(`${d.id}T12:00:00Z`).getUTCDay());
        const slot = tracker.defaultPlan[wd];
        if (!slot) return d;
        return {
            ...d,
            isOffDay: Boolean(slot.isOffDay),
            plannedTarget: tracker.mode === 'count' ? Number(slot.target ?? 0) : null,
            plannedActivity: tracker.mode === 'activity' ? (slot.label || '') : ''
        };
    });
    helperMessages.value[tracker.id] = 'Applied default schedule.';
};

const copyReviewedWeekForTracker = (entry) => {
    const { tracker, days: reviewedDays } = entry;
    const draft = draftPlans.value[tracker.id];
    if (!draft || !reviewedDays?.length) return;
    draftPlans.value[tracker.id] = draft.map((d, idx) => {
        const prev = reviewedDays[idx];
        if (!prev) return d;
        return {
            ...d,
            isOffDay: Boolean(prev.isOffDay),
            plannedTarget: tracker.mode === 'count' ? Number(prev.plannedTarget ?? 0) : null,
            plannedActivity: tracker.mode === 'activity' ? (prev.plannedActivity || '') : ''
        };
    });
    helperMessages.value[tracker.id] = 'Copied reviewed week plan.';
};

const stepAdjustForTracker = (tracker, direction) => {
    const days = draftPlans.value[tracker.id];
    if (!days || tracker.mode !== 'count') return;
    const step = Number(tracker.step || 1);

    if (direction === 'down') {
        let maxIdx = -1;
        let maxVal = 0;
        days.forEach((d, idx) => {
            if (!d.isOffDay && Number(d.plannedTarget) > maxVal) {
                maxVal = Number(d.plannedTarget);
                maxIdx = idx;
            }
        });
        if (maxIdx !== -1) {
            days[maxIdx].plannedTarget = Math.max(0, Math.round((maxVal - step) * 100) / 100);
            helperMessages.value[tracker.id] = `Trimmed ${days[maxIdx].dayName} by ${step}.`;
        } else {
            helperMessages.value[tracker.id] = 'Already at 0 across the week.';
        }
    } else {
        let minIdx = -1;
        let minVal = Infinity;
        days.forEach((d, idx) => {
            if (!d.isOffDay && Number(d.plannedTarget) < minVal) {
                minVal = Number(d.plannedTarget);
                minIdx = idx;
            }
        });
        if (minIdx !== -1) {
            days[minIdx].plannedTarget = Math.round((minVal + step) * 100) / 100;
            helperMessages.value[tracker.id] = `Boosted ${days[minIdx].dayName} by +${step}.`;
        }
    }
};

const copyReviewedWeekForAll = () => {
    (reviewData.value?.trackers || []).forEach(entry => copyReviewedWeekForTracker(entry));
};

const applyDefaultForAll = () => {
    (reviewData.value?.trackers || []).forEach(entry => applyDefaultForTracker(entry.tracker));
};

const toggleExpand = (trackerId) => {
    expandedTrackers.value[trackerId] = !expandedTrackers.value[trackerId];
};

const saveReflectionOnly = async () => {
    if (!reviewData.value || isSaving.value) return;
    isSaving.value = true;
    try {
        const res = await apiFetch('/api/review/week/complete', {
            method: 'POST',
            body: JSON.stringify({
                weekStart: reviewData.value.weekStart,
                reflection: reflectionText.value.trim(),
                today: todayId.value
            })
        });
        if (res.ok) {
            const result = await res.json();
            reviewData.value.review = result.review;
            showBlip({
                icon: 'check-circle',
                title: 'Reflection Saved',
                message: `Saved for ${weekRangeLabel.value}.`,
                tone: 'win'
            });
        }
    } catch (e) {
        console.error('Failed to save reflection:', e);
    } finally {
        isSaving.value = false;
    }
};

const completeReviewAndSavePlans = async () => {
    if (!reviewData.value || isSaving.value) return;
    isSaving.value = true;

    const plans = (reviewData.value.trackers || []).map(({ tracker }) => ({
        trackerId: tracker.id,
        days: (draftPlans.value[tracker.id] || []).map(d => {
            const out = { id: d.id, isOffDay: Boolean(d.isOffDay) };
            if (tracker.mode === 'count') {
                out.plannedTarget = Math.max(0, Number(d.plannedTarget) || 0);
            } else if (tracker.mode === 'activity') {
                out.plannedActivity = (d.plannedActivity || '').trim();
            }
            return out;
        })
    }));

    try {
        const res = await apiFetch('/api/review/week/complete', {
            method: 'POST',
            body: JSON.stringify({
                weekStart: reviewData.value.weekStart,
                reflection: reflectionText.value.trim(),
                plans,
                today: todayId.value
            })
        });

        if (!res.ok) throw new Error('Save failed');

        const result = await res.json();
        reviewData.value.review = result.review;

        // Invalidate stats cache for every planned day/tracker
        plans.forEach(plan => {
            plan.days.forEach(d => invalidateMonthCache(props.user.id, plan.trackerId, d.id));
        });

        showBlip({
            icon: 'award',
            title: 'Weekly Review Complete',
            message: `Saved ${result.plannedTrackersCount} tracker ${result.plannedTrackersCount === 1 ? 'plan' : 'plans'} for ${nextWeekRangeLabel.value}.`,
            tone: 'win'
        });

        router.push('/');
    } catch (e) {
        console.error('Failed to complete weekly review:', e);
        showBlip({
            icon: 'trending-down',
            title: 'Could not save review',
            message: 'Please try again.',
            tone: 'gentle'
        });
    } finally {
        isSaving.value = false;
    }
};

const handleDownloadRecap = () => {
    if (!reviewData.value) return;
    const ok = exportWeeklyRecapPng(reviewData.value, {
        theme: theme.value,
        reflection: reflectionText.value
    });
    if (ok) {
        showBlip({
            icon: 'check-circle',
            title: 'Recap Card Downloaded',
            message: `Saved track-star-recap-${reviewData.value.weekStart}.png`,
            tone: 'win'
        });
    }
};
</script>

<template>
  <div class="review-view">
    <!-- Top Header -->
    <header class="review-header flat-card">
      <div class="header-top">
        <div class="header-copy">
          <div class="kicker-row">
            <span class="micro-label kicker">WEEKLY REVIEW RITUAL</span>
            <span v-if="weekRangeLabel" class="range-tag mono">{{ weekRangeLabel }}</span>
            <span v-if="isCompleted" class="completed-tag">
              <CheckCircle2 :size="12" />
              <span>REVIEWED</span>
            </span>
          </div>
          <h1>{{ weekHeading }}</h1>
          <p v-if="reviewData?.overall?.bestDay" class="header-sub">
            {{ recapTitle }} · Strongest day was <strong>{{ reviewData.overall.bestDay.dayName }}</strong> ({{ reviewData.overall.bestDay.winRate }}% on target).
          </p>
          <p v-else-if="reviewData" class="header-sub">
            {{ recapTitle }} · Review your habits across the week and calibrate your next schedule in one pass.
          </p>
        </div>

        <div class="header-actions">
          <div class="week-nav">
            <button class="btn-secondary nav-icon-btn" @click="changeWeek(-1)" aria-label="Previous week">
              <ChevronLeft :size="15" />
            </button>
            <button
              class="btn-secondary nav-pill"
              :class="{ active: targetWeekStart === lastWeekMondayId }"
              @click="jumpToWeek(lastWeekMondayId)"
            >
              Last Week
            </button>
            <button
              class="btn-secondary nav-pill"
              :class="{ active: targetWeekStart === currentMondayId }"
              @click="jumpToWeek(currentMondayId)"
            >
              This Week
            </button>
            <button
              class="btn-secondary nav-icon-btn"
              :disabled="targetWeekStart >= currentMondayId"
              @click="changeWeek(1)"
              aria-label="Next week"
            >
              <ChevronRight :size="15" />
            </button>
          </div>

          <button
            v-if="reviewData && reviewData.trackers.length"
            class="btn-secondary"
            @click="handleDownloadRecap"
            title="Download flat PNG recap card"
          >
            <Download :size="14" />
            <span>Download Card</span>
          </button>
        </div>
      </div>

      <!-- Step Tabs -->
      <div v-if="reviewData && reviewData.trackers.length" class="step-bar">
        <button
          class="step-tab"
          :class="{ active: activeStep === 1 }"
          @click="activeStep = 1"
        >
          <span class="step-num mono">01</span>
          <span>Recap &amp; Reflect</span>
        </button>
        <button
          class="step-tab"
          :class="{ active: activeStep === 2 }"
          @click="activeStep = 2"
        >
          <span class="step-num mono">02</span>
          <span>Plan Next Week ({{ nextWeekRangeLabel }})</span>
        </button>
      </div>
    </header>

    <!-- Error -->
    <div v-if="error" class="state-panel flat-card">
      <AlertCircle :size="24" class="err-icon" />
      <h3>Couldn't load weekly review</h3>
      <p>{{ error }}</p>
      <button class="btn-primary" @click="fetchReview">Retry</button>
    </div>

    <!-- Loading -->
    <div v-else-if="isLoading" class="loading-stack">
      <div class="flat-card skel-strip"></div>
      <div class="recap-grid">
        <div v-for="n in 3" :key="n" class="flat-card skel-card"></div>
      </div>
    </div>

    <!-- Empty State -->
    <div v-else-if="!reviewData || reviewData.trackers.length === 0" class="state-panel flat-card">
      <ClipboardCheck :size="28" class="muted-icon" />
      <h2>No active trackers to review</h2>
      <p>Create a habit tracker on the Today tab first, then come back here each week to reflect and plan ahead.</p>
      <router-link to="/" class="btn-primary link-btn">Go to Today</router-link>
    </div>

    <!-- STEP 1: RECAP & REFLECT -->
    <template v-else-if="activeStep === 1">
      <!-- Overall Cross-Tracker KPI Strip -->
      <section class="kpi-strip flat-card">
        <div class="kpi-cell">
          <span class="micro-label">OVERALL ON-TARGET</span>
          <span class="kpi-val accent mono">{{ reviewData.overall.overallRate }}%</span>
          <span class="kpi-sub mono">{{ reviewData.overall.totalWins }}/{{ reviewData.overall.totalTrackable }} DAYS WON</span>
        </div>

        <div class="kpi-cell">
          <span class="micro-label">PERFECT DAYS</span>
          <span class="kpi-val mono">{{ reviewData.overall.perfectDays }} <small>/ 7</small></span>
          <span class="kpi-sub">All active habits hit</span>
        </div>

        <div v-if="reviewData.overall.hasAtMostTracker" class="kpi-cell">
          <span class="micro-label">DRY / ZERO DAYS</span>
          <span class="kpi-val mono">{{ reviewData.overall.totalDryDays }}</span>
          <span class="kpi-sub">Across limit trackers</span>
        </div>
        <div v-else class="kpi-cell">
          <span class="micro-label">BONUS EXTRAS</span>
          <span class="kpi-val mono">{{ reviewData.overall.totalExtras }}</span>
          <span class="kpi-sub">Logged beyond plan</span>
        </div>

        <div class="kpi-cell">
          <span class="micro-label">STRONGEST DAY</span>
          <span class="kpi-val mono">{{ reviewData.overall.bestDay ? reviewData.overall.bestDay.dayName.slice(0, 3).toUpperCase() : '—' }}</span>
          <span class="kpi-sub mono">
            {{ reviewData.overall.bestDay ? `${reviewData.overall.bestDay.winRate}% (${reviewData.overall.bestDay.wins}/${reviewData.overall.bestDay.trackable})` : 'Log days to unlock' }}
          </span>
        </div>
      </section>

      <!-- Per-Tracker Recap Cards -->
      <section class="recap-grid">
        <article
          v-for="entry in reviewData.trackers"
          :key="entry.tracker.id"
          class="recap-card flat-card"
          :style="{ '--card-accent': entry.tracker.color }"
        >
          <div class="recap-card-top">
            <div class="tracker-id">
              <span class="icon-badge">
                <TrackerIcon :name="entry.tracker.icon" :size="17" />
              </span>
              <div>
                <h3>{{ entry.tracker.name }}</h3>
                <span class="micro-label">{{ getModeLabel(entry.tracker) }}</span>
              </div>
            </div>
            <span class="rate-pill mono">{{ entry.summary.rate }}%</span>
          </div>

          <!-- Primary Metric + WoW Delta -->
          <div class="metric-block">
            <div class="primary-metric mono">
              <template v-if="entry.tracker.mode === 'count'">
                <strong class="metric-accent">{{ entry.summary.actualTotal }}</strong>
                <span class="metric-denom">/ {{ entry.summary.plannedTotal }} {{ formatUnit(entry.summary.plannedTotal, entry.tracker) }}</span>
              </template>
              <template v-else>
                <strong class="metric-accent">{{ entry.summary.winDays }}</strong>
                <span class="metric-denom">/ {{ entry.summary.trackableDays }} days completed</span>
              </template>
            </div>

            <span
              v-if="formatDeltaBadge(entry.tracker, entry.summary)"
              class="delta-chip mono"
              :class="{
                positive: formatDeltaBadge(entry.tracker, entry.summary).positive && !formatDeltaBadge(entry.tracker, entry.summary).neutral,
                negative: !formatDeltaBadge(entry.tracker, entry.summary).positive
              }"
            >
              {{ formatDeltaBadge(entry.tracker, entry.summary).text }}
            </span>
          </div>

          <!-- 7-Day Mini Status Strip -->
          <div class="mini-week-strip">
            <div
              v-for="(day, idx) in entry.days"
              :key="day.id"
              class="mini-day"
              :title="getDayTooltip(entry.tracker, day)"
            >
              <span class="mini-square" :class="getDayCellClass(day)"></span>
              <span class="mini-lbl mono">{{ weekdayShort[idx] }}</span>
            </div>
          </div>

          <!-- Auto Highlights -->
          <div v-if="entry.highlights.length" class="highlights-row">
            <span
              v-for="(hl, idx) in entry.highlights"
              :key="idx"
              class="highlight-chip"
              :class="`hl-${hl.tone}`"
            >
              <TrackerIcon :name="hl.icon" :size="12" />
              <span>{{ hl.label }}</span>
            </span>
          </div>

          <!-- Logged Notes from This Week -->
          <div v-if="entry.notes.length" class="notes-block">
            <span class="micro-label">NOTES</span>
            <div v-for="n in entry.notes" :key="n.id" class="note-item">
              <FileText :size="12" class="note-ico" />
              <span class="note-day mono">{{ n.dayName.slice(0, 3) }}</span>
              <span class="note-text">{{ n.note }}</span>
            </div>
          </div>
        </article>
      </section>

      <!-- Weekly Reflection Card -->
      <section class="reflection-card flat-card">
        <div class="reflection-head">
          <div>
            <span class="micro-label">WEEKLY REFLECTION</span>
            <h2>Capture one takeaway</h2>
          </div>
          <span class="char-count mono">{{ reflectionText.length }}/500</span>
        </div>

        <textarea
          v-model="reflectionText"
          rows="3"
          maxlength="500"
          placeholder="What worked well? What tripped you up, and what one tweak will help next week?"
        ></textarea>

        <div class="reflection-footer">
          <button class="btn-secondary" :disabled="isSaving" @click="saveReflectionOnly">
            <Check :size="14" />
            <span>{{ isSaving ? 'Saving...' : 'Save Reflection' }}</span>
          </button>

          <button class="btn-primary" @click="activeStep = 2">
            <span>Plan Next Week</span>
            <ArrowRight :size="15" />
          </button>
        </div>
      </section>
    </template>

    <!-- STEP 2: QUICK-PLAN NEXT WEEK -->
    <template v-else>
      <section class="plan-toolbar flat-card">
        <div>
          <span class="micro-label">UPCOMING SCHEDULE</span>
          <h2>Plan {{ nextWeekRangeLabel }}</h2>
          <p class="plan-sub">Confirm or tweak every active tracker in one pass before saving.</p>
        </div>

        <div class="bulk-actions">
          <button class="btn-secondary" @click="copyReviewedWeekForAll">
            <Copy :size="14" />
            <span>Copy Reviewed Week (All)</span>
          </button>
          <button class="btn-secondary" @click="applyDefaultForAll">
            <RotateCcw :size="14" />
            <span>Apply Defaults (All)</span>
          </button>
        </div>
      </section>

      <section class="plan-trackers-list">
        <article
          v-for="entry in reviewData.trackers"
          :key="entry.tracker.id"
          class="plan-tracker-card flat-card"
          :style="{ '--card-accent': entry.tracker.color }"
        >
          <div class="plan-card-head">
            <div class="tracker-id">
              <span class="icon-badge">
                <TrackerIcon :name="entry.tracker.icon" :size="17" />
              </span>
              <div>
                <h3>{{ entry.tracker.name }}</h3>
                <div class="draft-summary mono">
                  <template v-if="entry.tracker.mode === 'count'">
                    <strong>{{ getDraftSummary(entry.tracker).total }} {{ formatUnit(getDraftSummary(entry.tracker).total, entry.tracker) }}</strong>
                    <template v-if="entry.tracker.direction === 'at_most'">
                      · {{ getDraftSummary(entry.tracker).zeroDays }} dry {{ getDraftSummary(entry.tracker).zeroDays === 1 ? 'day' : 'days' }}
                    </template>
                  </template>
                  <template v-else>
                    <strong>{{ getDraftSummary(entry.tracker).activeCount }} / 7</strong> active days
                  </template>
                </div>
              </div>
            </div>

            <div class="plan-row-actions">
              <button class="plan-chip-btn" @click="applyDefaultForTracker(entry.tracker)">
                <RotateCcw :size="12" />
                <span>Default</span>
              </button>
              <button class="plan-chip-btn" @click="copyReviewedWeekForTracker(entry)">
                <Copy :size="12" />
                <span>Copy</span>
              </button>
              <button
                v-if="entry.tracker.mode === 'count' && entry.tracker.direction === 'at_most'"
                class="plan-chip-btn accent"
                @click="stepAdjustForTracker(entry.tracker, 'down')"
              >
                <TrendingDown :size="12" />
                <span>Step Down (-{{ entry.tracker.step || 1 }})</span>
              </button>
              <button
                v-else-if="entry.tracker.mode === 'count'"
                class="plan-chip-btn accent"
                @click="stepAdjustForTracker(entry.tracker, 'up')"
              >
                <TrendingUp :size="12" />
                <span>Step Up (+{{ entry.tracker.step || 1 }})</span>
              </button>
              <button class="plan-chip-btn" @click="toggleExpand(entry.tracker.id)">
                <span>{{ expandedTrackers[entry.tracker.id] ? 'Hide Days' : 'Edit Days' }}</span>
                <ChevronUp v-if="expandedTrackers[entry.tracker.id]" :size="13" />
                <ChevronDown v-else :size="13" />
              </button>
            </div>
          </div>

          <p v-if="helperMessages[entry.tracker.id]" class="helper-note">
            {{ helperMessages[entry.tracker.id] }}
          </p>

          <!-- Compact 7-day preview pills when collapsed -->
          <div v-if="!expandedTrackers[entry.tracker.id]" class="compact-days-preview">
            <div
              v-for="d in draftPlans[entry.tracker.id]"
              :key="d.id"
              class="preview-slot"
              :class="{ off: d.isOffDay }"
              @click="toggleExpand(entry.tracker.id)"
            >
              <span class="micro-label">{{ d.dayName.slice(0, 3) }}</span>
              <span class="slot-val mono">
                <template v-if="d.isOffDay">{{ entry.tracker.mode === 'activity' ? 'REST' : 'OFF' }}</template>
                <template v-else-if="entry.tracker.mode === 'count'">{{ d.plannedTarget ?? 0 }}</template>
                <template v-else-if="entry.tracker.mode === 'activity'">{{ d.plannedActivity || '—' }}</template>
                <template v-else>ON</template>
              </span>
            </div>
          </div>

          <!-- Expanded Inline 7-Day Editor -->
          <div v-else class="inline-days-editor">
            <div
              v-for="d in draftPlans[entry.tracker.id]"
              :key="d.id"
              class="editor-row"
              :class="{ off: d.isOffDay }"
            >
              <div class="editor-day">
                <strong>{{ d.dayName }}</strong>
                <span class="mono">{{ d.id.slice(5) }}</span>
              </div>

              <div class="editor-input">
                <template v-if="entry.tracker.mode === 'count'">
                  <div class="mini-stepper">
                    <button
                      type="button"
                      class="s-btn"
                      :disabled="d.isOffDay || d.plannedTarget <= 0"
                      @click="d.plannedTarget = Math.max(0, Math.round((d.plannedTarget - (entry.tracker.step || 1)) * 100) / 100)"
                    >
                      <Minus :size="13" />
                    </button>
                    <input
                      v-model.number="d.plannedTarget"
                      type="number"
                      min="0"
                      :step="entry.tracker.step || 1"
                      :disabled="d.isOffDay"
                      class="num-input mono"
                    />
                    <button
                      type="button"
                      class="s-btn"
                      :disabled="d.isOffDay"
                      @click="d.plannedTarget = Math.round((Number(d.plannedTarget || 0) + (entry.tracker.step || 1)) * 100) / 100"
                    >
                      <Plus :size="13" />
                    </button>
                    <span class="unit-lbl">{{ formatUnit(d.plannedTarget, entry.tracker) }}</span>
                  </div>
                </template>

                <template v-else-if="entry.tracker.mode === 'activity'">
                  <input
                    v-model="d.plannedActivity"
                    type="text"
                    :list="entry.tracker.suggestions?.length ? `review-sugg-${entry.tracker.id}` : undefined"
                    :disabled="d.isOffDay"
                    placeholder="Planned session..."
                    class="text-input"
                  />
                </template>

                <template v-else>
                  <span class="binary-lbl">{{ d.isOffDay ? 'Off Day' : 'Active' }}</span>
                </template>
              </div>

              <label class="row-off">
                <input type="checkbox" v-model="d.isOffDay" />
                <span>{{ entry.tracker.mode === 'activity' ? 'Rest' : 'Off' }}</span>
              </label>
            </div>
            <datalist
              v-if="entry.tracker.mode === 'activity' && entry.tracker.suggestions?.length"
              :id="`review-sugg-${entry.tracker.id}`"
            >
              <option v-for="name in entry.tracker.suggestions" :key="name" :value="name" />
            </datalist>
          </div>
        </article>
      </section>

      <!-- Step 2 Footer -->
      <section class="ritual-footer flat-card">
        <button class="btn-secondary" @click="activeStep = 1">
          <ArrowLeft :size="14" />
          <span>Back to Recap</span>
        </button>

        <button
          class="btn-primary complete-btn"
          :disabled="isSaving"
          @click="completeReviewAndSavePlans"
        >
          <Check :size="15" />
          <span>{{ isSaving ? 'Saving Plans...' : 'Save All Plans & Complete Review' }}</span>
        </button>
      </section>
    </template>
  </div>
</template>

<style scoped>
.review-view {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}

.review-header {
  padding: var(--space-5);
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
  border-left: 3px solid var(--accent-primary);
}

.header-top {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: var(--space-4);
  flex-wrap: wrap;
}

.kicker-row {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.kicker {
  color: var(--accent-primary);
}

.range-tag {
  font-size: 0.74rem;
  font-weight: 600;
  color: var(--text-secondary);
  background: var(--surface-raised);
  border: 1px solid var(--border-color);
  padding: 2px 7px;
  border-radius: var(--radius-xs);
}

.completed-tag {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 0.66rem;
  font-weight: 700;
  letter-spacing: 0.06em;
  padding: 2px 6px;
  border-radius: var(--radius-xs);
  background: rgba(22, 199, 132, 0.14);
  color: var(--accent-primary);
}

.header-copy h1 {
  font-size: 1.55rem;
  margin-top: 4px;
}

.header-sub {
  font-size: 0.86rem;
  color: var(--text-secondary);
  margin-top: 3px;
}

.header-sub strong {
  color: var(--text-primary);
}

.header-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.week-nav {
  display: flex;
  align-items: center;
  gap: 4px;
  flex-wrap: wrap;
}

.nav-icon-btn {
  padding: 8px 9px;
}

.nav-pill.active {
  border-color: var(--accent-primary);
  color: var(--accent-primary);
}

.step-bar {
  display: flex;
  gap: 8px;
  padding-top: var(--space-3);
  border-top: 1px solid var(--border-color);
  flex-wrap: wrap;
}

.step-tab {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 8px 14px;
  border-radius: var(--radius-sm);
  background: var(--surface-raised);
  border: 1px solid var(--border-color);
  color: var(--text-secondary);
  font-weight: 600;
  font-size: 0.84rem;
}

.step-tab:hover {
  color: var(--text-primary);
  border-color: var(--border-strong);
}

.step-tab.active {
  color: var(--text-primary);
  border-color: var(--accent-primary);
  background: var(--surface-hover);
}

.step-num {
  font-size: 0.72rem;
  font-weight: 700;
  color: var(--accent-primary);
}

/* KPI Strip */
.kpi-strip {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
}

.kpi-cell {
  padding: var(--space-5);
  display: flex;
  flex-direction: column;
  gap: 4px;
  border-right: 1px solid var(--border-color);
}

.kpi-cell:last-child {
  border-right: none;
}

.kpi-val {
  font-size: 1.85rem;
  font-weight: 700;
  line-height: 1.15;
  color: var(--text-primary);
}

.kpi-val.accent {
  color: var(--accent-primary);
}

.kpi-val small {
  font-size: 0.86rem;
  color: var(--text-muted);
}

.kpi-sub {
  font-size: 0.74rem;
  color: var(--text-muted);
}

/* Recap Cards */
.recap-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 330px), 1fr));
  gap: var(--space-4);
}

.recap-card {
  padding: var(--space-5);
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  border-left: 3px solid var(--card-accent, var(--accent-primary));
  min-width: 0;
}

.recap-card-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
}

.tracker-id {
  display: flex;
  align-items: center;
  gap: 10px;
}

.icon-badge {
  width: 34px;
  height: 34px;
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--card-accent, var(--accent-primary)) 14%, var(--surface-raised));
  color: var(--card-accent, var(--accent-primary));
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.tracker-id h3 {
  font-size: 0.98rem;
  line-height: 1.2;
}

.rate-pill {
  font-size: 0.84rem;
  font-weight: 700;
  padding: 3px 8px;
  border-radius: var(--radius-xs);
  background: var(--surface-raised);
  border: 1px solid var(--border-color);
  color: var(--card-accent, var(--accent-primary));
}

.metric-block {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: 8px;
  flex-wrap: wrap;
}

.primary-metric {
  display: flex;
  align-items: baseline;
  gap: 5px;
}

.metric-accent {
  font-size: 1.4rem;
  font-weight: 700;
  color: var(--text-primary);
}

.metric-denom {
  font-size: 0.82rem;
  color: var(--text-secondary);
}

.delta-chip {
  font-size: 0.72rem;
  font-weight: 700;
  padding: 2px 7px;
  border-radius: var(--radius-xs);
  background: var(--surface-raised);
  color: var(--text-secondary);
}

.delta-chip.positive {
  color: var(--accent-primary);
  background: rgba(22, 199, 132, 0.12);
}

.delta-chip.negative {
  color: var(--accent-warning);
  background: rgba(245, 158, 11, 0.12);
}

.mini-week-strip {
  display: grid;
  grid-template-columns: repeat(7, 1fr);
  gap: 6px;
  padding: 10px;
  border-radius: var(--radius-sm);
  background: var(--surface-raised);
  border: 1px solid var(--border-color);
}

.mini-day {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 5px;
}

.mini-square {
  width: 100%;
  height: 16px;
  border-radius: 3px;
  background: var(--heatmap-empty);
}

.cell-win { background: var(--card-accent, var(--accent-primary)); }
.cell-over { background: var(--accent-warning); }
.cell-partial { background: color-mix(in srgb, var(--card-accent, var(--accent-primary)) 45%, var(--heatmap-empty)); }
.cell-skipped { background: rgba(239, 68, 68, 0.55); }
.cell-unlogged { background: rgba(245, 158, 11, 0.35); }
.cell-off { background: rgba(142, 149, 162, 0.3); }

.mini-lbl {
  font-size: 0.66rem;
  color: var(--text-muted);
}

.highlights-row {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.highlight-chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 0.74rem;
  font-weight: 600;
  padding: 3px 8px;
  border-radius: var(--radius-xs);
  background: var(--surface-raised);
  border: 1px solid var(--border-color);
  color: var(--text-secondary);
}

.hl-win {
  color: var(--accent-primary);
  border-color: color-mix(in srgb, var(--accent-primary) 35%, var(--border-color));
}

.hl-progress {
  color: var(--accent-secondary);
  border-color: color-mix(in srgb, var(--accent-secondary) 35%, var(--border-color));
}

.notes-block {
  display: flex;
  flex-direction: column;
  gap: 5px;
  padding-top: 8px;
  border-top: 1px solid var(--border-color);
}

.note-item {
  display: flex;
  align-items: baseline;
  gap: 6px;
  font-size: 0.78rem;
  color: var(--text-secondary);
}

.note-ico {
  color: var(--text-muted);
  flex-shrink: 0;
}

.note-day {
  font-size: 0.7rem;
  font-weight: 700;
  color: var(--text-muted);
  text-transform: uppercase;
}

.note-text {
  color: var(--text-primary);
}

/* Reflection Card */
.reflection-card {
  padding: var(--space-5);
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}

.reflection-head {
  display: flex;
  justify-content: space-between;
  align-items: flex-end;
}

.reflection-head h2 {
  font-size: 1.15rem;
  margin-top: 2px;
}

.char-count {
  font-size: 0.74rem;
  color: var(--text-muted);
}

.reflection-card textarea {
  width: 100%;
  background: var(--surface-input);
  border: 1px solid var(--border-color);
  border-radius: var(--radius-sm);
  padding: 10px 12px;
  color: var(--text-primary);
  font-family: inherit;
  font-size: 0.9rem;
  resize: vertical;
}

.reflection-card textarea:focus {
  outline: none;
  border-color: var(--accent-primary);
}

.reflection-footer {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

/* Step 2: Plan Next Week */
.plan-toolbar {
  padding: var(--space-5);
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: var(--space-4);
  flex-wrap: wrap;
}

.plan-toolbar h2 {
  font-size: 1.25rem;
  margin-top: 2px;
}

.plan-sub {
  font-size: 0.84rem;
  color: var(--text-secondary);
  margin-top: 2px;
}

.bulk-actions {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}

.plan-trackers-list {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}

.plan-tracker-card {
  padding: var(--space-4) var(--space-5);
  border-left: 3px solid var(--card-accent, var(--accent-primary));
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}

.plan-card-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: var(--space-3);
  flex-wrap: wrap;
}

.draft-summary {
  font-size: 0.78rem;
  color: var(--text-secondary);
  margin-top: 2px;
}

.draft-summary strong {
  color: var(--card-accent, var(--accent-primary));
}

.plan-row-actions {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.plan-chip-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 30px;
  padding: 0 10px;
  border-radius: var(--radius-xs);
  background: var(--surface-raised);
  border: 1px solid var(--border-color);
  color: var(--text-secondary);
  font-size: 0.76rem;
  font-weight: 600;
}

.plan-chip-btn:hover {
  color: var(--text-primary);
  border-color: var(--border-strong);
}

.plan-chip-btn.accent {
  color: var(--card-accent, var(--accent-primary));
  border-color: color-mix(in srgb, var(--card-accent, var(--accent-primary)) 50%, var(--border-color));
}

.helper-note {
  font-size: 0.78rem;
  color: var(--accent-primary);
  font-weight: 600;
}

.compact-days-preview {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  gap: 6px;
}

.preview-slot {
  padding: 7px 6px;
  border-radius: var(--radius-xs);
  background: var(--surface-raised);
  border: 1px solid var(--border-color);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 3px;
  cursor: pointer;
}

.preview-slot:hover {
  border-color: var(--border-strong);
}

.preview-slot.off {
  opacity: 0.5;
}

.slot-val {
  font-size: 0.76rem;
  font-weight: 700;
  color: var(--text-primary);
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.inline-days-editor {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding-top: 8px;
  border-top: 1px solid var(--border-color);
}

.editor-row {
  display: grid;
  grid-template-columns: 110px 1fr auto;
  align-items: center;
  gap: 10px;
  padding: 8px 12px;
  border-radius: var(--radius-xs);
  background: var(--surface-raised);
  border: 1px solid var(--border-color);
}

.editor-row.off {
  opacity: 0.5;
}

.editor-day {
  display: flex;
  flex-direction: column;
}

.editor-day strong { font-size: 0.86rem; }
.editor-day span { font-size: 0.72rem; color: var(--text-muted); }

.mini-stepper {
  display: flex;
  align-items: center;
  gap: 6px;
}

.s-btn {
  width: 28px;
  height: 28px;
  border-radius: var(--radius-xs);
  background: var(--surface-card);
  border: 1px solid var(--border-color);
  color: var(--text-primary);
  display: flex;
  align-items: center;
  justify-content: center;
}

.num-input {
  width: 64px;
  text-align: center;
  padding: 5px;
  background: var(--surface-input);
  border: 1px solid var(--border-color);
  border-radius: var(--radius-xs);
  color: var(--text-primary);
  font-weight: 700;
}

.unit-lbl {
  font-size: 0.78rem;
  color: var(--text-secondary);
}

.text-input {
  width: 100%;
  padding: 6px 10px;
  background: var(--surface-input);
  border: 1px solid var(--border-color);
  border-radius: var(--radius-xs);
  color: var(--text-primary);
  font-family: inherit;
  font-size: 0.88rem;
}

.binary-lbl {
  font-size: 0.82rem;
  color: var(--text-secondary);
}

.row-off {
  display: flex;
  align-items: center;
  gap: 5px;
  font-size: 0.78rem;
  color: var(--text-secondary);
  cursor: pointer;
}

.ritual-footer {
  padding: var(--space-4) var(--space-5);
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
}

/* States */
.state-panel {
  padding: 44px 24px;
  text-align: center;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
}

.muted-icon { color: var(--text-muted); }
.err-icon { color: var(--accent-danger); }
.link-btn { text-decoration: none; }

.loading-stack {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}

.skel-strip {
  height: 98px;
  background: var(--surface-raised);
}

.skel-card {
  height: 210px;
  background: var(--surface-raised);
}

@media (max-width: 760px) {
  .kpi-strip {
    grid-template-columns: 1fr 1fr;
  }

  .kpi-cell {
    padding: var(--space-4);
    border-bottom: 1px solid var(--border-color);
    min-width: 0;
  }

  .kpi-val {
    font-size: 1.5rem;
  }

  .compact-days-preview {
    grid-template-columns: repeat(4, minmax(0, 1fr));
  }

  .editor-row {
    grid-template-columns: 1fr auto;
  }

  .editor-input {
    grid-column: 1 / -1;
  }
}

@media (max-width: 540px) {
  .review-header,
  .recap-card,
  .reflection-card,
  .plan-toolbar,
  .plan-tracker-card,
  .ritual-footer {
    padding: var(--space-4);
  }

  .header-actions {
    width: 100%;
  }

  .recap-grid {
    grid-template-columns: 1fr;
  }

  .ritual-footer {
    flex-direction: column;
    align-items: stretch;
  }
}
</style>
