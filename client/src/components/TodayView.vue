<script setup>
import { ref, computed, onMounted, watch } from 'vue';
import { useRouter } from 'vue-router';
import { apiFetch } from '../utils/api';
import { getLocalTodayId, formatDisplayDate } from '../utils/dateHelpers';
import { TRACKER_TEMPLATES, formatUnit, getModeLabel } from '../utils/trackerTemplates';
import { getLogBlip } from '../utils/motivationEngine';
import { invalidateMonthCache } from '../utils/statsCache';
import { useTrackers } from '../composables/useTrackers';
import { useToast } from '../composables/useToast';
import TrackerFormModal from './TrackerFormModal.vue';

const props = defineProps({
    user: { type: Object, required: true }
});

const router = useRouter();
const { createTracker, loadTrackers } = useTrackers();
const { showBlip } = useToast();

const todayId = ref(getLocalTodayId());
const overviewItems = ref([]);
const isLoading = ref(true);
const error = ref(null);

const isModalOpen = ref(false);
const selectedTemplate = ref(null);

const greeting = computed(() => {
    const hr = new Date().getHours();
    const firstName = props.user?.name ? props.user.name.split(' ')[0] : '';
    const suffix = firstName ? `, ${firstName}` : '';
    if (hr < 12) return `Good morning${suffix}`;
    if (hr < 18) return `Good afternoon${suffix}`;
    return `Good evening${suffix}`;
});

const displayDate = computed(() => formatDisplayDate(todayId.value));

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

const fetchToday = async () => {
    if (!props.user) return;
    isLoading.value = true;
    error.value = null;
    todayId.value = getLocalTodayId();
    try {
        const res = await apiFetch(`/api/today?today=${todayId.value}`);
        if (res.ok) {
            const data = await res.json();
            overviewItems.value = data.items || [];
        } else {
            error.value = 'Could not load your daily check-in. Please try again.';
        }
    } catch (e) {
        console.error('Failed to load today overview:', e);
        error.value = 'Unable to connect to the server.';
    } finally {
        isLoading.value = false;
    }
};

onMounted(() => {
    fetchToday();
    loadTrackers({ includeArchived: true });
});

watch(() => props.user?.id, fetchToday);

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
                title: `${created.name} created!`,
                message: 'Your weekly plan is ready. Check in today or customize your week.',
                tone: 'win'
            },
            { color: created.color }
        );
        await fetchToday();
    } catch (e) {
        console.error('Failed to create tracker:', e);
    }
};

