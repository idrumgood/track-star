<script setup>
import { ref, onMounted, computed, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import {
    AlertCircle,
    Calendar,
    ChevronLeft,
    ChevronRight,
    Plus,
    SlidersHorizontal,
    Target
} from 'lucide-vue-next';
import DayCard from './DayCard.vue';
import EditDayModal from './EditDayModal.vue';
import PlanWeekModal from './PlanWeekModal.vue';
import TrackerFormModal from './TrackerFormModal.vue';
import TrackerIcon from './TrackerIcon.vue';
import { apiFetch } from '../utils/api';
import { getLocalTodayId } from '../utils/dateHelpers';
import { formatUnit } from '../utils/trackerTemplates';
import { getLogBlip, getWeeklyInsight } from '../utils/motivationEngine';
import { invalidateMonthCache } from '../utils/statsCache';
import { useTrackers } from '../composables/useTrackers';
import { useToast } from '../composables/useToast';

const props = defineProps({
    user: { type: Object, required: true }
});

const route = useRoute();
const router = useRouter();
const { activeTrackers, loadTrackers, createTracker, updateTracker } = useTrackers();
const { showBlip } = useToast();

const selectedTrackerId = ref(null);
const weekDays = ref([]);
const currentDate = ref(new Date());
const isLoading = ref(true);
const error = ref(null);

const isEditDayOpen = ref(false);
const editingDay = ref(null);
const isPlanWeekOpen = ref(false);
const isTrackerModalOpen = ref(false);
const editingTracker = ref(null);

const todayId = computed(() => getLocalTodayId());

const selectedTracker = computed(() =>
    activeTrackers.value.find(t => t.id === selectedTrackerId.value) || activeTrackers.value[0] || null
);

const syncSelectedTrackerFromRoute = () => {
    const paramId = route.params.trackerId;
    if (paramId && activeTrackers.value.some(t => t.id === paramId)) {
        selectedTrackerId.value = paramId;
    } else if (!selectedTrackerId.value && activeTrackers.value.length > 0) {
        selectedTrackerId.value = activeTrackers.value[0].id;
    }
};

const fetchWeek = async () => {
    if (!props.user || !selectedTracker.value) {
        isLoading.value = false;
        return;
    }
    isLoading.value = true;
    error.value = null;
    try {
        const res = await apiFetch(
            `/api/trackers/${selectedTracker.value.id}/week?date=${currentDate.value.toISOString()}&today=${todayId.value}`
        );
        if (res.ok) {
            weekDays.value = await res.json();
        } else {
            error.value = 'Failed to load this week. Please try again.';
        }
    } catch (e) {
        console.error('Failed to fetch week:', e);
        error.value = 'Unable to connect to the server.';
    } finally {
        isLoading.value = false;
    }
};

onMounted(async () => {
    await loadTrackers({ includeArchived: true });
    syncSelectedTrackerFromRoute();
    await fetchWeek();
});

watch(() => route.params.trackerId, () => {
    syncSelectedTrackerFromRoute();
    fetchWeek();
});

watch(() => props.user?.id, async () => {
    await loadTrackers({ includeArchived: true, force: true });
    syncSelectedTrackerFromRoute();
    await fetchWeek();
});

const selectTracker = (id) => {
    selectedTrackerId.value = id;
    if (route.params.trackerId !== id) {
        router.replace(`/tracker/${id}`);
    } else {
        fetchWeek();
    }
};

const changeWeek = (offset) => {
    const next = new Date(currentDate.value);
    next.setDate(next.getDate() + offset * 7);
    currentDate.value = next;
    fetchWeek();
};

const goToday = () => {
    currentDate.value = new Date();
    fetchWeek();
};

const weekDateRange = computed(() => {
    if (weekDays.value.length < 7) return '';
    const start = new Date(weekDays.value[0].date);
    const end = new Date(weekDays.value[6].date);
    const fmt = (d) => `${d.getUTCMonth() + 1}/${d.getUTCDate()}`;
    return `${fmt(start)} – ${fmt(end)}`;
});

const isPastWeek = computed(() => {
    if (weekDays.value.length < 7) return false;
    return weekDays.value[6].id < todayId.value;
});

const isFutureWeek = computed(() => {
    if (weekDays.value.length < 7) return false;
    return weekDays.value[0].id > todayId.value;
});

const weeklyStats = computed(() => {
    const t = selectedTracker.value;
    if (!t || !weekDays.value.length) {
        return { percent: 0, completedCount: 0, totalCount: 0 };
    }

    const trackable = weekDays.value.filter(d => !d.isOffDay);

    if (t.mode === 'count') {
        const planned = Math.round(trackable.reduce((s, d) => s + Number(d.plannedTarget || 0), 0) * 100) / 100;
        const logged = trackable.filter(d => d.logged && d.actualValue !== null);
        const actual = Math.round(logged.reduce((s, d) => s + Number(d.actualValue || 0), 0) * 100) / 100;
        const zeroDays = logged.filter(d => d.actualValue === 0).length;
        const onTarget = logged.filter(d => d.status === 'on_target').length;

        const pct = t.direction === 'at_most'
            ? (trackable.length ? Math.round((onTarget / trackable.length) * 100) : 0)
            : (planned > 0 ? Math.min(100, Math.round((actual / planned) * 100)) : 0);

        return { planned, actual, zeroDays, onTarget, totalCount: trackable.length, percent: pct };
    }

    const completed = weekDays.value.filter(d => {
        if (d.status === 'completed') return true;
        if (d.isOffDay) return d.id <= todayId.value;
        return false;
    }).length;

    const percent = weekDays.value.length ? Math.round((completed / weekDays.value.length) * 100) : 0;
    return { completedCount: completed, totalCount: weekDays.value.length, percent };
});

const weeklyInsight = computed(() =>
    getWeeklyInsight(selectedTracker.value, weekDays.value, todayId.value)
);

const persistDayUpdate = async (dayId, payload, { emitBlip = false } = {}) => {
    const tracker = selectedTracker.value;
    if (!tracker) return;

    const idx = weekDays.value.findIndex(d => d.id === dayId);
    const original = idx !== -1 ? { ...weekDays.value[idx] } : null;

    try {
        const res = await apiFetch(`/api/trackers/${tracker.id}/day/${dayId}`, {
            method: 'POST',
            body: JSON.stringify({ ...payload, today: todayId.value })
        });
        if (!res.ok) throw new Error('Update failed');

        const updated = await res.json();
        invalidateMonthCache(props.user.id, tracker.id, updated.id);

        if (idx !== -1) {
            weekDays.value[idx] = updated;
        }

        if (emitBlip) {
            const blip = getLogBlip(tracker, updated, weekDays.value);
            if (blip) showBlip(blip, { color: tracker.color });
        }

        if (tracker.mode === 'activity' && payload.plannedActivity && !(tracker.suggestions || []).includes(payload.plannedActivity)) {
            loadTrackers({ includeArchived: true, force: true });
        }
    } catch (e) {
        console.error('Failed to update day:', e);
        if (idx !== -1 && original) {
            weekDays.value[idx] = original;
        }
    }
};

const handleToggleComplete = async (dayId) => {
    const day = weekDays.value.find(d => d.id === dayId);
    if (!day || day.isOffDay) return;

    const nextStatus = day.status === 'completed'
        ? (day.id < todayId.value ? 'skipped' : 'pending')
        : 'completed';

    day.status = nextStatus;
    await persistDayUpdate(dayId, { status: nextStatus }, { emitBlip: nextStatus === 'completed' });
};

const handleLogCount = async ({ id, actualValue, logged }) => {
    await persistDayUpdate(id, { actualValue, logged }, { emitBlip: true });
};

const openEditDayModal = (day) => {
    editingDay.value = day;
    isEditDayOpen.value = true;
};

const handleSaveDay = async (payload) => {
    await persistDayUpdate(payload.id, payload, { emitBlip: false });
};

const handleBatchPlanWeek = async (daysPayload) => {
    const tracker = selectedTracker.value;
    if (!tracker) return;
    try {
        const res = await apiFetch(`/api/trackers/${tracker.id}/week/plan`, {
            method: 'POST',
            body: JSON.stringify({ days: daysPayload, today: todayId.value })
        });
        if (res.ok) {
            const updatedWeek = await res.json();
            weekDays.value = updatedWeek;
            updatedWeek.forEach(d => invalidateMonthCache(props.user.id, tracker.id, d.id));
            showBlip(
                {
                    icon: 'calendar',
                    title: 'Week Planned',
                    message: `${tracker.name} schedule saved for ${weekDateRange.value}.`,
                    tone: 'win'
                },
                { color: tracker.color }
            );
        }
    } catch (e) {
        console.error('Failed to batch plan week:', e);
    }
};

const openCreateTrackerModal = () => {
    editingTracker.value = null;
    isTrackerModalOpen.value = true;
};

const openEditTrackerModal = () => {
    editingTracker.value = selectedTracker.value;
    isTrackerModalOpen.value = true;
};

const handleSaveTracker = async (payload) => {
    try {
        if (editingTracker.value) {
            await updateTracker(editingTracker.value.id, payload);
            isTrackerModalOpen.value = false;
            await fetchWeek();
        } else {
            const created = await createTracker(payload);
            isTrackerModalOpen.value = false;
            selectTracker(created.id);
        }
    } catch (e) {
        console.error('Failed to save tracker:', e);
    }
};
</script>

<template>
  <div class="week-view" :style="selectedTracker ? { '--tracker-accent': selectedTracker.color } : {}">
    <!-- Flat Tracker Switcher -->
    <div class="switcher-bar">
      <div class="tracker-tabs">
        <button
          v-for="t in activeTrackers"
          :key="t.id"
          class="tracker-tab"
          :class="{ active: selectedTracker?.id === t.id }"
          :style="{ '--tab-accent': t.color }"
          @click="selectTracker(t.id)"
        >
          <span class="tab-dot"></span>
          <TrackerIcon :name="t.icon" :size="14" />
          <span>{{ t.name }}</span>
        </button>

        <button class="tracker-tab add-tab" @click="openCreateTrackerModal">
          <Plus :size="14" />
          <span>New Tracker</span>
        </button>
      </div>
    </div>

    <!-- Empty State -->
    <div v-if="!isLoading && !selectedTracker" class="empty-panel flat-card">
      <Target :size="28" class="muted-icon" />
      <h2>No trackers yet</h2>
      <p>Create your first tracker to start planning your week.</p>
      <button class="btn-primary" @click="openCreateTrackerModal">
        <Plus :size="15" /> Create Tracker
      </button>
    </div>

    <template v-else-if="selectedTracker">
      <!-- Weekly Header -->
      <header class="week-header flat-card">
        <div class="header-top">
          <div class="title-wrap">
            <span class="icon-badge">
              <TrackerIcon :name="selectedTracker.icon" :size="20" />
            </span>
            <div>
              <div class="title-line">
                <h1>{{ selectedTracker.name }}</h1>
                <span v-if="!isLoading && weekDateRange" class="range-tag mono">{{ weekDateRange }}</span>
                <span v-if="isPastWeek" class="micro-label">PAST</span>
                <span v-else-if="isFutureWeek" class="micro-label accent-lbl">UPCOMING</span>
              </div>
              <div v-if="!isLoading && weeklyInsight" class="insight-inline">
                <TrackerIcon :name="weeklyInsight.icon" :size="14" class="insight-ico" />
                <strong>{{ weeklyInsight.headline }}</strong>
                <span class="insight-sep">·</span>
                <span class="insight-detail">{{ weeklyInsight.detail }}</span>
              </div>
            </div>
          </div>

          <div class="kpi-block" v-if="!isLoading">
            <template v-if="selectedTracker.mode === 'count'">
              <span class="micro-label">WEEKLY TOTAL</span>
              <div class="kpi-num mono">
                <strong class="accent-val">{{ weeklyStats.actual }}</strong>
                <span class="kpi-denom">/ {{ weeklyStats.planned }} {{ formatUnit(weeklyStats.planned, selectedTracker) }}</span>
              </div>
            </template>
            <template v-else>
              <span class="micro-label">WEEKLY COMPLETION</span>
              <div class="kpi-num mono">
                <strong class="accent-val">{{ weeklyStats.completedCount }}</strong>
                <span class="kpi-denom">/ {{ weeklyStats.totalCount }} DAYS</span>
              </div>
            </template>
          </div>
        </div>

        <div class="toolbar">
          <div class="nav-group">
            <button class="btn-secondary nav-icon-btn" @click="changeWeek(-1)" aria-label="Previous week">
              <ChevronLeft :size="15" />
            </button>
            <button class="btn-secondary" @click="goToday">Current Week</button>
            <button class="btn-secondary nav-icon-btn" @click="changeWeek(1)" aria-label="Next week">
              <ChevronRight :size="15" />
            </button>
          </div>

          <div class="action-group">
            <button class="btn-primary plan-btn" :style="{ backgroundColor: selectedTracker.color }" @click="isPlanWeekOpen = true">
              <Calendar :size="14" />
              <span>Plan Week</span>
            </button>
            <button class="btn-secondary" @click="openEditTrackerModal">
              <SlidersHorizontal :size="14" />
              <span>Customize</span>
            </button>
          </div>
        </div>

        <div class="progress-bar">
          <div class="progress-fill" :style="{ width: weeklyStats.percent + '%' }"></div>
        </div>
      </header>

      <!-- Error -->
      <div v-if="error" class="error-container flat-card">
        <AlertCircle :size="24" class="err-icon" />
        <h3>Failed to load week</h3>
        <p>{{ error }}</p>
        <button class="btn-primary" @click="fetchWeek">Retry</button>
      </div>

      <!-- Loading Skeletons -->
      <div v-else-if="isLoading" class="week-strip">
        <div v-for="n in 7" :key="n" class="flat-card skeleton-day">
          <div class="skel-bar"></div>
          <div class="skel-body"></div>
        </div>
      </div>

      <!-- 7-Day Performance Strip -->
      <div v-else class="week-strip">
        <DayCard
          v-for="day in weekDays"
          :key="day.id"
          :day="day"
          :tracker="selectedTracker"
          :is-today="day.id === todayId"
          :is-future="day.id > todayId"
          @toggle-complete="handleToggleComplete"
          @log-count="handleLogCount"
          @edit-day="openEditDayModal"
        />
      </div>
    </template>

    <EditDayModal
      :isOpen="isEditDayOpen"
      :dayData="editingDay"
      :tracker="selectedTracker"
      @close="isEditDayOpen = false"
      @save="handleSaveDay"
    />

    <PlanWeekModal
      :isOpen="isPlanWeekOpen"
      :tracker="selectedTracker"
      :weekDays="weekDays"
      @close="isPlanWeekOpen = false"
      @save-week="handleBatchPlanWeek"
    />

    <TrackerFormModal
      :isOpen="isTrackerModalOpen"
      :tracker="editingTracker"
      @close="isTrackerModalOpen = false"
      @save="handleSaveTracker"
    />
  </div>
</template>

<style scoped>
.week-view {
  width: 100%;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}

.switcher-bar {
  max-width: 100%;
  min-width: 0;
  overflow-x: auto;
  -webkit-overflow-scrolling: touch;
  padding-bottom: 2px;
}

.tracker-tabs {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: fit-content;
}

.tracker-tab {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 7px 12px;
  border-radius: var(--radius-sm);
  background: var(--surface-card);
  border: 1px solid var(--border-color);
  color: var(--text-secondary);
  font-weight: 600;
  font-size: 0.84rem;
  white-space: nowrap;
}

.tracker-tab:hover {
  color: var(--text-primary);
  border-color: var(--border-strong);
}

.tracker-tab.active {
  color: var(--text-primary);
  background: var(--surface-raised);
  border-color: var(--tab-accent);
}

.tab-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--tab-accent);
}

