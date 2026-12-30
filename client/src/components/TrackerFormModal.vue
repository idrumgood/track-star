<script setup>
import { ref, reactive, watch, computed } from 'vue';
import {
    ArrowLeft,
    ArrowRight,
    CheckSquare,
    Hash,
    ListChecks,
    Plus,
    TrendingDown,
    TrendingUp,
    X
} from 'lucide-vue-next';
import TrackerIcon from './TrackerIcon.vue';
import {
    ACCENT_PALETTE,
    ICON_PRESETS,
    TRACKER_TEMPLATES,
    createEmptyDefaultPlan,
    getModeLabel
} from '../utils/trackerTemplates';
import { WEEKDAY_ORDER, WEEKDAY_SHORT, WEEKDAY_FULL } from '../utils/dateHelpers';
import { useBodyScrollLock } from '../composables/useBodyScrollLock';

const props = defineProps({
    isOpen: { type: Boolean, default: false },
    tracker: { type: Object, default: null },
    initialTemplate: { type: Object, default: null }
});

const emit = defineEmits(['close', 'save']);

useBodyScrollLock(() => props.isOpen);

const isEditing = computed(() => Boolean(props.tracker));
const stepView = ref('form');
const isSaving = ref(false);
const formError = ref('');
const newSuggestion = ref('');
const focusedPlanDay = ref(null);

const form = reactive({
    name: '',
    icon: 'target',
    color: '#16c784',
    mode: 'count',
    direction: 'at_most',
    unit: 'drinks',
    unitSingular: 'drink',
    step: 1,
    baselineWeekly: '',
    defaultPlan: createEmptyDefaultPlan('count', 0),
    suggestions: []
});

const applyTemplate = (tpl) => {
    form.name = tpl.name;
    form.icon = tpl.icon;
    form.color = tpl.color;
    form.mode = tpl.mode;
    form.direction = tpl.direction;
    form.unit = tpl.unit || '';
    form.unitSingular = tpl.unitSingular || '';
    form.step = tpl.step || 1;
    form.baselineWeekly = tpl.baselineWeekly ?? '';
    form.defaultPlan = JSON.parse(JSON.stringify(tpl.defaultPlan || createEmptyDefaultPlan(tpl.mode, 0)));
    form.suggestions = [...(tpl.suggestions || [])];
    stepView.value = 'form';
};

const startCustom = () => {
    form.name = '';
    form.icon = 'target';
    form.color = '#16c784';
    form.mode = 'count';
    form.direction = 'at_least';
    form.unit = 'mins';
    form.unitSingular = 'min';
    form.step = 5;
    form.baselineWeekly = '';
    form.defaultPlan = createEmptyDefaultPlan('count', 15);
    form.suggestions = [];
    stepView.value = 'form';
};

watch(
    () => [props.isOpen, props.tracker, props.initialTemplate],
    ([open]) => {
        if (!open) {
            focusedPlanDay.value = null;
            return;
        }
        formError.value = '';
        isSaving.value = false;
        focusedPlanDay.value = null;

        if (props.tracker) {
            form.name = props.tracker.name || '';
            form.icon = props.tracker.icon || 'target';
            form.color = props.tracker.color || '#16c784';
            form.mode = props.tracker.mode || 'count';
            form.direction = props.tracker.direction || 'at_least';
            form.unit = props.tracker.unit || '';
            form.unitSingular = props.tracker.unitSingular || '';
            form.step = props.tracker.step || 1;
            form.baselineWeekly = props.tracker.baselineWeekly ?? '';
            form.defaultPlan = JSON.parse(
                JSON.stringify(props.tracker.defaultPlan || createEmptyDefaultPlan(form.mode, 0))
            );
            form.suggestions = [...(props.tracker.suggestions || [])];
            stepView.value = 'form';
        } else if (props.initialTemplate) {
            applyTemplate(props.initialTemplate);
        } else {
            stepView.value = 'templates';
        }
    },
    { immediate: true }
);

const setMode = (mode) => {
    if (isEditing.value) return;
    form.mode = mode;
    if (mode === 'count') {
        if (!form.unit) {
            form.unit = 'units';
            form.unitSingular = 'unit';
        }
        form.defaultPlan = createEmptyDefaultPlan('count', form.direction === 'at_most' ? 1 : 5);
    } else if (mode === 'activity') {
        form.direction = 'at_least';
        form.defaultPlan = createEmptyDefaultPlan('activity', null);
    } else {
        form.direction = 'at_least';
        form.defaultPlan = createEmptyDefaultPlan('binary', null);
    }
};

