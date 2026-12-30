<script setup>
import { computed } from 'vue';
import { Check, FileText, Minus, Moon, Pencil, Plus } from 'lucide-vue-next';
import { formatUnit } from '../utils/trackerTemplates';

const props = defineProps({
    day: { type: Object, required: true },
    tracker: {
        type: Object,
        default: () => ({
            mode: 'activity',
            direction: 'at_least',
            color: '#16c784',
            unit: 'units',
            unitSingular: 'unit',
            step: 1
        })
    },
    isToday: { type: Boolean, default: false },
    isFuture: { type: Boolean, default: false }
});

const emit = defineEmits(['toggle-complete', 'log-count', 'edit-day']);

const mode = computed(() => props.tracker?.mode || 'activity');
const direction = computed(() => props.tracker?.direction || 'at_least');
const accent = computed(() => props.tracker?.color || '#16c784');

const isOffDay = computed(() => Boolean(props.day.isOffDay));
const isCompleted = computed(() => props.day.status === 'completed');
const isOnTarget = computed(() => props.day.status === 'on_target');
const isOverTarget = computed(() => props.day.status === 'over_target');
const isSkipped = computed(() => props.day.status === 'skipped');
const isUnlogged = computed(() => props.day.status === 'unlogged');
const isWin = computed(() => isCompleted.value || isOnTarget.value);

const canLog = computed(() => !props.isFuture && !isOffDay.value);

const dateObj = computed(() => new Date(props.day.date));
const dayNumber = computed(() => dateObj.value.getUTCDate());
const dayShort = computed(() => (props.day.dayName || '').slice(0, 3).toUpperCase());

const stepSize = computed(() => Number(props.tracker?.step || 1));

const handleCardClick = () => {
    if (mode.value !== 'count' && canLog.value) {
        emit('toggle-complete', props.day.id);
    }
};

const adjustCount = (delta) => {
    if (!canLog.value) return;
    const current = props.day.logged && props.day.actualValue !== null ? Number(props.day.actualValue) : 0;
    const next = Math.max(0, Math.round((current + delta * stepSize.value) * 100) / 100);
    emit('log-count', { id: props.day.id, actualValue: next, logged: true });
};

const logZero = () => {
    if (!canLog.value) return;
    emit('log-count', { id: props.day.id, actualValue: 0, logged: true });
};

const progressPct = computed(() => {
    if (mode.value !== 'count') return 0;
    const target = Number(props.day.plannedTarget || 0);
    const actual = Number(props.day.actualValue || 0);
    if (!props.day.logged) return 0;
    if (target === 0) return 100;
    return Math.min(100, Math.round((actual / target) * 100));
});
</script>

