<script setup>
import { ref, computed, onMounted, watch } from 'vue';
import { useRouter } from 'vue-router';
import {
    AlertCircle,
    ArrowRight,
    Check,
    ChevronDown,
    ChevronUp,
    ClipboardCheck,
    Clock,
    FileText,
    Minus,
    Moon,
    Pencil,
    Plus,
    X
} from 'lucide-vue-next';
import { apiFetch } from '../utils/api';
import {
    getLocalTodayId,
    formatDisplayDate,
    shiftDateId,
    formatShortRelativeDate,
    formatWeekRangeLabel
} from '../utils/dateHelpers';
import { TRACKER_TEMPLATES, formatUnit, getModeLabel } from '../utils/trackerTemplates';
import { getLogBlip } from '../utils/motivationEngine';
import { invalidateMonthCache } from '../utils/statsCache';
import { useTrackers } from '../composables/useTrackers';
import { useToast } from '../composables/useToast';
import TrackerFormModal from './TrackerFormModal.vue';
import EditDayModal from './EditDayModal.vue';
import TrackerIcon from './TrackerIcon.vue';

const props = defineProps({
    user: { type: Object, required: true }
});

const router = useRouter();
const { createTracker, loadTrackers } = useTrackers();
const { showBlip } = useToast();

const todayId = ref(getLocalTodayId());
const selectedDateId = ref(todayId.value);
const overviewItems = ref([]);
const pendingWeeklyReview = ref(null);
const isLoading = ref(true);
const error = ref(null);

const isModalOpen = ref(false);
const selectedTemplate = ref(null);

const isEditDayOpen = ref(false);
const editingDay = ref(null);
const editingTracker = ref(null);

const isCatchUpDismissed = ref(false);
const isCatchUpCollapsed = ref(false);
const showAllCatchUp = ref(false);

const yesterdayId = computed(() => shiftDateId(todayId.value, -1));
const isViewingYesterday = computed(() => selectedDateId.value === yesterdayId.value);

const greeting = computed(() => {
    if (isViewingYesterday.value) {
        return 'Reviewing Yesterday';
    }
    const hr = new Date().getHours();
    const firstName = props.user?.name ? props.user.name.split(' ')[0] : '';
    const suffix = firstName ? `, ${firstName}` : '';
    if (hr < 12) return `Good morning${suffix}`;
    if (hr < 18) return `Good afternoon${suffix}`;
    return `Good evening${suffix}`;
});

const displayDate = computed(() => {
    const formatted = formatDisplayDate(selectedDateId.value).toUpperCase();
    return isViewingYesterday.value ? `YESTERDAY · ${formatted}` : formatted;
});

const checkedInCount = computed(() => {
    return overviewItems.value.filter(({ today }) => {
        if (!today) return false;
        return today.isOffDay || today.logged || today.status === 'completed' || today.status === 'on_target';
    }).length;
});

const dailyPercent = computed(() => {
    if (!overviewItems.value.length) return 0;
    return Math.round((checkedInCount.value / overviewItems.value.length) * 100);
});

const yesterdayUnloggedCount = computed(() => {
    return overviewItems.value.reduce((count, item) => {
        const hasYesterday = (item.unloggedRecent || []).some(d => d.id === yesterdayId.value);
        return count + (hasYesterday ? 1 : 0);
    }, 0);
});

// Flatten unlogged recent days across trackers, excluding whichever day is currently shown in the main grid
const catchUpQueue = computed(() => {
    const entries = [];
    overviewItems.value.forEach((item, trackerIndex) => {
        (item.unloggedRecent || []).forEach(day => {
            if (day.id === selectedDateId.value) return;
            entries.push({
                key: `${item.tracker.id}_${day.id}`,
                tracker: item.tracker,
                trackerIndex,
                day
            });
        });
    });

    // Most recent dates first (yesterday -> older), then tracker order
    return entries.sort((a, b) => {
        if (a.day.id !== b.day.id) return b.day.id.localeCompare(a.day.id);
        return a.trackerIndex - b.trackerIndex;
    });
});

const visibleCatchUpQueue = computed(() => {
    if (showAllCatchUp.value || catchUpQueue.value.length <= 4) {
        return catchUpQueue.value;
    }
    return catchUpQueue.value.slice(0, 3);
});

const catchUpSummaryText = computed(() => {
    const total = catchUpQueue.value.length;
    const fromYesterday = catchUpQueue.value.filter(e => e.day.id === yesterdayId.value).length;
    const earlier = total - fromYesterday;
    if (fromYesterday > 0 && earlier > 0) {
        return `${fromYesterday} from yesterday · ${earlier} earlier`;
    }
    if (fromYesterday > 0) {
        return `${fromYesterday} from yesterday`;
    }
    return `From the past 3 days`;
});

const fetchToday = async ({ silent = false } = {}) => {
    if (!props.user) return;
    if (!silent) {
        isLoading.value = true;
    }
    error.value = null;

    const prevToday = todayId.value;
    const latestToday = getLocalTodayId();
    const wasToday = selectedDateId.value === prevToday;
    const wasYesterday = selectedDateId.value === shiftDateId(prevToday, -1);
    todayId.value = latestToday;
    if (wasToday) {
        selectedDateId.value = latestToday;
    } else if (wasYesterday) {
        selectedDateId.value = shiftDateId(latestToday, -1);
    } else if (selectedDateId.value > latestToday) {
        selectedDateId.value = latestToday;
    }

    try {
        const res = await apiFetch(
            `/api/today?today=${todayId.value}&date=${selectedDateId.value}`
        );
        if (res.ok) {
            const data = await res.json();
            overviewItems.value = data.items || [];
            pendingWeeklyReview.value = data.pendingWeeklyReview || null;
        } else if (!silent) {
            error.value = 'Could not load your daily check-in. Please try again.';
        }
    } catch (e) {
        console.error('Failed to load today overview:', e);
        if (!silent) {
            error.value = 'Unable to connect to the server.';
        }
    } finally {
        if (!silent) {
            isLoading.value = false;
        }
    }
};

