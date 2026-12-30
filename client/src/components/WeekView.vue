<script setup>
import { ref, onMounted, computed, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import DayCard from './DayCard.vue';
import EditDayModal from './EditDayModal.vue';
import PlanWeekModal from './PlanWeekModal.vue';
import TrackerFormModal from './TrackerFormModal.vue';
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
        return { label: '', percent: 0, completedCount: 0, totalCount: 0 };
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

        return {
            planned,
            actual,
            zeroDays,
            onTarget,
            totalCount: trackable.length,
            percent: pct
        };
    }

    // activity or binary
    const completed = weekDays.value.filter(d => {
        if (d.status === 'completed') return true;
        if (d.isOffDay) return d.id <= todayId.value;
        return false;
    }).length;

    const percent = weekDays.value.length ? Math.round((completed / weekDays.value.length) * 100) : 0;
    return {
        completedCount: completed,
        totalCount: weekDays.value.length,
        percent
    };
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

        // Refresh tracker suggestions if activity tracker got a new custom activity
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

    day.status = nextStatus; // optimistic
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
                    icon: '🗓️',
                    title: 'Week Planned!',
                    message: `Your ${tracker.name} schedule for ${weekDateRange.value} is locked in.`,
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
    <!-- Tracker Switcher Bar -->
    <div class="switcher-bar">
      <div class="tracker-pills">
        <button
          v-for="t in activeTrackers"
          :key="t.id"
          class="tracker-pill"
          :class="{ active: selectedTracker?.id === t.id }"
          :style="{ '--pill-accent': t.color }"
          @click="selectTracker(t.id)"
        >
          <span class="pill-dot"></span>
          <span>{{ t.icon }}</span>
          <span>{{ t.name }}</span>
        </button>

        <button class="tracker-pill add-pill" @click="openCreateTrackerModal">
          + New Tracker
        </button>
      </div>
    </div>

    <!-- Empty State (no trackers yet) -->
    <div v-if="!isLoading && !selectedTracker" class="empty-panel glass-panel">
      <div class="empty-emoji">🎯</div>
      <h2>No trackers yet</h2>
      <p>Create your first tracker to start planning your week.</p>
      <button class="btn-primary" @click="openCreateTrackerModal">+ Create Your First Tracker</button>
    </div>

    <template v-else-if="selectedTracker">
      <!-- Weekly Header -->
      <header class="header glass-panel">
        <div class="header-content">
          <div class="title-group">
            <span class="header-emoji">{{ selectedTracker.icon }}</span>
            <div>
              <div class="title-line">
                <h1>{{ selectedTracker.name }}</h1>
                <span v-if="!isLoading && weekDateRange" class="date-range mono">{{ weekDateRange }}</span>
              </div>
              <span class="week-status-tag" v-if="isPastWeek">Past Week</span>
              <span class="week-status-tag future" v-else-if="isFutureWeek">Upcoming Week</span>
            </div>
          </div>

          <div class="header-stats" v-if="!isLoading">
            <template v-if="selectedTracker.mode === 'count'">
              <div class="kpi-pill mono">
                <strong class="accent-val">{{ weeklyStats.actual }}</strong>
                <span>/ {{ weeklyStats.planned }} {{ formatUnit(weeklyStats.planned, selectedTracker) }}</span>
              </div>
              <span v-if="selectedTracker.direction === 'at_most'" class="kpi-sub">
                {{ weeklyStats.zeroDays }} zero-{{ weeklyStats.zeroDays === 1 ? 'day' : 'days' }}
              </span>
            </template>
            <template v-else>
              <div class="kpi-pill mono">
                <strong class="accent-val">{{ weeklyStats.completedCount }}</strong>
                <span>/ {{ weeklyStats.totalCount }} Completed</span>
              </div>
            </template>
          </div>
        </div>

        <div class="nav-row">
          <div class="nav-controls">
            <button class="nav-btn" @click="changeWeek(-1)">← Prev</button>
            <button class="nav-btn today-btn" @click="goToday">Current Week</button>
            <button class="nav-btn" @click="changeWeek(1)">Next →</button>
          </div>

          <div class="action-controls">
            <button class="plan-week-btn" @click="isPlanWeekOpen = true">
              🗓️ Plan Week
            </button>
            <button class="nav-btn" @click="openEditTrackerModal" title="Edit tracker settings">
              ⚙️ Customize
            </button>
          </div>
        </div>

        <div class="progress-track">
          <div class="progress-fill" :style="{ width: weeklyStats.percent + '%' }"></div>
        </div>

        <!-- Weekly Motivational Insight Banner -->
        <div v-if="!isLoading && weeklyInsight" class="insight-banner" :class="`tone-${weeklyInsight.tone}`">
          <span class="insight-icon">{{ weeklyInsight.icon }}</span>
          <div class="insight-copy">
            <strong>{{ weeklyInsight.headline }}</strong>
            <span>{{ weeklyInsight.detail }}</span>
          </div>
        </div>
      </header>

      <!-- Error -->
      <div v-if="error" class="error-container glass-panel">
        <div class="error-icon">⚠️</div>
        <h3>Oops! Something went wrong</h3>
        <p>{{ error }}</p>
        <button class="btn-primary" @click="fetchWeek">Try Again</button>
      </div>

      <!-- Loading Skeletons -->
      <div v-else-if="isLoading" class="grid-container">
        <div v-for="n in 7" :key="n" class="glass-panel skeleton-card">
          <div class="skeleton-header"></div>
          <div class="skeleton-body"></div>
        </div>
      </div>

      <!-- 7 Day Cards -->
      <div v-else class="grid-container">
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
  display: flex;
  flex-direction: column;
  gap: var(--spacing-md);
}