const addSuggestion = () => {
    const val = newSuggestion.value.trim();
    if (val && !form.suggestions.includes(val)) {
        form.suggestions.push(val);
    }
    newSuggestion.value = '';
};

const removeSuggestion = (idx) => {
    form.suggestions.splice(idx, 1);
};

const getDaySuggestions = (dayIdx) => {
    if (form.mode !== 'activity' || !form.suggestions.length) return [];
    const current = (form.defaultPlan[String(dayIdx)]?.label || '').trim().toLowerCase();
    if (!current || form.suggestions.some(s => s.toLowerCase() === current)) {
        return form.suggestions;
    }
    const filtered = form.suggestions.filter(s => s.toLowerCase().includes(current));
    return filtered.length ? filtered : form.suggestions;
};

const pickDaySuggestion = (dayIdx, name) => {
    form.defaultPlan[String(dayIdx)].label = name;
    focusedPlanDay.value = null;
};

const handleDayInputBlur = (dayIdx) => {
    setTimeout(() => {
        if (focusedPlanDay.value === dayIdx) {
            focusedPlanDay.value = null;
        }
    }, 160);
};

const weeklyPlannedTotal = computed(() => {
    if (form.mode !== 'count') return null;
    const sum = WEEKDAY_ORDER.reduce((acc, day) => {
        const slot = form.defaultPlan[String(day)];
        if (!slot || slot.isOffDay) return acc;
        return acc + Number(slot.target || 0);
    }, 0);
    return Math.round(sum * 100) / 100;
});

const handleSubmit = async () => {
    formError.value = '';
    if (!form.name.trim()) {
        formError.value = 'Give your tracker a name.';
        return;
    }

    // Keep activity suggestions synced with any custom labels typed in the default schedule
    const mergedSuggestions = [...form.suggestions];
    if (form.mode === 'activity') {
        WEEKDAY_ORDER.forEach(dayIdx => {
            const slot = form.defaultPlan[String(dayIdx)];
            const label = (slot?.label || '').trim();
            if (label && !mergedSuggestions.includes(label) && mergedSuggestions.length < 60) {
                mergedSuggestions.push(label);
            }
        });
    }

    const payload = {
        name: form.name.trim(),
        icon: form.icon || 'target',
        color: form.color,
        mode: form.mode,
        direction: form.mode === 'count' ? form.direction : 'at_least',
        unit: form.mode === 'count' ? (form.unit.trim() || 'units') : '',
        unitSingular: form.mode === 'count' ? (form.unitSingular.trim() || form.unit.trim() || 'unit') : '',
        step: form.mode === 'count' ? (Number(form.step) || 1) : 1,
        baselineWeekly: form.mode === 'count' && form.baselineWeekly !== '' && form.baselineWeekly !== null
            ? Number(form.baselineWeekly)
            : null,
        defaultPlan: form.defaultPlan,
        suggestions: form.mode === 'activity' ? mergedSuggestions : []
    };

    isSaving.value = true;
    try {
        emit('save', payload);
    } finally {
        isSaving.value = false;
    }
};
</script>

