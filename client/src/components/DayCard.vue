<script setup>
import { computed } from 'vue';
import { formatUnit } from '../utils/trackerTemplates';

const props = defineProps({
    day: { type: Object, required: true },
    tracker: {
        type: Object,
        default: () => ({
            mode: 'activity',
            direction: 'at_least',
            color: '#10b981',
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
const accent = computed(() => props.tracker?.color || '#10b981');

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
const monthShort = computed(() => dateObj.value.toLocaleString('en-US', { month: 'short', timeZone: 'UTC' }));
const dayNameFull = computed(() => props.day.dayName);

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
    class="calendar-card"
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
    <!-- Top Binder Rings -->
    <div class="binder-rings">
      <span class="ring" v-for="n in 3" :key="n"></span>
    </div>

    <!-- Header Strip -->
    <div class="calendar-header">
      <div class="header-top-row">
        <span class="month-label">{{ monthShort }}</span>
        <span v-if="isToday" class="today-badge">TODAY</span>
      </div>
      <span class="day-label mono">{{ dayNumber }}</span>
      <span class="weekday-label">{{ dayNameFull }}</span>
    </div>

    <!-- Main Body -->
    <div class="calendar-body">
      <div v-if="isOffDay" class="rest-indicator">
        <span class="rest-icon">{{ mode === 'activity' ? '💤' : '😌' }}</span>
        <span>{{ mode === 'activity' ? 'Rest Day' : 'Off Day' }}</span>
      </div>

      <!-- COUNT MODE -->
      <div v-else-if="mode === 'count'" class="count-body" @click.stop>
        <div class="target-caption">
          {{ direction === 'at_most' ? 'Plan:' : 'Goal:' }}
          <strong class="mono">
            {{ day.plannedTarget ?? 0 }} {{ formatUnit(day.plannedTarget ?? 0, tracker) }}
          </strong>
        </div>

        <template v-if="isFuture">
          <div class="future-target-display mono">
            {{ day.plannedTarget ?? 0 }}
          </div>
          <span class="future-sub">
            {{ direction === 'at_most' && day.plannedTarget === 0 ? 'Planned Dry Day' : `Planned ${tracker.unit}` }}
          </span>
        </template>

        <template v-else>
          <!-- Unlogged at_most day: quick zero check-in + plus -->
          <div v-if="direction === 'at_most' && !day.logged" class="quick-log-stack">
            <button class="zero-btn" @click="logZero">
              ✓ Log 0 {{ tracker.unit }}
            </button>
            <button class="plus-small-btn" @click="adjustCount(1)">
              +{{ stepSize }} {{ formatUnit(stepSize, tracker) }}
            </button>
          </div>

          <!-- Logged OR at_least stepper -->
          <div v-else class="card-stepper">
            <button
              class="card-step-btn"
              :disabled="!day.logged || (day.actualValue ?? 0) <= 0"
              @click="adjustCount(-1)"
              aria-label="Decrease"
            >
              −
            </button>
            <div class="card-count-val">
              <span class="mono">{{ day.actualValue ?? 0 }}</span>
              <small>{{ formatUnit(day.actualValue ?? 0, tracker) }}</small>
            </div>
            <button
              class="card-step-btn accent"
              @click="adjustCount(1)"
              aria-label="Increase"
            >
              +
            </button>
          </div>

          <div class="card-progress-bar">
            <div
              class="card-progress-fill"
              :class="{ over: isOverTarget }"
              :style="{ width: progressPct + '%' }"
            ></div>
          </div>
        </template>
      </div>

      <!-- ACTIVITY MODE -->
      <div v-else-if="mode === 'activity'" class="plan-content">
        <h3 :class="{ strike: isCompleted }">
          {{ day.plannedActivity || 'Tap Edit to Plan' }}
        </h3>
      </div>

      <!-- BINARY MODE -->
      <div v-else class="binary-content">
        <span class="binary-icon">{{ tracker.icon }}</span>
        <span class="binary-hint">
          {{ isCompleted ? 'Done!' : (isFuture ? 'Scheduled' : 'Tap to complete') }}
        </span>
      </div>

      <!-- Extras chips (activity mode or any extras present) -->
      <div v-if="day.extras && day.extras.length > 0" class="extras-grid">
        <span v-for="(extra, idx) in day.extras" :key="idx" class="extra-chip">
          + {{ extra }}
        </span>
      </div>

      <!-- Note preview -->
      <div v-if="day.note" class="note-preview" :title="day.note">
        📝 {{ day.note }}
      </div>

      <!-- Footer -->
      <div class="card-footer">
        <div class="status-text" :class="`st-${day.status}`">
          <template v-if="isOnTarget && direction === 'at_most' && day.actualValue === 0">Zero Day 🌟</template>
          <template v-else-if="isOnTarget">On Target ✓</template>
          <template v-else-if="isCompleted">Completed ✓</template>
          <template v-else-if="isOverTarget">
            +{{ Math.round((day.actualValue - day.plannedTarget) * 100) / 100 }} Over
          </template>
          <template v-else-if="day.status === 'partial'">In Progress</template>
          <template v-else-if="isUnlogged">Check In</template>
          <template v-else-if="isSkipped">Skipped</template>
        </div>

        <div class="actions-area" @click.stop>
          <slot name="actions-extra">
            <button class="edit-mini-btn" @click="$emit('edit-day', day)">✎ Edit</button>
          </slot>
        </div>
      </div>
    </div>

    <!-- Stamp Overlay for activity/binary completion -->
    <div v-if="mode !== 'count' && isCompleted" class="stamp-overlay">
      DONE
    </div>
  </div>
</template>

<style scoped>
.calendar-card {
  background: var(--surface-card);
  border-radius: var(--radius-md);
  box-shadow: var(--shadow-md);
  overflow: hidden;
  display: flex;
  flex-direction: column;
  position: relative;
  transition: transform 0.22s ease, box-shadow 0.22s ease, border-color 0.22s ease;
  border: 1px solid var(--border-color);
  min-height: 235px;
  width: 100%;
  user-select: none;
}

.calendar-card.is-today {
  border-color: var(--card-accent);
  box-shadow: 0 0 0 1px var(--card-accent), var(--shadow-md);
}

.calendar-card.interactive {
  cursor: pointer;
}

.calendar-card.interactive:hover {
  transform: translateY(-4px);
  border-color: var(--card-accent);
}

.calendar-card.win {
  border-color: var(--card-accent);
}

.calendar-card.over-target {
  border-color: var(--accent-warning);
}

.calendar-card.skipped {
  border-color: rgba(244, 63, 94, 0.55);
}

.calendar-card.off-day {
  opacity: 0.72;
}

/* Binder Rings */
.binder-rings {
  position: absolute;
  top: -6px;
  left: 0;
  width: 100%;
  display: flex;
  justify-content: space-evenly;
  z-index: 5;
  pointer-events: none;
}

.ring {
  width: 12px;
  height: 12px;
  background: var(--ring-bg);
  border-radius: 6px;
  border: 2px solid var(--ring-border);
}

/* Header */
.calendar-header {
  background: var(--bg-secondary);
  padding: 14px 10px 10px;
  text-align: center;
  border-bottom: 2px dashed var(--border-color);
  display: flex;
  flex-direction: column;
  align-items: center;
}

.header-top-row {
  display: flex;
  align-items: center;
  gap: 6px;
}

.month-label {
  font-size: 0.74rem;
  text-transform: uppercase;
  letter-spacing: 0.1em;
  color: var(--text-muted);
  font-weight: 700;
}

.today-badge {
  font-size: 0.62rem;
  font-weight: 800;
  letter-spacing: 0.06em;
  padding: 1px 6px;
  border-radius: 99px;
  background: var(--card-accent);
  color: #ffffff;
}

.day-label {
  font-size: 2.6rem;
  font-weight: 800;
  line-height: 1.05;
  color: var(--text-primary);
  margin: 2px 0;
}

.calendar-card.win .day-label {
  color: var(--card-accent);
}

.calendar-card.over-target .day-label {
  color: var(--accent-warning);
}

.calendar-card.skipped .day-label {
  color: var(--accent-danger);
}

.weekday-label {
  font-size: 0.8rem;
  color: var(--text-secondary);
  font-weight: 600;
  letter-spacing: 0.06em;
  text-transform: uppercase;
}

/* Body */
.calendar-body {
  padding: 14px;
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
  gap: 10px;
}

.count-body {
  width: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
}

.target-caption {
  font-size: 0.8rem;
  color: var(--text-secondary);
}

.target-caption strong {
  color: var(--text-primary);
}

.future-target-display {
  font-size: 2rem;
  font-weight: 800;
  color: var(--text-muted);
}

.future-sub {
  font-size: 0.78rem;
  color: var(--text-muted);
}

.quick-log-stack {
  display: flex;
  flex-direction: column;
  gap: 6px;
  width: 100%;
}

.zero-btn {
  width: 100%;
  padding: 8px 10px;
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--card-accent) 18%, transparent);
  border: 1px solid color-mix(in srgb, var(--card-accent) 45%, transparent);
  color: var(--text-primary);
  font-weight: 700;
  font-size: 0.85rem;
}

.zero-btn:hover {
  background: var(--card-accent);
  color: #ffffff;
}

.plus-small-btn {
  width: 100%;
  padding: 6px 10px;
  border-radius: var(--radius-sm);
  background: var(--surface-subtle);
  border: 1px solid var(--border-color);
  color: var(--text-secondary);
  font-weight: 600;
  font-size: 0.8rem;
}

.plus-small-btn:hover {
  color: var(--text-primary);
  border-color: var(--card-accent);
}

.card-stepper {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  background: var(--surface-subtle);
  border: 1px solid var(--border-color);
  border-radius: var(--radius-sm);
  padding: 4px;
}

.card-step-btn {
  width: 34px;
  height: 34px;
  border-radius: 7px;
  background: var(--surface-solid);
  border: 1px solid var(--border-color);
  color: var(--text-primary);
  font-size: 1.1rem;
  font-weight: 700;
}

.card-step-btn.accent {
  background: var(--card-accent);
  border-color: var(--card-accent);
  color: #ffffff;
}

.card-step-btn:disabled {
  opacity: 0.35;
  cursor: not-allowed;
}

.card-count-val {
  display: flex;
  flex-direction: column;
  align-items: center;
  line-height: 1.1;
}

.card-count-val span {
  font-size: 1.4rem;
  font-weight: 800;
}

.card-count-val small {
  font-size: 0.7rem;
  color: var(--text-muted);
}

.card-progress-bar {
  width: 100%;
  height: 5px;
  border-radius: 99px;
  background: var(--surface-subtle);
  overflow: hidden;
}

.card-progress-fill {
  height: 100%;
  background: var(--card-accent);
  transition: width 0.3s ease;
}

.card-progress-fill.over {
  background: var(--accent-warning);
}

.plan-content h3 {
  font-size: 1.18rem;
  font-weight: 600;
  word-break: break-word;
}

.plan-content h3.strike {
  text-decoration: line-through;
  opacity: 0.55;
}

.binary-content {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
}

.binary-icon {
  font-size: 2rem;
}

.binary-hint {
  font-size: 0.82rem;
  color: var(--text-secondary);
}

.extras-grid {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 5px;
}

.extra-chip {
  font-size: 0.74rem;
  background: var(--surface-subtle);
  color: var(--accent-secondary);
  padding: 2px 8px;
  border-radius: 99px;
  border: 1px solid var(--border-color);
  font-weight: 600;
}

.note-preview {
  font-size: 0.75rem;
  color: var(--text-secondary);
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.rest-indicator {
  color: var(--text-muted);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  font-weight: 600;
}

.rest-icon {
  font-size: 1.8rem;
}

.card-footer {
  margin-top: auto;
  width: 100%;
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding-top: 8px;
  border-top: 1px solid var(--border-color);
  min-height: 36px;
}

.status-text {
  font-size: 0.76rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.04em;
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

.edit-mini-btn {
  background: var(--surface-subtle);
  color: var(--text-secondary);
  border: 1px solid var(--border-color);
  padding: 4px 9px;
  border-radius: 6px;
  font-size: 0.76rem;
  font-weight: 600;
}

.edit-mini-btn:hover {
  color: var(--text-primary);
  border-color: var(--card-accent);
}

.stamp-overlay {
  position: absolute;
  top: 52%;
  left: 50%;
  transform: translate(-50%, -50%) rotate(-14deg);
  border: 3px solid var(--card-accent);
  color: var(--card-accent);
  font-size: 1.7rem;
  font-weight: 900;
  padding: 6px 16px;
  border-radius: 10px;
  opacity: 0.25;
  pointer-events: none;
  text-transform: uppercase;
}
</style>
