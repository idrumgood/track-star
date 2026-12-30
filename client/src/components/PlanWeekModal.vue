<script setup>
import { ref, watch, computed } from 'vue';
import { apiFetch } from '../utils/api';
import { getLocalTodayId } from '../utils/dateHelpers';
import { formatUnit } from '../utils/trackerTemplates';

const props = defineProps({
    isOpen: Boolean,
    tracker: Object,
    weekDays: { type: Array, default: () => [] }
});

const emit = defineEmits(['close', 'save-week']);

const draftDays = ref([]);
const isCopying = ref(false);
const helperMessage = ref('');

watch(
    () => [props.isOpen, props.weekDays],
    ([open, days]) => {
        if (!open || !days?.length) return;
        helperMessage.value = '';
        draftDays.value = days.map(d => ({
            id: d.id,
            dayName: d.dayName,
            date: d.date,
            isOffDay: Boolean(d.isOffDay),
            plannedTarget: Number(d.plannedTarget ?? 0),
            plannedActivity: d.plannedActivity || ''
        }));
    },
    { immediate: true }
);

const weeklyTotal = computed(() => {
    if (props.tracker?.mode !== 'count') return 0;
    const sum = draftDays.value.reduce((acc, d) => {
        if (d.isOffDay) return acc;
        return acc + Number(d.plannedTarget || 0);
    }, 0);
    return Math.round(sum * 100) / 100;
});

const zeroDaysCount = computed(() => {
    if (props.tracker?.mode !== 'count') return 0;
    return draftDays.value.filter(d => !d.isOffDay && Number(d.plannedTarget || 0) === 0).length;
});

const applyDefaultPlan = () => {
    if (!props.tracker?.defaultPlan) return;
    draftDays.value = draftDays.value.map(d => {
        const wd = String(new Date(`${d.id}T12:00:00Z`).getUTCDay());
        const slot = props.tracker.defaultPlan[wd];
        if (!slot) return d;
        return {
            ...d,
            isOffDay: Boolean(slot.isOffDay),
            plannedTarget: props.tracker.mode === 'count' ? Number(slot.target ?? 0) : null,
            plannedActivity: props.tracker.mode === 'activity' ? (slot.label || '') : ''
        };
    });
    helperMessage.value = 'Applied your default weekly schedule.';
};

const copyLastWeek = async () => {
    if (!props.tracker || !draftDays.value.length) return;
    isCopying.value = true;
    helperMessage.value = '';
    try {
        const firstDate = new Date(`${draftDays.value[0].id}T12:00:00Z`);
        firstDate.setUTCDate(firstDate.getUTCDate() - 7);
        const res = await apiFetch(
            `/api/trackers/${props.tracker.id}/week?date=${firstDate.toISOString()}&today=${getLocalTodayId()}`
        );
        if (res.ok) {
            const prevWeek = await res.json();
            draftDays.value = draftDays.value.map((d, idx) => {
                const prev = prevWeek[idx];
                if (!prev) return d;
                return {
                    ...d,
                    isOffDay: Boolean(prev.isOffDay),
                    plannedTarget: props.tracker.mode === 'count' ? Number(prev.plannedTarget ?? 0) : null,
                    plannedActivity: props.tracker.mode === 'activity' ? (prev.plannedActivity || '') : ''
                };
            });
            helperMessage.value = 'Copied last week’s plan!';
        }
    } catch (e) {
        console.error('Failed to copy last week:', e);
    } finally {
        isCopying.value = false;
    }
};

const stepDownHighestDay = () => {
    if (props.tracker?.mode !== 'count') return;
    const step = Number(props.tracker.step || 1);
    let maxIdx = -1;
    let maxVal = 0;
    draftDays.value.forEach((d, i) => {
        if (!d.isOffDay && Number(d.plannedTarget) > maxVal) {
            maxVal = Number(d.plannedTarget);
            maxIdx = i;
        }
    });
    if (maxIdx !== -1) {
        const nextVal = Math.max(0, Math.round((maxVal - step) * 100) / 100);
        draftDays.value[maxIdx].plannedTarget = nextVal;
        helperMessage.value = `Trimmed ${draftDays.value[maxIdx].dayName} by ${step} — nice steady step down!`;
    } else {
        helperMessage.value = 'Already at 0 across the whole week!';
    }
};