const selectViewDate = (targetId) => {
    if (selectedDateId.value === targetId) return;
    selectedDateId.value = targetId;
    fetchToday();
};

onMounted(() => {
    fetchToday();
    loadTrackers({ includeArchived: true });
});

watch(() => props.user?.id, () => {
    isCatchUpDismissed.value = false;
    selectedDateId.value = getLocalTodayId();
    fetchToday();
});

const openNewTracker = (tpl = null) => {
    selectedTemplate.value = tpl;
    isModalOpen.value = true;
};

const handleCreateTracker = async (payload) => {
    try {
        const created = await createTracker(payload);
        isModalOpen.value = false;
        selectedTemplate.value = null;
        showBlip(
            {
                icon: created.icon,
                title: `${created.name} created`,
                message: 'Your weekly plan is ready. Check in today or adjust targets.',
                tone: 'win'
            },
            { color: created.color }
        );
        await fetchToday();
    } catch (e) {
        console.error('Failed to create tracker:', e);
    }
};

const openEditDay = (tracker, day) => {
    editingTracker.value = tracker;
    editingDay.value = day;
    isEditDayOpen.value = true;
};

const removeFromUnloggedRecent = (trackerId, dayId) => {
    const item = overviewItems.value.find(i => i.tracker.id === trackerId);
    if (!item || !Array.isArray(item.unloggedRecent)) return;
    item.unloggedRecent = item.unloggedRecent.filter(d => d.id !== dayId);
};

const persistTodayUpdate = async (item, body) => {
    const tracker = item.tracker;
    const prevToday = { ...item.today };
    const prevSummary = { ...item.weekSummary };
    const prevUnlogged = [...(item.unloggedRecent || [])];
    const targetDayId = item.today?.id || selectedDateId.value;

    try {
        const res = await apiFetch(`/api/trackers/${tracker.id}/day/${targetDayId}`, {
            method: 'POST',
            body: JSON.stringify({ ...body, today: todayId.value })
        });
        if (!res.ok) throw new Error('Update failed');

        const updatedDay = await res.json();
        invalidateMonthCache(props.user.id, tracker.id, updatedDay.id);

        item.today = updatedDay;

        if (tracker.mode === 'count') {
            const oldVal = prevToday.logged && prevToday.actualValue !== null ? Number(prevToday.actualValue) : 0;
            const newVal = updatedDay.logged && updatedDay.actualValue !== null ? Number(updatedDay.actualValue) : 0;
            item.weekSummary.actualTotal = Math.max(0, Math.round((prevSummary.actualTotal - oldVal + newVal) * 100) / 100);
            const wasZero = prevToday.logged && prevToday.actualValue === 0 ? 1 : 0;
            const isZero = updatedDay.logged && updatedDay.actualValue === 0 ? 1 : 0;
            item.weekSummary.zeroDays = Math.max(0, (prevSummary.zeroDays || 0) - wasZero + isZero);
        } else {
            const wasDone = prevToday.status === 'completed' ? 1 : 0;
            const isDone = updatedDay.status === 'completed' ? 1 : 0;
            item.weekSummary.winDays = Math.max(0, prevSummary.winDays - wasDone + isDone);
        }

        if (updatedDay.logged || updatedDay.isOffDay) {
            removeFromUnloggedRecent(tracker.id, updatedDay.id);
        }

        const blip = getLogBlip(tracker, updatedDay, [updatedDay]);
        if (blip) {
            showBlip(blip, { color: tracker.color });
        }
    } catch (e) {
        console.error('Failed to update day entry:', e);
        item.today = prevToday;
        item.weekSummary = prevSummary;
        item.unloggedRecent = prevUnlogged;
    }
};

const persistCatchUpUpdate = async (entry, body) => {
    const { tracker, day } = entry;
    const hadMoreThanOne = catchUpQueue.value.length > 1;
    const item = overviewItems.value.find(i => i.tracker.id === tracker.id);
    const prevUnlogged = item ? [...(item.unloggedRecent || [])] : [];

    // Optimistically remove from catch-up queue
    removeFromUnloggedRecent(tracker.id, day.id);

    try {
        const res = await apiFetch(`/api/trackers/${tracker.id}/day/${day.id}`, {
            method: 'POST',
            body: JSON.stringify({ ...body, today: todayId.value })
        });
        if (!res.ok) throw new Error('Catch-up update failed');

        const updatedDay = await res.json();
        invalidateMonthCache(props.user.id, tracker.id, updatedDay.id);

        if (!hadMoreThanOne && catchUpQueue.value.length === 0) {
            showBlip(
                {
                    icon: 'award',
                    title: 'All Caught Up',
                    message: 'Your recent check-ins are up to date.',
                    tone: 'win'
                },
                { color: tracker.color }
            );
        } else {
            const blip = getLogBlip(tracker, updatedDay, [updatedDay]);
            if (blip) {
                showBlip(blip, { color: tracker.color });
            } else if (updatedDay.isOffDay) {
                showBlip(
                    {
                        icon: 'moon',
                        title: tracker.mode === 'activity' ? 'Rest Day Logged' : 'Off Day Logged',
                        message: `${tracker.name} · ${formatShortRelativeDate(day.id, todayId.value)}`,
                        tone: 'neutral'
                    },
                    { color: tracker.color }
                );
            }
        }

        // Refresh weekly totals silently in case the backfilled day falls in the active week
        fetchToday({ silent: true });
    } catch (e) {
        console.error('Failed to backfill catch-up day:', e);
        if (item) {
            item.unloggedRecent = prevUnlogged;
        }
    }
};

