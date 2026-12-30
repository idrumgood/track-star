<script setup>
import { ref, watch, computed } from 'vue';
import { Copy, Minus, Plus, RotateCcw, TrendingDown, X } from 'lucide-vue-next';
import TrackerIcon from './TrackerIcon.vue';
import { apiFetch } from '../utils/api';
import { getLocalTodayId } from '../utils/dateHelpers';
import { formatUnit } from '../utils/trackerTemplates';
import { useBodyScrollLock } from '../composables/useBodyScrollLock';

const props = defineProps({
    isOpen: Boolean,
    tracker: Object,
    weekDays: { type: Array, default: () => [] }
});

const emit = defineEmits(['close', 'save-week']);

useBodyScrollLock(() => props.isOpen);

const draftDays = ref([]);
const isCopying = ref(false);
const helperMessage = ref('');
const focusedRowId = ref(null);

const getRowSuggestions = (day) => {
    const list = props.tracker?.suggestions || [];
    if (!list.length) return [];
    const current = (day.plannedActivity || '').trim().toLowerCase();
    if (!current || list.some(s => s.toLowerCase() === current)) {
        return list;
    }
    const filtered = list.filter(s => s.toLowerCase().includes(current));
    return filtered.length ? filtered : list;
};

const pickRowSuggestion = (day, name) => {
    day.plannedActivity = name;
    focusedRowId.value = null;
};

const handleRowBlur = (id) => {
    setTimeout(() => {
        if (focusedRowId.value === id) focusedRowId.value = null;
    }, 160);
};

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
    helperMessage.value = 'Applied default schedule.';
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
            helperMessage.value = 'Copied last week’s plan.';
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
        helperMessage.value = `Trimmed ${draftDays.value[maxIdx].dayName} by ${step}.`;
    } else {
        helperMessage.value = 'Already at 0 across the week.';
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
    <div class="modal flat-card" :style="{ '--plan-accent': tracker.color }">
      <div class="modal-header">
        <div class="title-row">
          <span class="icon-badge">
            <TrackerIcon :name="tracker.icon" :size="18" />
          </span>
          <div>
            <h2>Plan Week · {{ tracker.name }}</h2>
            <p class="header-sub mono">
              <template v-if="tracker.mode === 'count'">
                TOTAL <strong>{{ weeklyTotal }} {{ formatUnit(weeklyTotal, tracker) }}</strong>
                <template v-if="tracker.direction === 'at_most'"> · {{ zeroDaysCount }} DRY</template>
              </template>
              <template v-else>SET 7-DAY SCHEDULE</template>
            </p>
          </div>
        </div>
        <button class="close-btn" @click="$emit('close')" aria-label="Close">
          <X :size="16" />
        </button>
      </div>

      <div class="modal-body">
        <div class="quick-actions">
          <button type="button" class="btn-secondary quick-btn" @click="applyDefaultPlan">
            <RotateCcw :size="13" /> Default
          </button>
          <button type="button" class="btn-secondary quick-btn" :disabled="isCopying" @click="copyLastWeek">
            <Copy :size="13" /> {{ isCopying ? 'Copying...' : 'Copy Last Week' }}
          </button>
          <button
            v-if="tracker.mode === 'count' && tracker.direction === 'at_most'"
            type="button"
            class="btn-secondary quick-btn highlight"
            @click="stepDownHighestDay"
          >
            <TrendingDown :size="13" /> Step Down (-{{ tracker.step || 1 }})
          </button>
        </div>

        <p v-if="helperMessage" class="helper-msg">{{ helperMessage }}</p>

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
                    <Minus :size="13" />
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
                    <Plus :size="13" />
                  </button>
                  <span class="unit-lbl">{{ formatUnit(d.plannedTarget, tracker) }}</span>
                </div>
              </template>

              <template v-else-if="tracker.mode === 'activity'">
                <div class="activity-input-wrap">
                  <input
                    v-model="d.plannedActivity"
                    type="text"
                    :disabled="d.isOffDay"
                    placeholder="Planned session..."
                    class="text-input"
                    @focus="focusedRowId = d.id"
                    @blur="handleRowBlur(d.id)"
                  />
                  <div
                    v-if="focusedRowId === d.id && !d.isOffDay && getRowSuggestions(d).length"
                    class="plan-suggestions-menu"
                  >
                    <button
                      v-for="name in getRowSuggestions(d)"
                      :key="name"
                      type="button"
                      class="plan-suggestion-option"
                      :class="{ selected: d.plannedActivity === name }"
                      @pointerdown.prevent="pickRowSuggestion(d, name)"
                    >
                      {{ name }}
                    </button>
                  </div>
                </div>
              </template>

              <template v-else>
                <span class="binary-lbl">{{ d.isOffDay ? 'Off Day' : 'Active' }}</span>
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
        <button class="btn-primary save-accent" :style="{ backgroundColor: tracker.color }" @click="handleSave">
          Save Plan
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.modal-backdrop {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.72);
  display: flex;
  justify-content: center;
  align-items: center;
  padding: 16px;
  z-index: 1450;
  overscroll-behavior: contain;
  touch-action: none;
}