.add-tab {
  border-style: dashed;
  color: var(--text-secondary);
}

.week-header {
  padding: var(--space-5);
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
  border-left: 3px solid var(--tracker-accent, var(--accent-primary));
}

.header-top {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  flex-wrap: wrap;
  gap: var(--space-4);
}

.title-wrap {
  display: flex;
  align-items: flex-start;
  gap: 12px;
}

.icon-badge {
  width: 40px;
  height: 40px;
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--tracker-accent) 14%, var(--surface-raised));
  color: var(--tracker-accent);
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.title-line {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

.week-header h1 {
  font-size: 1.45rem;
}

.range-tag {
  font-size: 0.78rem;
  font-weight: 600;
  color: var(--text-secondary);
  background: var(--surface-raised);
  border: 1px solid var(--border-color);
  padding: 2px 8px;
  border-radius: var(--radius-xs);
}

.accent-lbl {
  color: var(--accent-secondary);
}

.insight-inline {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  margin-top: 5px;
  font-size: 0.82rem;
  color: var(--text-secondary);
}

.insight-ico {
  color: var(--tracker-accent);
  flex-shrink: 0;
}

.insight-inline strong {
  color: var(--text-primary);
  font-weight: 600;
}

.insight-sep {
  color: var(--text-muted);
}

.kpi-block {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
}

.kpi-num {
  display: flex;
  align-items: baseline;
  gap: 5px;
  margin-top: 2px;
}

.accent-val {
  font-size: 1.55rem;
  font-weight: 700;
  color: var(--tracker-accent);
}

.kpi-denom {
  font-size: 0.84rem;
  color: var(--text-secondary);
}

.toolbar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
  padding-top: var(--space-3);
  border-top: 1px solid var(--border-color);
}