const handleSaveEditedDay = async (payload) => {
    const tracker = editingTracker.value;
    if (!tracker) return;

    try {
        const res = await apiFetch(`/api/trackers/${tracker.id}/day/${payload.id}`, {
            method: 'POST',
            body: JSON.stringify({ ...payload, today: todayId.value })
        });
        if (!res.ok) throw new Error('Update failed');

        const updatedDay = await res.json();
        invalidateMonthCache(props.user.id, tracker.id, updatedDay.id);

        const item = overviewItems.value.find(i => i.tracker.id === tracker.id);
        if (item) {
            if (item.today && item.today.id === updatedDay.id) {
                item.today = updatedDay;
            }
            if (updatedDay.logged || updatedDay.isOffDay) {
                removeFromUnloggedRecent(tracker.id, updatedDay.id);
            }
        }

        if (tracker.mode === 'activity' && payload.plannedActivity && !(tracker.suggestions || []).includes(payload.plannedActivity)) {
            loadTrackers({ includeArchived: true, force: true });
        }

        showBlip(
            {
                icon: 'check-circle',
                title: 'Day Updated',
                message: `${tracker.name} · ${formatShortRelativeDate(updatedDay.id, todayId.value)}`,
                tone: 'win'
            },
            { color: tracker.color }
        );

        await fetchToday({ silent: true });
    } catch (e) {
        console.error('Failed to save edited day:', e);
    }
};

const handleLogZero = (item) => {
    persistTodayUpdate(item, { actualValue: 0, logged: true });
};

const handleIncrement = (item, delta) => {
    const step = Number(item.tracker.step || 1);
    const current = item.today.logged && item.today.actualValue !== null
        ? Number(item.today.actualValue)
        : 0;
    const next = Math.max(0, Math.round((current + delta * step) * 100) / 100);
    persistTodayUpdate(item, { actualValue: next, logged: true });
};

const handleToggleComplete = (item) => {
    if (item.today.isOffDay) return;
    const nextStatus = item.today.status === 'completed' ? 'pending' : 'completed';
    persistTodayUpdate(item, { status: nextStatus });
};

const handleCatchUpZero = (entry) => {
    persistCatchUpUpdate(entry, { actualValue: 0, logged: true });
};

const handleCatchUpStep = (entry) => {
    const step = Number(entry.tracker.step || 1);
    persistCatchUpUpdate(entry, { actualValue: step, logged: true });
};

const handleCatchUpTarget = (entry) => {
    const target = Number(entry.day.plannedTarget || entry.tracker.step || 1);
    persistCatchUpUpdate(entry, { actualValue: target, logged: true });
};

const handleCatchUpComplete = (entry) => {
    persistCatchUpUpdate(entry, { status: 'completed' });
};

const handleCatchUpOff = (entry) => {
    persistCatchUpUpdate(entry, { isOffDay: true });
};

const openTrackerWeek = (trackerId) => {
    router.push(`/tracker/${trackerId}`);
};

const openWeeklyReview = () => {
    if (pendingWeeklyReview.value?.weekStart) {
        router.push({ path: '/review', query: { date: pendingWeeklyReview.value.weekStart } });
    } else {
        router.push('/review');
    }
};

const dismissWeeklyReviewPrompt = async () => {
    const pending = pendingWeeklyReview.value;
    pendingWeeklyReview.value = null;
    if (!pending?.weekStart) return;
    try {
        await apiFetch('/api/review/week/complete', {
            method: 'POST',
            body: JSON.stringify({
                weekStart: pending.weekStart,
                dismissed: true,
                today: todayId.value
            })
        });
    } catch (e) {
        console.error('Failed to dismiss weekly review prompt:', e);
    }
};

const getCountProgressPct = (tracker, day) => {
    const target = Number(day.plannedTarget || 0);
    const actual = Number(day.actualValue || 0);
    if (!day.logged) return 0;
    if (target === 0) return 100;
    return Math.min(100, Math.round((actual / target) * 100));
};
</script>