const persistTodayUpdate = async (item, body) => {
    const tracker = item.tracker;
    const prevToday = { ...item.today };
    const prevSummary = { ...item.weekSummary };

    try {
        const res = await apiFetch(`/api/trackers/${tracker.id}/day/${todayId.value}`, {
            method: 'POST',
            body: JSON.stringify({ ...body, today: todayId.value })
        });
        if (!res.ok) throw new Error('Update failed');

        const updatedDay = await res.json();
        invalidateMonthCache(props.user.id, tracker.id, updatedDay.id);

        // Update local item cleanly
        item.today = updatedDay;

        // Recompute weekSummary delta cleanly
        if (tracker.mode === 'count') {
            const oldVal = prevToday.logged && prevToday.actualValue !== null ? Number(prevToday.actualValue) : 0;
            const newVal = updatedDay.logged && updatedDay.actualValue !== null ? Number(updatedDay.actualValue) : 0;
            item.weekSummary.actualTotal = Math.max(0, Math.round((prevSummary.actualTotal - oldVal + newVal) * 100) / 100);
        } else {
            const wasDone = prevToday.status === 'completed' ? 1 : 0;
            const isDone = updatedDay.status === 'completed' ? 1 : 0;
            item.weekSummary.winDays = Math.max(0, prevSummary.winDays - wasDone + isDone);
        }

        const blip = getLogBlip(tracker, updatedDay, [updatedDay]);
        if (blip) {
            showBlip(blip, { color: tracker.color });
        }
    } catch (e) {
        console.error('Failed to update today entry:', e);
        item.today = prevToday;
        item.weekSummary = prevSummary;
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

const openTrackerWeek = (trackerId) => {
    router.push(`/tracker/${trackerId}`);
};

const getCountProgressPct = (tracker, day) => {
    const target = Number(day.plannedTarget || 0);
    const actual = Number(day.actualValue || 0);
    if (target === 0) {
        if (!day.logged) return 0;
        return actual === 0 ? 100 : 100;
    }
    return Math.min(100, Math.round((actual / target) * 100));
};
</script>

<template>
  <div class="today-view">
    <!-- Top Banner -->
    <section class="today-hero glass-panel">
      <div class="hero-left">
        <span class="date-kicker mono">{{ displayDate }}</span>
        <h1>{{ greeting }}</h1>
        <p v-if="overviewItems.length" class="hero-sub">
          <span class="mono strong">{{ checkedInCount }} / {{ overviewItems.length }}</span>
          trackers checked in today
        </p>
        <p v-else-if="!isLoading" class="hero-sub">
          Ready to build a new rhythm? Pick a template below or create your own tracker.
        </p>
      </div>

      <div class="hero-right">
        <div v-if="overviewItems.length" class="ring-wrap" :title="`${dailyPercent}% checked in today`">
          <svg viewBox="0 0 36 36" class="progress-ring">
            <path
              class="ring-bg"
              d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
            />
            <path
              class="ring-fill"
              :stroke-dasharray="`${dailyPercent}, 100`"
              d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
            />
          </svg>
          <span class="ring-text mono">{{ dailyPercent }}%</span>
        </div>

        <button class="btn-primary new-tracker-btn" @click="openNewTracker(null)">
          + New Tracker
        </button>
      </div>
    </section>

    <!-- Error State -->
    <div v-if="error" class="state-panel glass-panel">
      <div class="state-icon">⚠️</div>
      <h3>Couldn't load today's check-in</h3>
      <p>{{ error }}</p>
      <button class="btn-primary" @click="fetchToday">Try Again</button>
    </div>

    <!-- Loading Skeletons -->
    <div v-else-if="isLoading" class="cards-grid">
      <div v-for="n in 3" :key="n" class="today-card glass-panel skeleton-card">
        <div class="skel-line short"></div>
        <div class="skel-line tall"></div>
        <div class="skel-line"></div>
      </div>
    </div>

    <!-- Empty Onboarding State -->
    <section v-else-if="overviewItems.length === 0" class="onboarding-section">
      <div class="onboarding-header">
        <h2>What would you like to track?</h2>
        <p>Start with one of these proven setups — you can customize every number, unit, and day.</p>
      </div>

      <div class="templates-grid">
        <button
          v-for="tpl in TRACKER_TEMPLATES"
          :key="tpl.id"
          class="onboarding-card glass-panel"
          :style="{ '--tpl-accent': tpl.color }"
          @click="openNewTracker(tpl)"
        >
          <div class="tpl-head">
            <span class="tpl-emoji">{{ tpl.icon }}</span>
            <span class="tpl-mode-tag">
              {{ tpl.mode === 'count' ? (tpl.direction === 'at_most' ? 'Reduce / Limit' : 'Daily Target') : (tpl.mode === 'activity' ? 'Weekly Plan' : 'Daily Habit') }}
            </span>
          </div>
          <h3>{{ tpl.name }}</h3>
          <p>{{ tpl.tagline }}</p>
          <span class="tpl-cta">Start Tracking →</span>
        </button>
      </div>
    </section>

    <!-- Active Trackers Today Grid -->
    <section v-else class="cards-grid">
      <article
        v-for="item in overviewItems"
        :key="item.tracker.id"
        class="today-card glass-panel"
        :class="[`status-${item.today.status}`]"
        :style="{ '--tracker-accent': item.tracker.color }"
      >
        <div class="card-accent-bar"></div>

        <div class="card-top">
          <div class="tracker-identity" @click="openTrackerWeek(item.tracker.id)">
            <span class="tracker-emoji">{{ item.tracker.icon }}</span>
            <div>
              <h3>{{ item.tracker.name }}</h3>
              <span class="tracker-meta">{{ getModeLabel(item.tracker) }}</span>
            </div>
          </div>

          <button class="week-link-btn" @click="openTrackerWeek(item.tracker.id)">
            Week →
          </button>
        </div>

        <!-- COUNT MODE BODY -->
        <div v-if="item.tracker.mode === 'count'" class="card-body">
          <div v-if="item.today.isOffDay" class="off-day-pill">
            😌 Off Day
          </div>
          <template v-else>
            <div class="plan-line">
              <span class="plan-label">
                {{ item.tracker.direction === 'at_most' ? 'Today’s Plan:' : 'Today’s Goal:' }}
                <strong class="mono">
                  {{ item.today.plannedTarget }} {{ formatUnit(item.today.plannedTarget, item.tracker) }}
                  <template v-if="item.tracker.direction === 'at_most' && item.today.plannedTarget === 0"> (Dry Day)</template>
                </strong>
              </span>
              <span class="status-pill" :class="`pill-${item.today.status}`">
                <template v-if="item.today.status === 'on_target' && item.tracker.direction === 'at_most' && item.today.actualValue === 0">
                  Zero Day 🌟
                </template>
                <template v-else-if="item.today.status === 'on_target'">On Target ✓</template>
                <template v-else-if="item.today.status === 'over_target'">
                  +{{ Math.round((item.today.actualValue - item.today.plannedTarget) * 100) / 100 }} Over
                </template>
                <template v-else-if="item.today.status === 'partial'">In Progress</template>
                <template v-else>Not Logged</template>
              </span>
            </div>

            <!-- Interactive Counter -->
            <div class="counter-controls">
              <button
                v-if="item.tracker.direction === 'at_most' && !item.today.logged"
                class="zero-checkin-btn"
                @click="handleLogZero(item)"
              >
                ✓ Check In: 0 {{ item.tracker.unit }}
              </button>

              <div v-else class="stepper-row">
                <button
                  class="step-btn"
                  :disabled="!item.today.logged || item.today.actualValue <= 0"
                  @click="handleIncrement(item, -1)"
                  aria-label="Decrease"
                >
                  −
                </button>
                <div class="counter-readout">
                  <span class="counter-num mono">{{ item.today.actualValue ?? 0 }}</span>
                  <span class="counter-unit">{{ formatUnit(item.today.actualValue ?? 0, item.tracker) }}</span>
                </div>
                <button
                  class="step-btn plus"
                  @click="handleIncrement(item, 1)"
                  aria-label="Increase"
                >
                  +
                </button>
              </div>

              <button
                v-if="item.tracker.direction === 'at_most' && !item.today.logged"
                class="step-btn plus compact"
                @click="handleIncrement(item, 1)"
                :title="`Log ${item.tracker.step || 1}`"
              >
                +{{ item.tracker.step || 1 }}
              </button>
            </div>

            <div class="mini-progress-track">
              <div
                class="mini-progress-fill"
                :class="{ over: item.today.status === 'over_target' }"
                :style="{ width: getCountProgressPct(item.tracker, item.today) + '%' }"
              ></div>
            </div>
          </template>
        </div>

        <!-- ACTIVITY OR BINARY MODE BODY -->
        <div v-else class="card-body">
          <div v-if="item.today.isOffDay" class="off-day-pill">
            💤 {{ item.tracker.mode === 'activity' ? 'Rest Day' : 'Off Day' }}
          </div>
          <template v-else>
            <div v-if="item.tracker.mode === 'activity'" class="activity-title">
              {{ item.today.plannedActivity || 'No activity planned yet' }}
            </div>

            <button
              class="checkin-toggle-btn"
              :class="{ done: item.today.status === 'completed' }"
              @click="handleToggleComplete(item)"
            >
              <span class="check-circle">{{ item.today.status === 'completed' ? '✓' : '' }}</span>
              <span>{{ item.today.status === 'completed' ? 'Completed Today' : 'Mark Complete' }}</span>
            </button>
          </template>
        </div>

        <!-- Weekly Pace Footer -->
        <div class="card-footer">
          <template v-if="item.tracker.mode === 'count'">
            <span class="week-pace mono">
              Week: <strong>{{ item.weekSummary.actualTotal }}</strong> / {{ item.weekSummary.plannedTotal }} {{ item.tracker.unit }}
            </span>
            <span v-if="item.tracker.direction === 'at_most' && item.weekSummary.zeroDays > 0" class="zero-chip">
              🌟 {{ item.weekSummary.zeroDays }} zero-{{ item.weekSummary.zeroDays === 1 ? 'day' : 'days' }}
            </span>
          </template>
          <template v-else>
            <span class="week-pace mono">
              Week: <strong>{{ item.weekSummary.winDays }}</strong> / {{ item.weekSummary.trackableDays }} completed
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
  </div>
</template>

<style scoped>
.today-view {
  display: flex;
  flex-direction: column;
  gap: var(--spacing-lg);
}

.today-hero {
  padding: 24px 28px;
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 20px;
  flex-wrap: wrap;
}

.date-kicker {
  font-size: 0.82rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  color: var(--accent-primary);
}

.today-hero h1 {
  font-size: 2rem;
  margin-top: 4px;
}

.hero-sub {
  color: var(--text-secondary);
  margin-top: 4px;
  font-size: 0.96rem;
}

.hero-sub .strong {
  color: var(--text-primary);
  font-weight: 700;
}

.hero-right {
  display: flex;
  align-items: center;
  gap: 18px;
}

.ring-wrap {
  position: relative;
  width: 60px;
  height: 60px;
  display: flex;
  align-items: center;
  justify-content: center;
}

.progress-ring {
  width: 60px;
  height: 60px;
  transform: rotate(-90deg);
}

.ring-bg {
  fill: none;
  stroke: var(--surface-hover);
  stroke-width: 3.4;
}

.ring-fill {
  fill: none;
  stroke: var(--accent-primary);
  stroke-width: 3.4;
  stroke-linecap: round;
  transition: stroke-dasharray 0.45s ease;
}

.ring-text {
  position: absolute;
  font-size: 0.78rem;
  font-weight: 700;
  color: var(--text-primary);
}

/* Onboarding Templates */
.onboarding-section {
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.onboarding-header h2 {
  font-size: 1.5rem;
}

.onboarding-header p {
  color: var(--text-secondary);
  margin-top: 4px;
}

.templates-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
  gap: 16px;
}

.onboarding-card {
  text-align: left;
  padding: 20px;
  display: flex;
  flex-direction: column;
  gap: 8px;
  border-top: 3px solid var(--tpl-accent);
  transition: transform 0.2s ease, box-shadow 0.2s ease;
}

.onboarding-card:hover {
  transform: translateY(-4px);
  box-shadow: 0 12px 24px -10px var(--tpl-accent);
}

.tpl-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.tpl-emoji {
  font-size: 1.9rem;
}

.tpl-mode-tag {
  font-size: 0.72rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  padding: 3px 9px;
  border-radius: 99px;
  background: var(--surface-subtle);
  color: var(--text-secondary);
}

.onboarding-card p {
  font-size: 0.88rem;
  color: var(--text-secondary);
  flex: 1;
}

.tpl-cta {
  font-size: 0.85rem;
  font-weight: 700;
  color: var(--tpl-accent);
  margin-top: 6px;
}

/* Today Tracker Cards */
.cards-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(330px, 1fr));
  gap: 18px;
}