.nav-group,
.action-group {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.nav-icon-btn {
  padding: 8px 9px;
}

.plan-btn {
  color: #090b0d;
}

.progress-bar {
  width: 100%;
  height: 4px;
  background: var(--surface-hover);
  border-radius: 2px;
  overflow: hidden;
}

.progress-fill {
  height: 100%;
  background: var(--tracker-accent);
  transition: width 0.3s ease;
}

/* 7-Column Performance Strip on Desktop */
.week-strip {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  gap: 10px;
}

@media (max-width: 1060px) {
  .week-strip {
    grid-template-columns: repeat(auto-fill, minmax(190px, 1fr));
  }
}

@media (max-width: 540px) {
  .week-strip {
    grid-template-columns: 1fr;
  }

  .kpi-block {
    align-items: flex-start;
  }
}

.empty-panel,
.error-container {
  padding: 44px 24px;
  text-align: center;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
}

.muted-icon {
  color: var(--text-muted);
}

.err-icon {
  color: var(--accent-danger);
}

.skeleton-day {
  min-height: 205px;
  padding: 12px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.skel-bar {
  height: 26px;
  background: var(--surface-raised);
  border-radius: 4px;
}

.skel-body {
  flex: 1;
  background: var(--surface-raised);
  border-radius: 4px;
}
</style>