<template>
  <div class="today-view">
    <!-- Top Summary Strip -->
    <section class="today-header flat-card" :class="{ 'viewing-past': isViewingYesterday }">
      <div class="header-left">
        <span class="micro-label mono" :class="{ 'past-label': isViewingYesterday }">{{ displayDate }}</span>
        <h1>{{ greeting }}</h1>
      </div>

      <div class="header-right">
        <div v-if="overviewItems.length" class="date-switcher" role="group" aria-label="Check-in day">
          <button
            class="date-tab"
            :class="{ active: isViewingYesterday }"
            @click="selectViewDate(yesterdayId)"
          >
            <span>Yesterday</span>
            <span
              v-if="yesterdayUnloggedCount > 0 && !isViewingYesterday"
              class="pending-badge mono"
              :title="`${yesterdayUnloggedCount} unlogged yesterday`"
            >
              {{ yesterdayUnloggedCount }}
            </span>
          </button>
          <button
            class="date-tab"
            :class="{ active: !isViewingYesterday }"
            @click="selectViewDate(todayId)"
          >
            <span>Today</span>
          </button>
        </div>

        <div v-if="overviewItems.length" class="daily-progress">
          <div class="progress-meta">
            <span class="micro-label">{{ isViewingYesterday ? 'YESTERDAY' : 'DAILY CHECK-IN' }}</span>
            <span class="mono progress-val">{{ checkedInCount }}/{{ overviewItems.length }} · {{ dailyPercent }}%</span>
          </div>
          <div class="flat-bar">
            <div class="flat-bar-fill" :style="{ width: dailyPercent + '%' }"></div>
          </div>
        </div>

        <button class="btn-primary" @click="openNewTracker(null)">
          <Plus :size="15" />
          <span>New Tracker</span>
        </button>
      </div>
    </section>

    <!-- Weekly Review Prompt Banner -->
    <section
      v-if="!isLoading && !error && pendingWeeklyReview && overviewItems.length > 0"
      class="review-banner flat-card"
    >
      <div class="review-banner-copy">
        <span class="review-banner-icon">
          <ClipboardCheck :size="16" />
        </span>
        <div>
          <div class="review-banner-title">
            <strong>Last week is ready for review</strong>
            <span class="review-banner-range mono">
              {{ formatWeekRangeLabel(pendingWeeklyReview.weekStart, pendingWeeklyReview.weekEnd) }}
            </span>
          </div>
          <p class="review-banner-sub">
            Recap wins across all trackers, jot a quick note, and set up this week’s plan in one pass.
          </p>
        </div>
      </div>

      <div class="review-banner-actions">
        <button class="btn-primary compact-cta" @click="openWeeklyReview">
          <span>Start Review</span>
          <ArrowRight :size="14" />
        </button>
        <button
          class="icon-action-btn"
          @click="dismissWeeklyReviewPrompt"
          title="Dismiss weekly review prompt"
          aria-label="Dismiss weekly review prompt"
        >
          <X :size="14" />
        </button>
      </div>
    </section>

    <!-- Catch-Up Queue Strip -->
    <section
      v-if="!isLoading && !error && !isCatchUpDismissed && catchUpQueue.length > 0"
      class="catchup-panel flat-card"
    >
      <div class="catchup-header">
        <div class="catchup-title-group">
          <span class="catchup-icon">
            <Clock :size="15" />
          </span>
          <div>
            <div class="catchup-headline">
              <strong>{{ catchUpQueue.length }} recent {{ catchUpQueue.length === 1 ? 'check-in needs' : 'check-ins need' }} catch-up</strong>
              <span class="catchup-sub">{{ catchUpSummaryText }}</span>
            </div>
          </div>
        </div>

        <div class="catchup-controls">
          <button
            class="btn-ghost compact-btn"
            @click="isCatchUpCollapsed = !isCatchUpCollapsed"
            :aria-expanded="!isCatchUpCollapsed"
          >
            <span>{{ isCatchUpCollapsed ? 'Quick Log' : 'Hide' }}</span>
            <ChevronDown v-if="isCatchUpCollapsed" :size="14" />
            <ChevronUp v-else :size="14" />
          </button>
          <button
            class="icon-action-btn"
            @click="isCatchUpDismissed = true"
            title="Dismiss catch-up"
            aria-label="Dismiss catch-up"
          >
            <X :size="14" />
          </button>
        </div>
      </div>

      <div v-if="!isCatchUpCollapsed" class="catchup-list">
        <div
          v-for="entry in visibleCatchUpQueue"
          :key="entry.key"
          class="catchup-row"
          :style="{ '--row-accent': entry.tracker.color }"
        >
          <div class="catchup-info">
            <span class="catchup-badge">
              <TrackerIcon :name="entry.tracker.icon" :size="14" />
            </span>
            <span class="catchup-name">{{ entry.tracker.name }}</span>
            <span class="catchup-date mono">{{ formatShortRelativeDate(entry.day.id, todayId) }}</span>
            <span v-if="entry.tracker.mode === 'activity' && entry.day.plannedActivity" class="catchup-context">
              {{ entry.day.plannedActivity }}
            </span>
            <span v-else-if="entry.tracker.mode === 'count'" class="catchup-context mono">
              {{ entry.tracker.direction === 'at_most' ? 'Cap' : 'Goal' }} {{ entry.day.plannedTarget ?? 0 }} {{ formatUnit(entry.day.plannedTarget ?? 0, entry.tracker) }}
            </span>
          </div>

          <div class="catchup-actions">
            <template v-if="entry.tracker.mode === 'count' && entry.tracker.direction === 'at_most'">
              <button class="cu-btn primary" @click="handleCatchUpZero(entry)">
                <Check :size="13" />
                <span>Log 0</span>
              </button>
              <button class="cu-btn" @click="handleCatchUpStep(entry)">
                +{{ entry.tracker.step || 1 }}
              </button>
            </template>

            <template v-else-if="entry.tracker.mode === 'count'">
              <button class="cu-btn primary" @click="handleCatchUpTarget(entry)">
                <Check :size="13" />
                <span>Log {{ entry.day.plannedTarget || entry.tracker.step || 1 }}</span>
              </button>
            </template>

            <template v-else>
              <button class="cu-btn primary" @click="handleCatchUpComplete(entry)">
                <Check :size="13" />
                <span>Done</span>
              </button>
              <button class="cu-btn" @click="handleCatchUpOff(entry)">
                <Moon :size="12" />
                <span>{{ entry.tracker.mode === 'activity' ? 'Rest' : 'Off' }}</span>
              </button>
            </template>

            <button
              class="icon-action-btn"
              @click="openEditDay(entry.tracker, entry.day)"
              title="Edit details or add note"
              aria-label="Edit catch-up day"
            >
              <Pencil :size="13" />
            </button>
          </div>
        </div>

        <button
          v-if="catchUpQueue.length > 4 && !showAllCatchUp"
          class="show-more-btn"
          @click="showAllCatchUp = true"
        >
          Show all {{ catchUpQueue.length }} unlogged days
        </button>
      </div>
    </section>

    <!-- Error State -->
    <div v-if="error" class="state-panel flat-card">
      <AlertCircle :size="24" class="err-icon" />
      <h3>Couldn't load today's check-in</h3>
      <p>{{ error }}</p>
      <button class="btn-primary" @click="fetchToday()">Retry</button>
    </div>

    <!-- Loading Skeletons -->
    <div v-else-if="isLoading" class="cards-grid">
      <div v-for="n in 3" :key="n" class="today-card flat-card skeleton-card">
        <div class="skel-line short"></div>
        <div class="skel-line tall"></div>
        <div class="skel-line"></div>
      </div>
    </div>

    <!-- Empty Onboarding State -->
    <section v-else-if="overviewItems.length === 0" class="onboarding-section">
      <div class="onboarding-head">
        <span class="micro-label">GET STARTED</span>
        <h2>Choose a tracker template</h2>
        <p>Every target, unit, and weekday schedule can be customized.</p>
      </div>

      <div class="templates-grid">
        <button
          v-for="tpl in TRACKER_TEMPLATES"
          :key="tpl.id"
          class="template-card flat-card"
          :style="{ '--tpl-accent': tpl.color }"
          @click="openNewTracker(tpl)"
        >
          <div class="tpl-top">
            <span class="icon-badge">
              <TrackerIcon :name="tpl.icon" :size="18" />
            </span>
            <span class="micro-label">{{ getModeLabel(tpl) }}</span>
          </div>
          <h3>{{ tpl.name }}</h3>
          <p>{{ tpl.tagline }}</p>
          <span class="tpl-link">
            Configure <ArrowRight :size="14" />
          </span>
        </button>
      </div>
    </section>

    <!-- Active Trackers Today Grid -->
    <section v-else class="cards-grid">
      <article
        v-for="item in overviewItems"
        :key="item.tracker.id"
        class="today-card flat-card"
        :style="{ '--tracker-accent': item.tracker.color }"
      >
        <div class="card-top">
          <button class="tracker-identity" @click="openTrackerWeek(item.tracker.id)">
            <span class="icon-badge">
              <TrackerIcon :name="item.tracker.icon" :size="18" />
            </span>
            <div class="identity-text">
              <h3>{{ item.tracker.name }}</h3>
              <span class="micro-label">{{ getModeLabel(item.tracker) }}</span>
            </div>
          </button>

          <div class="card-top-actions">
            <button
              class="icon-action-btn"
              @click="openEditDay(item.tracker, item.today)"
              title="Edit day, note, or off-day"
              aria-label="Edit day"
            >
              <Pencil :size="13" />
            </button>
            <button class="week-btn" @click="openTrackerWeek(item.tracker.id)">
              <span>Week</span>
              <ArrowRight :size="13" />
            </button>
          </div>
        </div>

        <!-- COUNT MODE -->
        <div v-if="item.tracker.mode === 'count'" class="card-body">
          <div v-if="item.today.isOffDay" class="off-row">
            <Moon :size="15" />
            <span>Scheduled Off Day</span>
          </div>
          <template v-else>
            <div class="metric-row">
              <div>
                <span class="micro-label">
                  {{ item.tracker.direction === 'at_most' ? 'DAILY CAP' : 'DAILY TARGET' }}
                </span>
                <div class="metric-plan mono">
                  {{ item.today.plannedTarget }} {{ formatUnit(item.today.plannedTarget, item.tracker) }}
                  <span v-if="item.tracker.direction === 'at_most' && item.today.plannedTarget === 0" class="dry-tag">
                    DRY DAY
                  </span>
                </div>
              </div>

              <span class="status-tag" :class="`tag-${item.today.status}`">
                <template v-if="item.today.status === 'on_target' && item.tracker.direction === 'at_most' && item.today.actualValue === 0">
                  ZERO DAY
                </template>
                <template v-else-if="item.today.status === 'on_target'">ON TARGET</template>
                <template v-else-if="item.today.status === 'over_target'">
                  +{{ Math.round((item.today.actualValue - item.today.plannedTarget) * 100) / 100 }} OVER
                </template>
                <template v-else-if="item.today.status === 'partial'">IN PROGRESS</template>
                <template v-else-if="item.today.status === 'skipped'">MISSED</template>
                <template v-else>UNLOGGED</template>
              </span>
            </div>

            <div class="control-row">
              <button
                v-if="item.tracker.direction === 'at_most' && !item.today.logged"
                class="zero-btn"
                @click="handleLogZero(item)"
              >
                <Check :size="15" />
                <span>Log 0 {{ item.tracker.unit }}</span>
              </button>

              <div v-else class="stepper">
                <button
                  class="step-btn"
                  :disabled="!item.today.logged || item.today.actualValue <= 0"
                  @click="handleIncrement(item, -1)"
                  aria-label="Decrease"
                >
                  <Minus :size="16" />
                </button>
                <div class="step-readout">
                  <span class="mono step-num">{{ item.today.actualValue ?? 0 }}</span>
                  <span class="step-unit">{{ formatUnit(item.today.actualValue ?? 0, item.tracker) }}</span>
                </div>
                <button
                  class="step-btn accent"
                  @click="handleIncrement(item, 1)"
                  aria-label="Increase"
                >
                  <Plus :size="16" />
                </button>
              </div>

              <button
                v-if="item.tracker.direction === 'at_most' && !item.today.logged"
                class="step-btn compact"
                @click="handleIncrement(item, 1)"
                :title="`Log +${item.tracker.step || 1}`"
              >
                +{{ item.tracker.step || 1 }}
              </button>
            </div>

            <div class="flat-bar thin">
              <div
                class="flat-bar-fill"
                :class="{ over: item.today.status === 'over_target' }"
                :style="{ width: getCountProgressPct(item.tracker, item.today) + '%', backgroundColor: item.today.status === 'over_target' ? undefined : item.tracker.color }"
              ></div>
            </div>
          </template>
        </div>

        <!-- ACTIVITY OR BINARY MODE -->
        <div v-else class="card-body">
          <div v-if="item.today.isOffDay" class="off-row">
            <Moon :size="15" />
            <span>{{ item.tracker.mode === 'activity' ? 'Rest Day' : 'Off Day' }}</span>
          </div>
          <template v-else>
            <div v-if="item.tracker.mode === 'activity'" class="activity-row">
              <span class="micro-label">PLANNED SESSION</span>
              <div class="activity-name">{{ item.today.plannedActivity || 'No session planned' }}</div>
            </div>

            <button
              class="toggle-btn"
              :class="{ done: item.today.status === 'completed' }"
              @click="handleToggleComplete(item)"
            >
              <span class="check-box">
                <Check v-if="item.today.status === 'completed'" :size="14" :stroke-width="2.8" />
              </span>
              <span>{{ item.today.status === 'completed' ? 'Completed' : 'Mark Complete' }}</span>
            </button>
          </template>
        </div>

        <!-- Extras & Note Preview -->
        <div v-if="(item.today.extras && item.today.extras.length > 0) || item.today.note" class="card-meta">
          <div v-if="item.today.extras && item.today.extras.length > 0" class="extras-row">
            <span v-for="(extra, idx) in item.today.extras" :key="idx" class="extra-pill">
              +{{ extra }}
            </span>
          </div>
          <button
            v-if="item.today.note"
            class="note-preview"
            @click="openEditDay(item.tracker, item.today)"
            :title="item.today.note"
          >
            <FileText :size="12" class="note-icon" />
            <span>{{ item.today.note }}</span>
          </button>
        </div>

        <!-- Weekly Pace Footer -->
        <div class="card-footer">
          <template v-if="item.tracker.mode === 'count'">
            <span class="pace-text mono">
              WEEK <strong class="ink">{{ item.weekSummary.actualTotal }}</strong> / {{ item.weekSummary.plannedTotal }} {{ item.tracker.unit }}
            </span>
            <span v-if="item.tracker.direction === 'at_most' && item.weekSummary.zeroDays > 0" class="zero-meta mono">
              {{ item.weekSummary.zeroDays }} DRY
            </span>
          </template>
          <template v-else>
            <span class="pace-text mono">
              WEEK <strong class="ink">{{ item.weekSummary.winDays }}</strong> / {{ item.weekSummary.trackableDays }} DONE
            </span>
          </template>
        </div>
      </article>
    </section>

    <TrackerFormModal
      :isOpen="isModalOpen"
      :initialTemplate="selectedTemplate"
      @close="isModalOpen = false"
      @save="handleCreateTracker"
    />

    <EditDayModal
      :isOpen="isEditDayOpen"
      :dayData="editingDay"
      :tracker="editingTracker"
      @close="isEditDayOpen = false"
      @save="handleSaveEditedDay"
    />
  </div>