.switcher-bar {
  overflow-x: auto;
  padding-bottom: 4px;
}

.tracker-pills {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: fit-content;
}

.tracker-pill {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 8px 14px;
  border-radius: 99px;
  background: var(--surface-card);
  border: 1px solid var(--border-color);
  color: var(--text-secondary);
  font-weight: 600;
  font-size: 0.9rem;
  white-space: nowrap;
}

.tracker-pill:hover {
  color: var(--text-primary);
  border-color: var(--pill-accent, var(--accent-primary));
}

.tracker-pill.active {
  color: var(--text-primary);
  border-color: var(--pill-accent);
  background: color-mix(in srgb, var(--pill-accent) 16%, var(--surface-solid));
}

.pill-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--pill-accent);
}

.add-pill {
  border-style: dashed;
  color: var(--accent-primary);
}

.header {
  padding: 20px 24px;
  display: flex;
  flex-direction: column;
  gap: 14px;
  border-top: 3px solid var(--tracker-accent, var(--accent-primary));
}

.header-content {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 14px;
}

.title-group {
  display: flex;
  align-items: center;
  gap: 12px;
}

.header-emoji {
  font-size: 2.2rem;
  line-height: 1;
}

.title-line {
  display: flex;
  align-items: baseline;
  gap: 10px;
  flex-wrap: wrap;
}

.header h1 {
  font-size: 1.7rem;
}

.date-range {
  font-size: 0.85rem;
  color: var(--text-secondary);
  background: var(--surface-subtle);
  padding: 2px 9px;
  border-radius: 6px;
}

.week-status-tag {
  display: inline-block;
  margin-top: 2px;
  font-size: 0.72rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: var(--text-muted);
}

.week-status-tag.future {
  color: var(--accent-secondary);
}

.header-stats {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 2px;
}

.kpi-pill {
  font-size: 1.05rem;
  color: var(--text-secondary);
}

.accent-val {
  color: var(--tracker-accent, var(--accent-primary));
  font-size: 1.4rem;
}

.kpi-sub {
  font-size: 0.8rem;
  color: var(--text-secondary);
  font-weight: 600;
}

.nav-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
  padding-top: 12px;
  border-top: 1px solid var(--border-color);
}

.nav-controls,
.action-controls {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.nav-btn {
  background: var(--surface-subtle);
  color: var(--text-primary);
  border: 1px solid var(--border-color);
  padding: 7px 12px;
  border-radius: var(--radius-sm);
  font-weight: 600;
  font-size: 0.86rem;
}

.nav-btn:hover {
  background: var(--surface-hover);
}

.today-btn {
  border-color: color-mix(in srgb, var(--tracker-accent) 40%, transparent);
  color: var(--tracker-accent);
}

.plan-week-btn {
  background: var(--tracker-accent, var(--accent-primary));
  color: #ffffff;
  padding: 8px 14px;
  border-radius: var(--radius-sm);
  font-weight: 700;
  font-size: 0.86rem;
}

.plan-week-btn:hover {
  filter: brightness(1.08);
}

.progress-track {
  width: 100%;
  height: 7px;
  background: var(--surface-subtle);
  border-radius: 99px;
  overflow: hidden;
}

.progress-fill {
  height: 100%;
  background: var(--tracker-accent, var(--accent-primary));
  border-radius: 99px;
  transition: width 0.4s ease;
}

.insight-banner {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 14px;
  border-radius: var(--radius-sm);
  background: var(--surface-subtle);
  border-left: 3px solid var(--tracker-accent, var(--accent-primary));
}

.insight-banner.tone-gentle {
  border-left-color: var(--accent-warning);
}

.insight-icon {
  font-size: 1.4rem;
}

.insight-copy {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.insight-copy strong {
  font-size: 0.92rem;
  color: var(--text-primary);
}

.insight-copy span {
  font-size: 0.82rem;
  color: var(--text-secondary);
}

.grid-container {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(230px, 1fr));
  gap: 16px;
}

.empty-panel,
.error-container {
  padding: 48px 24px;
  text-align: center;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
}

.empty-emoji,
.error-icon {
  font-size: 2.8rem;
}

.skeleton-card {
  padding: 18px;
  min-height: 235px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.skeleton-header {
  height: 54px;
  background: var(--surface-subtle);
  border-radius: 8px;
  animation: pulse 1.4s infinite ease-in-out;
}

.skeleton-body {
  flex: 1;
  background: var(--surface-subtle);
  border-radius: 8px;
  animation: pulse 1.4s infinite ease-in-out 0.2s;
}

@keyframes pulse {
  0%, 100% { opacity: 0.35; }
  50% { opacity: 0.7; }
}

@media (max-width: 600px) {
  .grid-container {
    grid-template-columns: 1fr;
  }

  .header {
    padding: 16px;
  }
}
</style>