<template>
  <div
    class="day-card flat-card"
    :class="{
      'off-day': isOffDay,
      'win': isWin,
      'over-target': isOverTarget,
      'skipped': isSkipped,
      'unlogged': isUnlogged,
      'is-today': isToday,
      'interactive': mode !== 'count' && canLog
    }"
    :style="{ '--card-accent': accent }"
    @click="handleCardClick"
  >
    <!-- Flat Top Signal Bar -->
    <div class="status-strip"></div>

    <!-- Compact Day Header -->
    <div class="day-header">
      <div class="day-id">
        <span class="weekday-short">{{ dayShort }}</span>
        <span class="day-num mono">{{ dayNumber }}</span>
      </div>

      <div class="header-actions" @click.stop>
        <span v-if="isToday" class="today-dot" title="Today">TODAY</span>
        <slot name="actions-extra">
          <button class="edit-icon-btn" @click="$emit('edit-day', day)" title="Edit day" aria-label="Edit day">
            <Pencil :size="13" />
          </button>
        </slot>
      </div>
    </div>

    <!-- Body -->
    <div class="day-body">
      <div v-if="isOffDay" class="off-state">
        <Moon :size="16" />
        <span>{{ mode === 'activity' ? 'Rest' : 'Off' }}</span>
      </div>

      <!-- COUNT MODE -->
      <div v-else-if="mode === 'count'" class="count-body" @click.stop>
        <div class="cap-label">
          <span class="micro-label">{{ direction === 'at_most' ? 'CAP' : 'GOAL' }}</span>
          <span class="mono cap-num">{{ day.plannedTarget ?? 0 }}</span>
        </div>

        <template v-if="isFuture">
          <div class="future-num mono">{{ day.plannedTarget ?? 0 }}</div>
          <span class="micro-label">
            {{ direction === 'at_most' && day.plannedTarget === 0 ? 'DRY PLAN' : (tracker.unit || 'UNITS').toUpperCase() }}
          </span>
        </template>

        <template v-else>
          <div v-if="direction === 'at_most' && !day.logged" class="quick-log">
            <button class="zero-btn" @click="logZero">
              <Check :size="13" />
              <span>Log 0</span>
            </button>
            <button class="add-btn" @click="adjustCount(1)">
              +{{ stepSize }}
            </button>
          </div>

          <div v-else class="stepper-compact">
            <button
              class="s-btn"
              :disabled="!day.logged || (day.actualValue ?? 0) <= 0"
              @click="adjustCount(-1)"
              aria-label="Decrease"
            >
              <Minus :size="13" />
            </button>
            <span class="actual-num mono">{{ day.actualValue ?? 0 }}</span>
            <button
              class="s-btn accent"
              @click="adjustCount(1)"
              aria-label="Increase"
            >
              <Plus :size="13" />
            </button>
          </div>

          <div class="bar-track">
            <div
              class="bar-fill"
              :class="{ over: isOverTarget }"
              :style="{ width: progressPct + '%' }"
            ></div>
          </div>
        </template>
      </div>

      <!-- ACTIVITY MODE -->
      <div v-else-if="mode === 'activity'" class="activity-body">
        <div class="activity-check" :class="{ checked: isCompleted }">
          <Check v-if="isCompleted" :size="15" :stroke-width="2.8" />
        </div>
        <h3 class="activity-label" :class="{ done: isCompleted }">
          {{ day.plannedActivity || 'Unplanned' }}
        </h3>
      </div>

      <!-- BINARY MODE -->
      <div v-else class="binary-body">
        <div class="binary-check" :class="{ checked: isCompleted }">
          <Check v-if="isCompleted" :size="18" :stroke-width="2.8" />
        </div>
        <span class="micro-label">
          {{ isCompleted ? 'DONE' : (isFuture ? 'SCHEDULED' : 'CHECK IN') }}
        </span>
      </div>

      <!-- Extras -->
      <div v-if="day.extras && day.extras.length > 0" class="extras-list">
        <span v-for="(extra, idx) in day.extras" :key="idx" class="extra-tag">
          +{{ extra }}
        </span>
      </div>
    </div>

    <!-- Footer Status -->
    <div class="day-footer">
      <span class="status-label" :class="`st-${day.status}`">
        <template v-if="isOnTarget && direction === 'at_most' && day.actualValue === 0">DRY DAY</template>
        <template v-else-if="isOnTarget">ON TARGET</template>
        <template v-else-if="isCompleted">DONE</template>
        <template v-else-if="isOverTarget">+{{ Math.round((day.actualValue - day.plannedTarget) * 100) / 100 }} OVER</template>
        <template v-else-if="day.status === 'partial'">PARTIAL</template>
        <template v-else-if="isUnlogged">LOG DAY</template>
        <template v-else-if="isSkipped">MISSED</template>
        <template v-else-if="isOffDay">{{ mode === 'activity' ? 'REST' : 'OFF' }}</template>
        <template v-else>PLANNED</template>
      </span>

      <span v-if="day.note" class="note-dot" :title="day.note">
        <FileText :size="12" />
      </span>
    </div>
  </div>
</template>

<style scoped>
.day-card {
  display: flex;
  flex-direction: column;
  position: relative;
  overflow: hidden;
  min-height: 205px;
  user-select: none;
}

.day-card.interactive {
  cursor: pointer;
}

.day-card.interactive:hover {
  border-color: var(--border-strong);
  background: var(--surface-raised);
}

.day-card.is-today {
  border-color: var(--card-accent);
}

.day-card.off-day {
  opacity: 0.65;
}

.status-strip {
  height: 3px;
  width: 100%;
  background: var(--border-color);
}

.day-card.win .status-strip {
  background: var(--card-accent);
}

.day-card.over-target .status-strip {
  background: var(--accent-warning);
}

.day-card.skipped .status-strip {
  background: var(--accent-danger);
}

.day-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 10px 12px 8px;
  border-bottom: 1px solid var(--border-color);
}

.day-id {
  display: flex;
  align-items: baseline;
  gap: 6px;
}

.weekday-short {
  font-size: 0.72rem;
  font-weight: 700;
  letter-spacing: 0.08em;
  color: var(--text-muted);
}

.day-num {
  font-size: 1.1rem;
  font-weight: 700;
  color: var(--text-primary);
}

.day-card.win .day-num {
  color: var(--card-accent);
}

.day-card.over-target .day-num {
  color: var(--accent-warning);
}