</template>

<style scoped>
.today-view {
  display: flex;
  flex-direction: column;
  gap: var(--space-5);
}

.today-header {
  padding: var(--space-5) var(--space-6);
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: var(--space-5);
  flex-wrap: wrap;
}

.today-header.viewing-past {
  border-left: 3px solid var(--accent-warning);
}

.past-label {
  color: var(--accent-warning);
}

.today-header h1 {
  font-size: 1.6rem;
  margin-top: 2px;
}

.header-right {
  display: flex;
  align-items: center;
  gap: var(--space-4);
  flex-wrap: wrap;
}

/* Yesterday / Today Segmented Switcher */
.date-switcher {
  display: inline-flex;
  background: var(--surface-raised);
  border: 1px solid var(--border-color);
  border-radius: var(--radius-sm);
  padding: 3px;
  gap: 2px;
}

.date-tab {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 5px 11px;
  border-radius: var(--radius-xs);
  background: transparent;
  color: var(--text-secondary);
  font-size: 0.8rem;
  font-weight: 600;
}

.date-tab:hover {
  color: var(--text-primary);
}

.date-tab.active {
  background: var(--surface-card);
  color: var(--text-primary);
  box-shadow: inset 0 -2px 0 var(--accent-primary);
}

.pending-badge {
  font-size: 0.68rem;
  font-weight: 700;
  line-height: 1;
  padding: 2px 5px;
  border-radius: 999px;
  background: rgba(245, 158, 11, 0.16);
  color: var(--accent-warning);
}