.today-card {
  position: relative;
  overflow: hidden;
  padding: 20px;
  display: flex;
  flex-direction: column;
  gap: 16px;
  transition: transform 0.2s ease, border-color 0.2s ease;
}

.today-card:hover {
  border-color: var(--glass-border-strong);
}

.card-accent-bar {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  height: 4px;
  background: var(--tracker-accent, var(--accent-primary));
}

.card-top {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 10px;
}

.tracker-identity {
  display: flex;
  align-items: center;
  gap: 12px;
  cursor: pointer;
}

.tracker-emoji {
  font-size: 1.9rem;
  line-height: 1;
}

.tracker-identity h3 {
  font-size: 1.15rem;
}

.tracker-meta {
  font-size: 0.78rem;
  color: var(--text-secondary);
}

.week-link-btn {
  background: var(--surface-subtle);
  color: var(--text-secondary);
  border: 1px solid var(--border-color);
  padding: 5px 10px;
  border-radius: 99px;
  font-size: 0.78rem;
  font-weight: 600;
}

.week-link-btn:hover {
  color: var(--text-primary);
  border-color: var(--tracker-accent);
}

.card-body {
  display: flex;
  flex-direction: column;
  gap: 12px;
  flex: 1;
}

.plan-line {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  font-size: 0.86rem;
  color: var(--text-secondary);
}