<template>
  <div v-if="isOpen" class="modal-backdrop" @click.self="$emit('close')">
    <div class="modal flat-card" :style="{ '--picker-accent': form.color }">
      <div class="modal-header">
        <div>
          <span class="micro-label">{{ isEditing ? 'EDIT TRACKER' : (stepView === 'templates' ? 'TEMPLATES' : 'CONFIGURE') }}</span>
          <h2>{{ isEditing ? tracker.name : (stepView === 'templates' ? 'New Tracker' : 'Tracker Setup') }}</h2>
        </div>
        <button class="close-btn" @click="$emit('close')" aria-label="Close">
          <X :size="16" />
        </button>
      </div>

      <!-- STEP 1: Templates -->
      <div v-if="stepView === 'templates' && !isEditing" class="modal-body">
        <div class="templates-grid">
          <button
            v-for="tpl in TRACKER_TEMPLATES"
            :key="tpl.id"
            type="button"
            class="template-card"
            :style="{ '--tpl-accent': tpl.color }"
            @click="applyTemplate(tpl)"
          >
            <div class="tpl-top">
              <span class="tpl-icon">
                <TrackerIcon :name="tpl.icon" :size="16" />
              </span>
              <span class="micro-label">{{ getModeLabel(tpl) }}</span>
            </div>
            <h3>{{ tpl.name }}</h3>
            <p>{{ tpl.tagline }}</p>
          </button>
        </div>

        <button type="button" class="custom-start-btn" @click="startCustom">
          <Plus :size="15" />
          <span>Build Custom Tracker</span>
          <ArrowRight :size="14" />
        </button>
      </div>

      <!-- STEP 2: Configuration Form -->
      <form v-else class="modal-form" @submit.prevent="handleSubmit">
        <div class="modal-body">
          <button v-if="!isEditing" type="button" class="back-link" @click="stepView = 'templates'">
            <ArrowLeft :size="14" />
            <span>Templates</span>
          </button>

          <div class="identity-row">
            <div class="icon-preview" :style="{ color: form.color, borderColor: form.color }">
              <TrackerIcon :name="form.icon" :size="22" />
            </div>
            <div class="form-group flex-1">
              <label for="tracker-name">Tracker Name</label>
              <input
                id="tracker-name"
                v-model="form.name"
                type="text"
                placeholder="e.g. Mindful Drinking, Workouts, Reading"
                maxlength="80"
                required
              />
            </div>
          </div>

          <!-- Vector Icon Picker -->
          <div class="picker-section">
            <label>Icon</label>
            <div class="icon-grid">
              <button
                v-for="item in ICON_PRESETS"
                :key="item.id"
                type="button"
                class="icon-btn"
                :class="{ active: form.icon === item.id }"
                :title="item.label"
                @click="form.icon = item.id"
              >
                <TrackerIcon :name="item.id" :size="16" />
              </button>
            </div>
          </div>

          <!-- Accent Color Picker -->
          <div class="picker-section">
            <label>Signal Color</label>
            <div class="color-grid">
              <button
                v-for="c in ACCENT_PALETTE"
                :key="c.value"
                type="button"
                class="color-swatch"
                :class="{ active: form.color === c.value }"
                :style="{ backgroundColor: c.value }"
                :title="c.name"
                @click="form.color = c.value"
              ></button>
            </div>
          </div>

          <!-- Mode Selector -->
          <div class="form-group">
            <label>Tracking Mode <span v-if="isEditing" class="locked-note">(locked)</span></label>
            <div class="mode-grid">
              <button
                type="button"
                class="mode-card"
                :class="{ active: form.mode === 'count', disabled: isEditing }"
                @click="setMode('count')"
              >
                <Hash :size="15" />
                <span class="mode-title">Numeric Count</span>
                <span class="mode-desc">Drinks, pages, glasses</span>
              </button>
              <button
                type="button"
                class="mode-card"
                :class="{ active: form.mode === 'activity', disabled: isEditing }"
                @click="setMode('activity')"
              >
                <ListChecks :size="15" />
                <span class="mode-title">Planned Activity</span>
                <span class="mode-desc">Workouts, sessions</span>
              </button>
              <button
                type="button"
                class="mode-card"
                :class="{ active: form.mode === 'binary', disabled: isEditing }"
                @click="setMode('binary')"
              >
                <CheckSquare :size="15" />
                <span class="mode-title">Daily Habit</span>
                <span class="mode-desc">Simple yes/no</span>
              </button>
            </div>
          </div>

          <!-- Count Options -->
          <template v-if="form.mode === 'count'">
            <div class="form-group">
              <label>Direction</label>
              <div class="direction-grid">
                <button
                  type="button"
                  class="dir-btn"
                  :class="{ active: form.direction === 'at_most' }"
                  @click="form.direction = 'at_most'"
                >
                  <div class="dir-head">
                    <TrendingDown :size="14" />
                    <strong>Reduce / Cap</strong>
                  </div>
                  <span>Stay at or under daily cap</span>
                </button>
                <button
                  type="button"
                  class="dir-btn"
                  :class="{ active: form.direction === 'at_least' }"
                  @click="form.direction = 'at_least'"
                >
                  <div class="dir-head">
                    <TrendingUp :size="14" />
                    <strong>Build / Target</strong>
                  </div>
                  <span>Meet or exceed daily target</span>
                </button>
              </div>
            </div>

            <div class="field-row">
              <div class="form-group">
                <label for="unit-plural">Unit (plural)</label>
                <input id="unit-plural" v-model="form.unit" type="text" placeholder="drinks, pages" />
              </div>
              <div class="form-group">
                <label for="unit-singular">Unit (singular)</label>
                <input id="unit-singular" v-model="form.unitSingular" type="text" placeholder="drink, page" />
              </div>
              <div class="form-group">
                <label for="unit-step">Step</label>
                <input id="unit-step" v-model.number="form.step" type="number" min="0.25" step="0.25" class="mono" />
              </div>
            </div>

            <div class="form-group">
              <label for="baseline-weekly">
                Weekly Baseline <span class="locked-note">(optional — compare progress over time)</span>
              </label>
              <input
                id="baseline-weekly"
                v-model="form.baselineWeekly"
                type="number"
                min="0"
                step="0.5"
                class="mono"
                :placeholder="`Starting weekly ${form.unit || 'units'}`"
              />
            </div>
          </template>

          <!-- Activity Suggestions -->
          <div v-if="form.mode === 'activity'" class="form-group">
            <label>Activity Suggestions</label>
            <p class="field-hint">
              Activities added here appear as one-tap quick picks in your weekly schedule below and daily edits.
            </p>
            <div class="chips-wrap" v-if="form.suggestions.length">
              <span v-for="(item, idx) in form.suggestions" :key="item" class="chip">
                {{ item }}
                <button type="button" @click="removeSuggestion(idx)" aria-label="Remove suggestion">
                  <X :size="12" />
                </button>
              </span>
            </div>
            <div class="add-row">
              <input
                v-model="newSuggestion"
                type="text"
                placeholder="Add activity (e.g. Strength, Run)"
                @keydown.enter.prevent="addSuggestion"
              />
              <button type="button" class="btn-secondary" @click="addSuggestion">Add</button>
            </div>
          </div>

          <!-- Default Weekly Plan -->
          <div class="form-group">
            <div class="plan-header-row">
              <label>Default Weekly Schedule</label>
              <span v-if="form.mode === 'count'" class="weekly-total mono">
                {{ weeklyPlannedTotal }} {{ form.unit || 'units' }}/wk
              </span>
            </div>

            <!-- Activity Mode: Clean 7-day rows with live suggestion quick-pick -->
            <div v-if="form.mode === 'activity'" class="activity-week-list">
              <div
                v-for="dayIdx in WEEKDAY_ORDER"
                :key="dayIdx"
                class="activity-day-row"
                :class="{ off: form.defaultPlan[String(dayIdx)].isOffDay }"
              >
                <span class="activity-day-name">{{ WEEKDAY_FULL[dayIdx] }}</span>

                <div class="activity-input-wrap">
                  <input
                    v-model="form.defaultPlan[String(dayIdx)].label"
                    type="text"
                    :placeholder="form.suggestions.length ? 'Pick or type activity...' : 'Session'"
                    class="activity-day-input"
                    :disabled="form.defaultPlan[String(dayIdx)].isOffDay"
                    @focus="focusedPlanDay = dayIdx"
                    @blur="handleDayInputBlur(dayIdx)"
                  />

                  <div
                    v-if="focusedPlanDay === dayIdx && !form.defaultPlan[String(dayIdx)].isOffDay && getDaySuggestions(dayIdx).length"
                    class="plan-suggestions-menu"
                  >
                    <button
                      v-for="name in getDaySuggestions(dayIdx)"
                      :key="name"
                      type="button"
                      class="plan-suggestion-option"
                      :class="{ selected: form.defaultPlan[String(dayIdx)].label === name }"
                      @pointerdown.prevent="pickDaySuggestion(dayIdx, name)"
                    >
                      {{ name }}
                    </button>
                  </div>
                </div>

                <label class="off-toggle">
                  <input type="checkbox" v-model="form.defaultPlan[String(dayIdx)].isOffDay" />
                  <span>Rest</span>
                </label>
              </div>
            </div>

            <!-- Count & Binary Mode: Compact 7-day Grid -->
            <div v-else class="default-week-grid">
              <div v-for="dayIdx in WEEKDAY_ORDER" :key="dayIdx" class="day-slot">
                <span class="micro-label">{{ WEEKDAY_SHORT[dayIdx] }}</span>

                <template v-if="form.mode === 'count'">
                  <input
                    v-model.number="form.defaultPlan[String(dayIdx)].target"
                    type="number"
                    min="0"
                    :step="form.step || 1"
                    class="slot-number mono"
                    :disabled="form.defaultPlan[String(dayIdx)].isOffDay"
                  />
                </template>

                <template v-else>
                  <label class="off-toggle">
                    <input type="checkbox" v-model="form.defaultPlan[String(dayIdx)].isOffDay" />
                    <span>Off</span>
                  </label>
                </template>
              </div>
            </div>
          </div>

          <div v-if="formError" class="form-error">{{ formError }}</div>
        </div>

        <div class="modal-footer">
          <button type="button" class="btn-secondary" @click="$emit('close')">Cancel</button>
          <button type="submit" class="btn-primary save-accent" :disabled="isSaving" :style="{ backgroundColor: form.color }">
            {{ isEditing ? 'Save Changes' : 'Create Tracker' }}
          </button>
        </div>
      </form>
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
  z-index: 1500;
  overscroll-behavior: contain;
  touch-action: none;
}