.daily-progress {
  min-width: 185px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.progress-meta {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: 12px;
}

.progress-val {
  font-size: 0.78rem;
  font-weight: 700;
  color: var(--text-primary);
}

.flat-bar {
  width: 100%;
  height: 5px;
  background: var(--surface-hover);
  border-radius: 2px;
  overflow: hidden;
}

.flat-bar.thin {
  height: 4px;
}

.flat-bar-fill {
  height: 100%;
  background: var(--accent-primary);
  transition: width 0.25s ease;
}

.flat-bar-fill.over {
  background: var(--accent-warning);
}

/* Weekly Review Prompt Banner */
.review-banner {
  padding: var(--space-4) var(--space-5);
  border-left: 3px solid var(--accent-primary);
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: var(--space-4);
  flex-wrap: wrap;
}

.review-banner-copy {
  display: flex;
  align-items: flex-start;
  gap: 12px;
}

.review-banner-icon {
  width: 30px;
  height: 30px;
  border-radius: var(--radius-xs);
  background: rgba(22, 199, 132, 0.14);
  color: var(--accent-primary);
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  margin-top: 2px;
}

.review-banner-title {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  font-size: 0.9rem;
}

.review-banner-range {
  font-size: 0.72rem;
  font-weight: 600;
  padding: 2px 6px;
  border-radius: var(--radius-xs);
  background: var(--surface-raised);
  border: 1px solid var(--border-color);
  color: var(--text-secondary);
}

.review-banner-sub {
  font-size: 0.8rem;
  color: var(--text-secondary);
  margin-top: 2px;
}

.review-banner-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}

.compact-cta {
  padding: 7px 12px;
  font-size: 0.82rem;
}

/* Catch-Up Queue */
.catchup-panel {
  padding: var(--space-4) var(--space-5);
  border-left: 3px solid var(--accent-warning);
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}

.catchup-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: var(--space-3);
  flex-wrap: wrap;
}

.catchup-title-group {
  display: flex;
  align-items: center;
  gap: 10px;
}