.plan-line strong {
  color: var(--text-primary);
}

.status-pill {
  font-size: 0.74rem;
  font-weight: 700;
  padding: 3px 9px;
  border-radius: 99px;
  background: var(--surface-subtle);
  color: var(--text-secondary);
  white-space: nowrap;
}

.pill-on_target {
  background: rgba(16, 185, 129, 0.16);
  color: var(--accent-primary);
}

.pill-over_target {
  background: rgba(245, 158, 11, 0.18);
  color: var(--accent-warning);
}

.pill-partial {
  background: rgba(99, 102, 241, 0.16);
  color: var(--accent-secondary);
}

.counter-controls {
  display: flex;
  align-items: center;
  gap: 10px;
}

.zero-checkin-btn {
  flex: 1;
  padding: 12px 14px;
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--tracker-accent) 16%, transparent);
  border: 1px solid color-mix(in srgb, var(--tracker-accent) 45%, transparent);
  color: var(--text-primary);
  font-weight: 700;
  font-size: 0.92rem;
}

.zero-checkin-btn:hover {
  background: var(--tracker-accent);
  color: #ffffff;
}

.stepper-row {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: space-between;
  background: var(--surface-subtle);
  border: 1px solid var(--border-color);
  border-radius: var(--radius-sm);
  padding: 6px;
}