.modal {
  width: 100%;
  max-width: 620px;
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
  align-items: flex-start;
  flex-shrink: 0;
}

.modal-header h2 {
  font-size: 1.25rem;
  margin-top: 2px;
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
  flex-shrink: 0;
}

.close-btn:hover {
  color: var(--text-primary);
}

.modal-form {
  display: flex;
  flex-direction: column;
  flex: 1 1 auto;
  min-height: 0;
  overflow: hidden;
}

.modal-body {
  padding: 18px 20px;
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  -webkit-overflow-scrolling: touch;
  overscroll-behavior: contain;
  touch-action: pan-y;
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.templates-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 175px), 1fr));
  gap: 10px;
}

.template-card {
  text-align: left;
  padding: 14px;
  border-radius: var(--radius-sm);
  background: var(--surface-raised);
  border: 1px solid var(--border-color);
  border-left: 3px solid var(--tpl-accent);
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.template-card:hover {
  border-color: var(--border-strong);
  border-left-color: var(--tpl-accent);
  background: var(--surface-hover);
}

.tpl-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.tpl-icon {
  color: var(--tpl-accent);
  display: flex;
}

.template-card h3 {
  font-size: 0.94rem;
}

.template-card p {
  font-size: 0.78rem;
  color: var(--text-secondary);
  line-height: 1.35;
}

.custom-start-btn {
  width: 100%;
  padding: 12px;
  border-radius: var(--radius-sm);
  border: 1px dashed var(--border-strong);
  background: transparent;
  color: var(--text-primary);
  font-weight: 600;
  font-size: 0.88rem;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
}

.custom-start-btn:hover {
  border-color: var(--accent-primary);
  background: var(--surface-raised);
}

.back-link {
  align-self: flex-start;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  background: transparent;
  color: var(--text-secondary);
  font-size: 0.82rem;
  font-weight: 600;
}

.back-link:hover { color: var(--text-primary); }

.identity-row {
  display: flex;
  align-items: flex-end;
  gap: 12px;
}

.icon-preview {
  width: 44px;
  height: 44px;
  border-radius: var(--radius-sm);
  border: 1.5px solid var(--accent-primary);
  background: var(--surface-raised);
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.flex-1 {
  flex: 1;
  min-width: 0;
}

.form-group,
.picker-section {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

label {
  font-size: 0.8rem;
  font-weight: 600;
  color: var(--text-secondary);
}

.field-hint {
  font-size: 0.76rem;
  color: var(--text-muted);
  margin-top: -2px;
}

.locked-note {
  font-weight: 400;
  color: var(--text-muted);
}

input[type="text"],
input[type="number"] {
  background: var(--surface-input);
  border: 1px solid var(--border-color);
  border-radius: var(--radius-sm);
  padding: 9px 11px;
  color: var(--text-primary);
  font-family: inherit;
  font-size: 0.9rem;
  width: 100%;
  min-width: 0;
}

input:focus {
  outline: none;
  border-color: var(--picker-accent);
}

.icon-grid {
  display: grid;
  grid-template-columns: repeat(9, 1fr);
  gap: 6px;
}

.icon-btn {
  height: 36px;
  border-radius: var(--radius-xs);
  background: var(--surface-raised);
  border: 1px solid var(--border-color);
  color: var(--text-secondary);
  display: flex;
  align-items: center;
  justify-content: center;
}

.icon-btn:hover {
  color: var(--text-primary);
  border-color: var(--border-strong);
}

.icon-btn.active {
  border-color: var(--picker-accent);
  color: var(--picker-accent);
  background: color-mix(in srgb, var(--picker-accent) 12%, var(--surface-raised));
}

.color-grid {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}

.color-swatch {
  width: 24px;
  height: 24px;
  border-radius: 4px;
  border: 2px solid transparent;
}

.color-swatch.active {
  border-color: var(--text-primary);
  outline: 1px solid var(--bg-primary);
}

.mode-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 8px;
}

.mode-card {
  padding: 10px;
  border-radius: var(--radius-sm);
  background: var(--surface-raised);
  border: 1px solid var(--border-color);
  color: var(--text-secondary);
  text-align: left;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.mode-card.active {
  border-color: var(--picker-accent);
  color: var(--picker-accent);
}

.mode-card.disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.mode-title {
  font-size: 0.84rem;
  font-weight: 700;
  color: var(--text-primary);
}

.mode-desc {
  font-size: 0.72rem;
  color: var(--text-muted);
}

.direction-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
}

.dir-btn {
  padding: 10px 12px;
  border-radius: var(--radius-sm);
  background: var(--surface-raised);
  border: 1px solid var(--border-color);
  color: var(--text-secondary);
  text-align: left;
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.dir-head {
  display: flex;
  align-items: center;
  gap: 6px;
}

.dir-btn strong {
  font-size: 0.84rem;
  color: var(--text-primary);
}

.dir-btn span {
  font-size: 0.74rem;
  color: var(--text-muted);
}

.dir-btn.active {
  border-color: var(--picker-accent);
  color: var(--picker-accent);
}

.field-row {
  display: grid;
  grid-template-columns: 1fr 1fr 84px;
  gap: 8px;
}

.chips-wrap {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 3px 8px;
  border-radius: var(--radius-xs);
  background: var(--surface-raised);
  border: 1px solid var(--border-color);
  font-size: 0.78rem;
  color: var(--text-primary);
}

.chip button {
  background: transparent;
  color: var(--text-muted);
  display: flex;
}

.add-row {
  display: flex;
  gap: 8px;
}

.add-row input {
  flex: 1;
  min-width: 0;
}

.plan-header-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.weekly-total {
  font-size: 0.78rem;
  font-weight: 700;
  color: var(--picker-accent);
}

/* Activity Mode Schedule Rows + Quick-Pick Suggestions */
.activity-week-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.activity-day-row {
  display: grid;
  grid-template-columns: 92px minmax(0, 1fr) auto;
  align-items: center;
  gap: 8px;
  padding: 7px 10px;
  border-radius: var(--radius-xs);
  background: var(--surface-raised);
  border: 1px solid var(--border-color);
}

.activity-day-row.off {
  opacity: 0.52;
}

.activity-day-name {
  font-size: 0.82rem;
  font-weight: 700;
  color: var(--text-primary);
}

.activity-input-wrap {
  position: relative;
  min-width: 0;
}

.activity-day-input {
  padding: 6px 9px !important;
  font-size: 0.84rem !important;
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
  border-color: var(--picker-accent);
  color: var(--picker-accent);
}

/* Count / Binary Compact Grid */
.default-week-grid {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  gap: 6px;
}

.day-slot {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 5px;
  padding: 7px 4px;
  border-radius: var(--radius-xs);
  background: var(--surface-raised);
  border: 1px solid var(--border-color);
  min-width: 0;
}

.slot-number {
  text-align: center;
  padding: 5px 2px !important;
  font-size: 0.86rem !important;
  font-weight: 700;
}

.off-toggle {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: 0.74rem;
  color: var(--text-muted);
  cursor: pointer;
  white-space: nowrap;
}

.form-error {
  color: var(--accent-danger);
  font-size: 0.84rem;
  font-weight: 600;
}

.modal-footer {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  padding: 14px 20px;
  border-top: 1px solid var(--border-color);
  background: var(--surface-card);
  flex-shrink: 0;
}

.save-accent {
  color: #090b0d;
}

@media (max-width: 600px) {
  .modal-backdrop {
    padding: 10px;
  }

  .modal-header,
  .modal-footer {
    padding: 14px 16px;
  }

  .modal-body {
    padding: 14px 16px;
  }

  .icon-grid {
    grid-template-columns: repeat(6, 1fr);
  }

  .mode-grid,
  .direction-grid,
  .field-row {
    grid-template-columns: 1fr;
  }

  .default-week-grid {
    grid-template-columns: repeat(4, minmax(0, 1fr));
  }

  .activity-day-row {
    grid-template-columns: 64px minmax(0, 1fr) auto;
    gap: 6px;
    padding: 7px 8px;
  }

  .activity-day-name {
    font-size: 0.76rem;
  }
}
</style>