.catchup-icon {
  width: 28px;
  height: 28px;
  border-radius: var(--radius-xs);
  background: rgba(245, 158, 11, 0.14);
  color: var(--accent-warning);
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.catchup-headline {
  display: flex;
  align-items: baseline;
  gap: 8px;
  flex-wrap: wrap;
  font-size: 0.88rem;
}

.catchup-sub {
  font-size: 0.78rem;
  color: var(--text-secondary);
}

.catchup-controls {
  display: flex;
  align-items: center;
  gap: 6px;
}

.compact-btn {
  padding: 5px 8px;
  font-size: 0.78rem;
}

.catchup-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding-top: var(--space-2);
  border-top: 1px solid var(--border-color);
}

.catchup-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
  padding: 8px 10px;
  border-radius: var(--radius-sm);
  background: var(--surface-raised);
  border: 1px solid var(--border-color);
  border-left: 3px solid var(--row-accent, var(--accent-primary));
  flex-wrap: wrap;
}

.catchup-info {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  min-width: 0;
}

.catchup-badge {
  width: 24px;
  height: 24px;
  border-radius: var(--radius-xs);
  background: color-mix(in srgb, var(--row-accent, var(--accent-primary)) 14%, var(--surface-card));
  color: var(--row-accent, var(--accent-primary));
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.catchup-name {
  font-size: 0.86rem;
  font-weight: 700;
  color: var(--text-primary);
}

.catchup-date {
  font-size: 0.72rem;
  font-weight: 600;
  padding: 2px 6px;
  border-radius: var(--radius-xs);
  background: var(--surface-card);
  border: 1px solid var(--border-color);
  color: var(--text-secondary);
}

.catchup-context {
  font-size: 0.76rem;
  color: var(--text-muted);
}

.catchup-actions {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.cu-btn {
  height: 28px;
  padding: 0 9px;
  border-radius: var(--radius-xs);
  background: var(--surface-card);
  border: 1px solid var(--border-color);
  color: var(--text-secondary);
  font-size: 0.76rem;
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.cu-btn:hover {
  color: var(--text-primary);
  border-color: var(--border-strong);
}

.cu-btn.primary {
  border-color: color-mix(in srgb, var(--row-accent, var(--accent-primary)) 55%, var(--border-color));
  color: var(--text-primary);
}

.cu-btn.primary:hover {
  background: var(--row-accent, var(--accent-primary));
  border-color: var(--row-accent, var(--accent-primary));
  color: #090b0d;
}

.show-more-btn {
  align-self: flex-start;
  background: transparent;
  color: var(--accent-secondary);
  font-size: 0.78rem;
  font-weight: 600;
  padding: 4px 2px;
}

.show-more-btn:hover {
  text-decoration: underline;
}

/* Onboarding */
.onboarding-section {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}

.onboarding-head h2 {
  font-size: 1.35rem;
  margin-top: 2px;
}

.onboarding-head p {
  font-size: 0.88rem;
  color: var(--text-secondary);
  margin-top: 2px;
}

.templates-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 260px), 1fr));
  gap: var(--space-4);
}

.template-card {
  text-align: left;
  padding: var(--space-5);
  display: flex;
  flex-direction: column;
  gap: 8px;
  border-left: 3px solid var(--tpl-accent);
}

.template-card:hover {
  border-color: var(--border-strong);
  border-left-color: var(--tpl-accent);
  background: var(--surface-raised);
}

.tpl-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.template-card h3 {
  font-size: 1rem;
}

.template-card p {
  font-size: 0.84rem;
  color: var(--text-secondary);
  flex: 1;
}

.tpl-link {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 0.82rem;
  font-weight: 700;
  color: var(--tpl-accent);
  margin-top: 4px;
}

/* Active Today Cards */
.cards-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 330px), 1fr));
  gap: var(--space-4);
}

.today-card {
  padding: var(--space-5);
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
  border-left: 3px solid var(--tracker-accent, var(--accent-primary));
  min-width: 0;
}

.card-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.card-top-actions {
  display: flex;
  align-items: center;
  gap: 5px;
  flex-shrink: 0;
}

.icon-action-btn {
  width: 28px;
  height: 28px;
  border-radius: var(--radius-xs);
  background: var(--surface-raised);
  border: 1px solid var(--border-color);
  color: var(--text-secondary);
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.icon-action-btn:hover {
  color: var(--text-primary);
  border-color: var(--border-strong);
  background: var(--surface-hover);
}

.tracker-identity {
  display: flex;
  align-items: center;
  gap: 12px;
  background: transparent;
  text-align: left;
  padding: 0;
  min-width: 0;
  flex: 1;
}

.icon-badge {
  width: 36px;
  height: 36px;
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--tracker-accent, var(--tpl-accent, var(--accent-primary))) 14%, var(--surface-raised));
  color: var(--tracker-accent, var(--tpl-accent, var(--accent-primary)));
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.identity-text {
  min-width: 0;
}

.identity-text h3 {
  font-size: 1rem;
  line-height: 1.2;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.week-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 28px;
  background: var(--surface-raised);
  border: 1px solid var(--border-color);
  color: var(--text-secondary);
  padding: 0 9px;
  border-radius: var(--radius-xs);
  font-size: 0.76rem;
  font-weight: 600;
}

.week-btn:hover {
  color: var(--text-primary);
  border-color: var(--border-strong);
}

.card-body {
  display: flex;
  flex-direction: column;
  gap: 12px;
  flex: 1;
}

.metric-row {
  display: flex;
  justify-content: space-between;
  align-items: flex-end;
  gap: 8px;
}

.metric-plan {
  font-size: 0.95rem;
  font-weight: 700;
  color: var(--text-primary);
  margin-top: 2px;
  display: flex;
  align-items: center;
  gap: 8px;
}