.header-actions {
  display: flex;
  align-items: center;
  gap: 5px;
}

.today-dot {
  font-size: 0.6rem;
  font-weight: 800;
  letter-spacing: 0.06em;
  padding: 2px 5px;
  border-radius: 3px;
  background: var(--card-accent);
  color: #090b0d;
}

.edit-icon-btn {
  width: 24px;
  height: 24px;
  border-radius: var(--radius-xs);
  background: transparent;
  color: var(--text-muted);
  display: flex;
  align-items: center;
  justify-content: center;
}

.edit-icon-btn:hover {
  background: var(--surface-hover);
  color: var(--text-primary);
}

.day-body {
  padding: 14px 12px;
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  text-align: center;
}

.off-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  color: var(--text-muted);
  font-size: 0.82rem;
  font-weight: 600;
}

/* Count */
.count-body {
  width: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
}

.cap-label {
  display: flex;
  align-items: center;
  gap: 6px;
}

.cap-num {
  font-size: 0.82rem;
  font-weight: 700;
  color: var(--text-secondary);
}

.future-num {
  font-size: 1.7rem;
  font-weight: 700;
  color: var(--text-muted);
  line-height: 1;
}

.quick-log {
  width: 100%;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.zero-btn {
  width: 100%;
  height: 32px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  border-radius: var(--radius-xs);
  background: var(--surface-raised);
  border: 1px solid color-mix(in srgb, var(--card-accent) 55%, var(--border-color));
  color: var(--text-primary);
  font-size: 0.78rem;
  font-weight: 700;
}

.zero-btn:hover {
  background: var(--card-accent);
  border-color: var(--card-accent);
  color: #090b0d;
}

.add-btn {
  width: 100%;
  height: 28px;
  border-radius: var(--radius-xs);
  background: var(--surface-subtle);
  border: 1px solid var(--border-color);
  color: var(--text-secondary);
  font-size: 0.76rem;
  font-weight: 700;
}

.add-btn:hover {
  color: var(--text-primary);
  border-color: var(--border-strong);
}

.stepper-compact {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  background: var(--surface-input);
  border: 1px solid var(--border-color);
  border-radius: var(--radius-xs);
  padding: 3px;
}

.s-btn {
  width: 26px;
  height: 26px;
  border-radius: 3px;
  background: var(--surface-raised);
  color: var(--text-primary);
  display: flex;
  align-items: center;
  justify-content: center;
}

.s-btn.accent {
  background: var(--card-accent);
  color: #090b0d;
}

.s-btn:disabled {
  opacity: 0.3;
  cursor: not-allowed;
}

.actual-num {
  font-size: 1.25rem;
  font-weight: 700;
  color: var(--text-primary);
}

.bar-track {
  width: 100%;
  height: 3px;
  background: var(--surface-hover);
  border-radius: 2px;
  overflow: hidden;
}

.bar-fill {
  height: 100%;
  background: var(--card-accent);
}

.bar-fill.over {
  background: var(--accent-warning);
}

/* Activity & Binary */
.activity-body,
.binary-body {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
}

.activity-check,
.binary-check {
  width: 30px;
  height: 30px;
  border-radius: var(--radius-sm);
  border: 1.5px solid var(--border-strong);
  background: var(--surface-raised);
  color: transparent;
  display: flex;
  align-items: center;
  justify-content: center;
}

.binary-check {
  width: 38px;
  height: 38px;
}

.activity-check.checked,
.binary-check.checked {
  background: var(--card-accent);
  border-color: var(--card-accent);
  color: #090b0d;
}

.activity-label {
  font-size: 0.92rem;
  font-weight: 600;
  line-height: 1.3;
  word-break: break-word;
}

.activity-label.done {
  color: var(--text-secondary);
}

.extras-list {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 4px;
}

.extra-tag {
  font-size: 0.68rem;
  font-weight: 600;
  padding: 2px 6px;
  border-radius: 3px;
  background: var(--surface-raised);
  border: 1px solid var(--border-color);
  color: var(--text-secondary);
}

.day-footer {
  padding: 8px 12px;
  border-top: 1px solid var(--border-color);
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.status-label {
  font-size: 0.66rem;
  font-weight: 700;
  letter-spacing: 0.08em;
  color: var(--text-muted);
}

.st-completed,
.st-on_target {
  color: var(--card-accent);
}

.st-over_target,
.st-unlogged {
  color: var(--accent-warning);
}

.st-skipped {
  color: var(--accent-danger);
}

.note-dot {
  color: var(--text-muted);
  display: flex;
}
</style>