.step-btn {
  width: 40px;
  height: 40px;
  border-radius: 8px;
  background: var(--surface-solid);
  border: 1px solid var(--border-color);
  color: var(--text-primary);
  font-size: 1.25rem;
  font-weight: 700;
  display: flex;
  align-items: center;
  justify-content: center;
}

.step-btn.plus {
  background: var(--tracker-accent);
  border-color: var(--tracker-accent);
  color: #ffffff;
}

.step-btn.compact {
  width: auto;
  padding: 0 14px;
  height: 46px;
  font-size: 0.95rem;
}

.step-btn:disabled {
  opacity: 0.35;
  cursor: not-allowed;
}

.step-btn:hover:not(:disabled) {
  filter: brightness(1.1);
}

.counter-readout {
  display: flex;
  align-items: baseline;
  gap: 6px;
}

.counter-num {
  font-size: 1.65rem;
  font-weight: 800;
  color: var(--text-primary);
}

.counter-unit {
  font-size: 0.85rem;
  color: var(--text-secondary);
}

.mini-progress-track {
  height: 6px;
  background: var(--surface-subtle);
  border-radius: 99px;
  overflow: hidden;
}

.mini-progress-fill {
  height: 100%;
  background: var(--tracker-accent);
  border-radius: 99px;
  transition: width 0.35s ease;
}

.mini-progress-fill.over {
  background: var(--accent-warning);
}

.activity-title {
  font-size: 1.08rem;
  font-weight: 600;
  color: var(--text-primary);
}

.checkin-toggle-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  padding: 12px 16px;
  border-radius: var(--radius-sm);
  background: var(--surface-subtle);
  border: 1px solid var(--border-color);
  color: var(--text-primary);
  font-weight: 700;
  font-size: 0.95rem;
}

.checkin-toggle-btn:hover {
  border-color: var(--tracker-accent);
}

.checkin-toggle-btn.done {
  background: var(--tracker-accent);
  border-color: var(--tracker-accent);
  color: #ffffff;
}

.check-circle {
  width: 22px;
  height: 22px;
  border-radius: 50%;
  border: 2px solid currentColor;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 0.82rem;
}

.off-day-pill {
  padding: 14px;
  border-radius: var(--radius-sm);
  background: var(--surface-subtle);
  text-align: center;
  color: var(--text-secondary);
  font-weight: 600;
}

.card-footer {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding-top: 10px;
  border-top: 1px solid var(--border-color);
  font-size: 0.8rem;
  color: var(--text-secondary);
}

.week-pace strong {
  color: var(--text-primary);
}

.zero-chip {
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

.state-icon {
  font-size: 2.4rem;
}

/* Skeletons */
.skeleton-card {
  min-height: 210px;
}

.skel-line {
  height: 16px;
  background: var(--surface-subtle);
  border-radius: 6px;
  animation: pulse 1.4s infinite ease-in-out;
}

.skel-line.short { width: 55%; }
.skel-line.tall { height: 52px; }

@keyframes pulse {
  0%, 100% { opacity: 0.35; }
  50% { opacity: 0.7; }
}

@media (max-width: 600px) {
  .today-hero {
    padding: 18px;
  }

  .today-hero h1 {
    font-size: 1.55rem;
  }

  .cards-grid {
    grid-template-columns: 1fr;
  }
}
</style>