const handleSave = () => {
    const payload = draftDays.value.map(d => {
        const out = { id: d.id, isOffDay: d.isOffDay };
        if (props.tracker.mode === 'count') {
            out.plannedTarget = Math.max(0, Number(d.plannedTarget) || 0);
        } else if (props.tracker.mode === 'activity') {
            out.plannedActivity = d.plannedActivity.trim();
        }
        return out;
    });
    emit('save-week', payload);
    emit('close');
};
</script>

<template>
  <div v-if="isOpen && tracker" class="modal-backdrop" @click.self="$emit('close')">
    <div class="modal glass-panel" :style="{ '--plan-accent': tracker.color }">
      <div class="modal-header">
        <div>
          <h2>Plan Your Week — {{ tracker.icon }} {{ tracker.name }}</h2>
          <p class="header-sub">
            <template v-if="tracker.mode === 'count'">
              Weekly total: <strong class="mono">{{ weeklyTotal }} {{ formatUnit(weeklyTotal, tracker) }}</strong>
              <template v-if="tracker.direction === 'at_most'"> • {{ zeroDaysCount }} zero-{{ zeroDaysCount === 1 ? 'day' : 'days' }}</template>
            </template>
            <template v-else>
              Set your schedule for all 7 days at once.
            </template>
          </p>
        </div>
        <button class="close-btn" @click="$emit('close')" aria-label="Close">×</button>
      </div>

      <div class="modal-body">
        <!-- Quick Actions -->
        <div class="quick-actions">
          <button type="button" class="quick-btn" @click="applyDefaultPlan">
            ↻ Use Default Schedule
          </button>
          <button type="button" class="quick-btn" :disabled="isCopying" @click="copyLastWeek">
            {{ isCopying ? 'Copying...' : '📋 Copy Last Week' }}
          </button>
          <button
            v-if="tracker.mode === 'count' && tracker.direction === 'at_most'"
            type="button"
            class="quick-btn highlight"
            @click="stepDownHighestDay"
          >
            📉 Step Down (-{{ tracker.step || 1 }})
          </button>
        </div>

        <p v-if="helperMessage" class="helper-msg">{{ helperMessage }}</p>

        <!-- 7-Day Planner Rows -->
        <div class="days-list">
          <div v-for="d in draftDays" :key="d.id" class="plan-row" :class="{ off: d.isOffDay }">
            <div class="row-day">
              <strong>{{ d.dayName }}</strong>
              <span class="mono">{{ d.id.slice(5) }}</span>
            </div>

            <div class="row-input">
              <template v-if="tracker.mode === 'count'">
                <div class="mini-stepper">
                  <button
                    type="button"
                    class="s-btn"
                    :disabled="d.isOffDay || d.plannedTarget <= 0"
                    @click="d.plannedTarget = Math.max(0, Math.round((d.plannedTarget - (tracker.step || 1)) * 100) / 100)"
                  >
                    −
                  </button>
                  <input
                    v-model.number="d.plannedTarget"
                    type="number"
                    min="0"
                    :step="tracker.step || 1"
                    :disabled="d.isOffDay"
                    class="num-input mono"
                  />
                  <button
                    type="button"
                    class="s-btn"
                    :disabled="d.isOffDay"
                    @click="d.plannedTarget = Math.round((Number(d.plannedTarget || 0) + (tracker.step || 1)) * 100) / 100"
                  >
                    +
                  </button>
                  <span class="unit-lbl">{{ formatUnit(d.plannedTarget, tracker) }}</span>
                </div>
              </template>

              <template v-else-if="tracker.mode === 'activity'">
                <input
                  v-model="d.plannedActivity"
                  type="text"
                  :disabled="d.isOffDay"
                  placeholder="Planned activity..."
                  class="text-input"
                />
              </template>

              <template v-else>
                <span class="binary-lbl">{{ d.isOffDay ? 'Scheduled Off Day' : 'Active Habit Day' }}</span>
              </template>
            </div>

            <label class="row-off">
              <input type="checkbox" v-model="d.isOffDay" />
              <span>{{ tracker.mode === 'activity' ? 'Rest' : 'Off' }}</span>
            </label>
          </div>
        </div>
      </div>

      <div class="modal-footer">
        <button class="btn-secondary" @click="$emit('close')">Cancel</button>
        <button class="btn-primary" :style="{ backgroundColor: tracker.color }" @click="handleSave">
          Save Weekly Plan
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.modal-backdrop {
  position: fixed;
  inset: 0;
  background: rgba(9, 14, 26, 0.72);
  backdrop-filter: blur(8px);
  display: flex;
  justify-content: center;
  align-items: center;
  padding: 16px;
  z-index: 1450;
}