.dry-tag {
  font-size: 0.65rem;
  font-weight: 700;
  letter-spacing: 0.06em;
  padding: 2px 6px;
  border-radius: var(--radius-xs);
  background: var(--surface-hover);
  color: var(--text-secondary);
}

.status-tag {
  font-size: 0.68rem;
  font-weight: 700;
  letter-spacing: 0.07em;
  padding: 3px 7px;
  border-radius: var(--radius-xs);
  background: var(--surface-raised);
  color: var(--text-muted);
  border: 1px solid var(--border-color);
}

.tag-on_target {
  color: var(--accent-primary);
  border-color: color-mix(in srgb, var(--accent-primary) 40%, transparent);
}

.tag-over_target,
.tag-unlogged {
  color: var(--accent-warning);
  border-color: color-mix(in srgb, var(--accent-warning) 45%, transparent);
}

.tag-skipped {
  color: var(--accent-danger);
  border-color: color-mix(in srgb, var(--accent-danger) 45%, transparent);
}

.tag-partial {
  color: var(--accent-secondary);
  border-color: color-mix(in srgb, var(--accent-secondary) 40%, transparent);
}

.control-row {
  display: flex;
  align-items: center;
  gap: 8px;
}

.zero-btn {
  flex: 1;
  height: 42px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  border-radius: var(--radius-sm);
  background: var(--surface-raised);
  border: 1px solid color-mix(in srgb, var(--tracker-accent) 55%, var(--border-color));
  color: var(--text-primary);
  font-weight: 700;
  font-size: 0.86rem;
}

.zero-btn:hover {
  background: var(--tracker-accent);
  border-color: var(--tracker-accent);
  color: #090b0d;
}

.stepper {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: space-between;
  background: var(--surface-input);
  border: 1px solid var(--border-color);
  border-radius: var(--radius-sm);
  padding: 4px;
}

.step-btn {
  width: 36px;
  height: 36px;
  border-radius: var(--radius-xs);
  background: var(--surface-raised);
  border: 1px solid var(--border-color);
  color: var(--text-primary);
  display: flex;
  align-items: center;
  justify-content: center;
  font-weight: 700;
}

.step-btn.accent {
  background: var(--tracker-accent);
  border-color: var(--tracker-accent);
  color: #090b0d;
}

.step-btn.compact {
  width: auto;
  height: 42px;
  padding: 0 12px;
  font-size: 0.84rem;
}

.step-btn:disabled {
  opacity: 0.3;
  cursor: not-allowed;
}

.step-btn:hover:not(:disabled) {
  filter: brightness(1.08);
}

.step-readout {
  display: flex;
  align-items: baseline;
  gap: 6px;
}

.step-num {
  font-size: 1.5rem;
  font-weight: 700;
  color: var(--text-primary);
}

.step-unit {
  font-size: 0.8rem;
  color: var(--text-secondary);
}

.activity-row {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.activity-name {
  font-size: 1.02rem;
  font-weight: 700;
  color: var(--text-primary);
}

.toggle-btn {
  height: 42px;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  border-radius: var(--radius-sm);
  background: var(--surface-raised);
  border: 1px solid var(--border-color);
  color: var(--text-primary);
  font-weight: 700;
  font-size: 0.88rem;
}

.toggle-btn:hover {
  border-color: var(--tracker-accent);
}

.toggle-btn.done {
  background: var(--tracker-accent);
  border-color: var(--tracker-accent);
  color: #090b0d;
}

.check-box {
  width: 18px;
  height: 18px;
  border-radius: 4px;
  border: 1.8px solid currentColor;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.off-row {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 14px;
  border-radius: var(--radius-sm);
  background: var(--surface-raised);
  color: var(--text-secondary);
  font-size: 0.86rem;
  font-weight: 600;
}

.card-meta {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.extras-row {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
}

.extra-pill {
  font-size: 0.72rem;
  font-weight: 600;
  padding: 2px 7px;
  border-radius: var(--radius-xs);
  background: var(--surface-raised);
  border: 1px solid var(--border-color);
  color: var(--text-secondary);
}

.note-preview {
  display: flex;
  align-items: center;
  gap: 6px;
  width: 100%;
  text-align: left;
  padding: 6px 8px;
  border-radius: var(--radius-xs);
  background: var(--surface-raised);
  border: 1px solid var(--border-color);
  color: var(--text-secondary);
  font-size: 0.78rem;
}

.note-preview:hover {
  color: var(--text-primary);
  border-color: var(--border-strong);
}

.note-preview span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.note-icon {
  flex-shrink: 0;
  color: var(--text-muted);
}

.card-footer {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding-top: 10px;
  border-top: 1px solid var(--border-color);
  font-size: 0.74rem;
  color: var(--text-muted);
}

.ink {
  color: var(--text-primary);
}

.zero-meta {
  font-weight: 700;
  color: var(--accent-primary);
}

.state-panel {
  padding: 40px 24px;
  text-align: center;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
}

.err-icon {
  color: var(--accent-danger);
}

.skeleton-card {
  min-height: 195px;
}

.skel-line {
  height: 14px;
  background: var(--surface-raised);
  border-radius: 4px;
}

.skel-line.short { width: 50%; }
.skel-line.tall { height: 42px; }

@media (max-width: 600px) {
  .today-header {
    padding: var(--space-4);
  }

  .header-right {
    width: 100%;
    gap: var(--space-3);
  }

  .date-switcher {
    flex: 1;
  }

  .date-tab {
    flex: 1;
    justify-content: center;
  }

  .daily-progress {
    min-width: 0;
    width: 100%;
  }

  .today-header .btn-primary {
    width: 100%;
  }

  .cards-grid {
    grid-template-columns: 1fr;
  }

  .today-card {
    padding: var(--space-4);
  }

  .catchup-panel,
  .review-banner {
    padding: var(--space-4);
  }

  .review-banner-actions {
    width: 100%;
    justify-content: space-between;
  }
}
</style>
