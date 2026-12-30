<script setup>
import { ref, computed, onMounted, watch } from 'vue';
import { useRouter } from 'vue-router';
import {
    AlertCircle,
    ArrowRight,
    Check,
    Minus,
    Moon,
    Plus
} from 'lucide-vue-next';
import { apiFetch } from '../utils/api';
import { getLocalTodayId, formatDisplayDate } from '../utils/dateHelpers';
import { TRACKER_TEMPLATES, formatUnit, getModeLabel } from '../utils/trackerTemplates';
import { getLogBlip } from '../utils/motivationEngine';
import { invalidateMonthCache } from '../utils/statsCache';
import { useTrackers } from '../composables/useTrackers';
import { useToast } from '../composables/useToast';
import TrackerFormModal from './TrackerFormModal.vue';
import TrackerIcon from './TrackerIcon.vue';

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

const displayDate = computed(() => formatDisplayDate(todayId.value).toUpperCase());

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

        item.today = updatedDay;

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
    if (target === 0) return day.logged ? 100 : 0;
    return Math.min(100, Math.round((actual / target) * 100));
};
</script>

<template>
  <div class="today-view">
    <!-- Top Summary Strip -->
    <section class="today-header flat-card">
      <div class="header-left">
        <span class="micro-label mono">{{ displayDate }}</span>
        <h1>{{ greeting }}</h1>
      </div>

      <div class="header-right">
        <div v-if="overviewItems.length" class="daily-progress">
          <div class="progress-meta">
            <span class="micro-label">DAILY CHECK-IN</span>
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

    <!-- Error State -->
    <div v-if="error" class="state-panel flat-card">
      <AlertCircle :size="24" class="err-icon" />
      <h3>Couldn't load today's check-in</h3>
      <p>{{ error }}</p>
      <button class="btn-primary" @click="fetchToday">Retry</button>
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

          <button class="week-btn" @click="openTrackerWeek(item.tracker.id)">
            <span>Week</span>
            <ArrowRight :size="13" />
          </button>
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

.today-header h1 {
  font-size: 1.6rem;
  margin-top: 2px;
}

.header-right {
  display: flex;
  align-items: center;
  gap: var(--space-5);
  flex-wrap: wrap;
}

.daily-progress {
  min-width: 190px;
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
  grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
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
  grid-template-columns: repeat(auto-fill, minmax(330px, 1fr));
  gap: var(--space-4);
}

.today-card {
  padding: var(--space-5);
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
  border-left: 3px solid var(--tracker-accent, var(--accent-primary));
}

.card-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
}

.tracker-identity {
  display: flex;
  align-items: center;
  gap: 12px;
  background: transparent;
  text-align: left;
  padding: 0;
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

.identity-text h3 {
  font-size: 1rem;
  line-height: 1.2;
}

.week-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  background: var(--surface-raised);
  border: 1px solid var(--border-color);
  color: var(--text-secondary);
  padding: 5px 9px;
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

.tag-over_target {
  color: var(--accent-warning);
  border-color: color-mix(in srgb, var(--accent-warning) 45%, transparent);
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

  .cards-grid {
    grid-template-columns: 1fr;
  }
}
</style>