.modal {
  width: 100%;
  max-width: 580px;
  max-height: 90vh;
  display: flex;
  flex-direction: column;
  background: var(--surface-solid);
  border: 1px solid var(--glass-border-strong);
  overflow: hidden;
}

.modal-header {
  padding: 18px 22px;
  border-bottom: 1px solid var(--border-color);
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
}

.modal-header h2 {
  font-size: 1.25rem;
}

.header-sub {
  font-size: 0.88rem;
  color: var(--text-secondary);
  margin-top: 3px;
}

.header-sub strong {
  color: var(--plan-accent);
}

.close-btn {
  width: 32px;
  height: 32px;
  border-radius: 50%;
  background: var(--surface-subtle);
  color: var(--text-secondary);
  font-size: 1.3rem;
}

.modal-body {
  padding: 18px 22px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.quick-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.quick-btn {
  background: var(--surface-subtle);
  border: 1px solid var(--border-color);
  color: var(--text-primary);
  padding: 7px 12px;
  border-radius: 99px;
  font-size: 0.8rem;
  font-weight: 600;
}

.quick-btn:hover:not(:disabled) {
  border-color: var(--plan-accent);
  background: var(--surface-hover);
}

.quick-btn.highlight {
  border-color: color-mix(in srgb, var(--plan-accent) 50%, transparent);
  color: var(--plan-accent);
}

.helper-msg {
  font-size: 0.82rem;
  color: var(--accent-primary);
  font-weight: 600;
}

.days-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.plan-row {
  display: grid;
  grid-template-columns: 110px 1fr auto;
  align-items: center;
  gap: 12px;
  padding: 10px 12px;
  border-radius: var(--radius-sm);
  background: var(--surface-subtle);
  border: 1px solid var(--border-color);
}

.plan-row.off {
  opacity: 0.55;
}

.row-day {
  display: flex;
  flex-direction: column;
}

.row-day strong {
  font-size: 0.9rem;
}

.row-day span {
  font-size: 0.74rem;
  color: var(--text-muted);
}

.mini-stepper {
  display: flex;
  align-items: center;
  gap: 6px;
}

.s-btn {
  width: 30px;
  height: 30px;
  border-radius: 6px;
  background: var(--surface-solid);
  border: 1px solid var(--border-color);
  color: var(--text-primary);
  font-weight: 700;
}

.num-input {
  width: 68px;
  text-align: center;
  padding: 6px;
  background: var(--surface-input);
  border: 1px solid var(--border-color);
  border-radius: 6px;
  color: var(--text-primary);
  font-weight: 700;
}

.unit-lbl {
  font-size: 0.8rem;
  color: var(--text-secondary);
}

.text-input {
  width: 100%;
  padding: 7px 10px;
  background: var(--surface-input);
  border: 1px solid var(--border-color);
  border-radius: 6px;
  color: var(--text-primary);
  font-family: inherit;
}

.binary-lbl {
  font-size: 0.85rem;
  color: var(--text-secondary);
}

.row-off {
  display: flex;
  align-items: center;
  gap: 5px;
  font-size: 0.8rem;
  color: var(--text-secondary);
  cursor: pointer;
}

.modal-footer {
  padding: 16px 22px;
  border-top: 1px solid var(--border-color);
  display: flex;
  justify-content: flex-end;
  gap: 10px;
}

@media (max-width: 540px) {
  .plan-row {
    grid-template-columns: 1fr auto;
  }

  .row-input {
    grid-column: 1 / -1;
  }
}
</style>