.modal {
  width: 100%;
  max-width: 560px;
  max-height: 90vh;
  max-height: 90dvh;
  display: flex;
  flex-direction: column;
  background: var(--surface-card);
  border: 1px solid var(--border-strong);
  overflow: hidden;
}

.modal-header {
  padding: 16px 20px;
  border-bottom: 1px solid var(--border-color);
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.title-row {
  display: flex;
  align-items: center;
  gap: 10px;
}

.icon-badge {
  width: 34px;
  height: 34px;
  border-radius: var(--radius-xs);
  background: color-mix(in srgb, var(--plan-accent) 14%, var(--surface-raised));
  color: var(--plan-accent);
  display: flex;
  align-items: center;
  justify-content: center;
}

.modal-header h2 {
  font-size: 1.15rem;
}

.header-sub {
  font-size: 0.76rem;
  color: var(--text-muted);
  margin-top: 2px;
}

.header-sub strong {
  color: var(--plan-accent);
}

.close-btn {
  width: 30px;
  height: 30px;
  border-radius: var(--radius-xs);
  background: var(--surface-raised);
  border: 1px solid var(--border-color);
  color: var(--text-secondary);
  display: flex;
  align-items: center;
  justify-content: center;
}

.modal-body {
  padding: 16px 20px;
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  -webkit-overflow-scrolling: touch;
  overscroll-behavior: contain;
  touch-action: pan-y;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.quick-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.quick-btn {
  font-size: 0.78rem;
  padding: 6px 10px;
}

.quick-btn.highlight {
  border-color: color-mix(in srgb, var(--plan-accent) 55%, var(--border-color));
  color: var(--plan-accent);
}

.helper-msg {
  font-size: 0.8rem;
  color: var(--accent-primary);
  font-weight: 600;
}

.days-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.plan-row {
  display: grid;
  grid-template-columns: 105px 1fr auto;
  align-items: center;
  gap: 10px;
  padding: 8px 12px;
  border-radius: var(--radius-xs);
  background: var(--surface-raised);
  border: 1px solid var(--border-color);
}

.plan-row.off { opacity: 0.5; }

.row-day {
  display: flex;
  flex-direction: column;
}

.row-day strong { font-size: 0.86rem; }
.row-day span { font-size: 0.72rem; color: var(--text-muted); }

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

.activity-input-wrap {
  position: relative;
  min-width: 0;
}

.plan-suggestions-menu {
  position: absolute;
  top: calc(100% + 4px);
  left: 0;
  right: 0;
  max-height: 150px;
  overflow-y: auto;
  background: var(--surface-card);
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-sm);
  padding: 6px;
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  z-index: 30;
  box-shadow: 0 8px 20px rgba(0, 0, 0, 0.35);
}

.plan-suggestion-option {
  padding: 4px 8px;
  border-radius: var(--radius-xs);
  background: var(--surface-raised);
  border: 1px solid var(--border-color);
  color: var(--text-primary);
  font-size: 0.76rem;
  font-weight: 600;
}

.plan-suggestion-option:hover,
.plan-suggestion-option.selected {
  border-color: var(--plan-accent);
  color: var(--plan-accent);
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

.modal-footer {
  padding: 14px 20px;
  border-top: 1px solid var(--border-color);
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}

.save-accent {
  color: #090b0d;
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
