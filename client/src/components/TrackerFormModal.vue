<script setup>
import { ref, reactive, watch, computed } from 'vue';
import {
    ACCENT_PALETTE,
    ICON_PRESETS,
    TRACKER_TEMPLATES,
    createEmptyDefaultPlan
} from '../utils/trackerTemplates';
import { WEEKDAY_ORDER, WEEKDAY_SHORT } from '../utils/dateHelpers';

const props = defineProps({
    isOpen: { type: Boolean, default: false },
    tracker: { type: Object, default: null }, // null = create mode
    initialTemplate: { type: Object, default: null }
});

const emit = defineEmits(['close', 'save']);

const isEditing = computed(() => Boolean(props.tracker));
const stepView = ref('form'); // 'templates' | 'form'
const isSaving = ref(false);
const formError = ref('');
const newSuggestion = ref('');

const form = reactive({
    name: '',
    icon: '⭐',
    color: '#10b981',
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
    form.icon = '🎯';
    form.color = '#10b981';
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
        if (!open) return;
        formError.value = '';
        isSaving.value = false;

        if (props.tracker) {
            form.name = props.tracker.name || '';
            form.icon = props.tracker.icon || '⭐';
            form.color = props.tracker.color || '#10b981';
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
    if (isEditing.value) return; // Mode is locked once created to keep history consistent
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

    const payload = {
        name: form.name.trim(),
        icon: form.icon || '⭐',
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
        suggestions: form.mode === 'activity' ? form.suggestions : []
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
    <div class="modal glass-panel" :style="{ '--picker-accent': form.color }">
      <div class="modal-header">
        <div>
          <h2>{{ isEditing ? `Edit ${tracker.name}` : (stepView === 'templates' ? 'Start Tracking Anything' : 'Configure Tracker') }}</h2>
          <p v-if="!isEditing && stepView === 'templates'" class="header-sub">
            Pick a ready-made template or build your own from scratch.
          </p>
        </div>
        <button class="close-btn" @click="$emit('close')" aria-label="Close">×</button>
      </div>

      <!-- STEP 1: Templates -->
      <div v-if="stepView === 'templates' && !isEditing" class="modal-body templates-body">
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
              <span class="tpl-icon">{{ tpl.icon }}</span>
              <span class="tpl-badge">
                {{ tpl.mode === 'count' ? (tpl.direction === 'at_most' ? 'Limit' : 'Target') : (tpl.mode === 'activity' ? 'Activity' : 'Habit') }}
              </span>
            </div>
            <h3>{{ tpl.name }}</h3>
            <p>{{ tpl.tagline }}</p>
          </button>
        </div>

        <button type="button" class="custom-start-btn" @click="startCustom">
          <span>✨</span> Build a Custom Tracker from Scratch →
        </button>
      </div>

      <!-- STEP 2: Configuration Form -->
      <form v-else class="modal-body" @submit.prevent="handleSubmit">
        <button v-if="!isEditing" type="button" class="back-link" @click="stepView = 'templates'">
          ← Back to Templates
        </button>

        <!-- Name + Preview -->
        <div class="identity-row">
          <div class="icon-preview" :style="{ borderColor: form.color }">{{ form.icon }}</div>
          <div class="form-group flex-1">
            <label for="tracker-name">Tracker Name</label>
            <input
              id="tracker-name"
              v-model="form.name"
              type="text"
              placeholder="e.g. Mindful Drinking, Workouts, Daily Reading"
              maxlength="80"
              required
            />
          </div>
        </div>

        <!-- Icon & Accent Color Pickers -->
        <div class="picker-section">
          <label>Icon</label>
          <div class="icon-grid">
            <button
              v-for="emoji in ICON_PRESETS"
              :key="emoji"
              type="button"
              class="icon-btn"
              :class="{ active: form.icon === emoji }"
              @click="form.icon = emoji"
            >
              {{ emoji }}
            </button>
          </div>
        </div>

        <div class="picker-section">
          <label>Accent Color</label>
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
          <label>Tracking Style <span v-if="isEditing" class="locked-note">(locked for existing history)</span></label>
          <div class="mode-grid">
            <button
              type="button"
              class="mode-card"
              :class="{ active: form.mode === 'count', disabled: isEditing }"
              @click="setMode('count')"
            >
              <span class="mode-title">🔢 Numeric Count</span>
              <span class="mode-desc">Drinks, pages, glasses, mins</span>
            </button>
            <button
              type="button"
              class="mode-card"
              :class="{ active: form.mode === 'activity', disabled: isEditing }"
              @click="setMode('activity')"
            >
              <span class="mode-title">📋 Planned Activity</span>
              <span class="mode-desc">Workouts, classes, projects</span>
            </button>
            <button
              type="button"
              class="mode-card"
              :class="{ active: form.mode === 'binary', disabled: isEditing }"
              @click="setMode('binary')"
            >
              <span class="mode-title">✅ Daily Check-In</span>
              <span class="mode-desc">Simple yes/no habit</span>
            </button>
          </div>
        </div>

        <!-- Count Mode Options -->
        <template v-if="form.mode === 'count'">
          <div class="form-group">
            <label>Goal Direction</label>
            <div class="direction-grid">
              <button
                type="button"
                class="dir-btn"
                :class="{ active: form.direction === 'at_most' }"
                @click="form.direction = 'at_most'"
              >
                <strong>📉 Reduce / Stay Under</strong>
                <span>Staying at or below your daily plan is a win (e.g. drinks, screen time)</span>
              </button>
              <button
                type="button"
                class="dir-btn"
                :class="{ active: form.direction === 'at_least' }"
                @click="form.direction = 'at_least'"
              >
                <strong>📈 Build / Reach Target</strong>
                <span>Meeting or exceeding your daily target is a win (e.g. pages, water)</span>
              </button>
            </div>
          </div>

          <div class="field-row">
            <div class="form-group">
              <label for="unit-plural">Unit (plural)</label>
              <input id="unit-plural" v-model="form.unit" type="text" placeholder="drinks, pages, mins" />
            </div>
            <div class="form-group">
              <label for="unit-singular">Unit (singular)</label>
              <input id="unit-singular" v-model="form.unitSingular" type="text" placeholder="drink, page, min" />
            </div>
            <div class="form-group small-field">
              <label for="unit-step">Step</label>
              <input id="unit-step" v-model.number="form.step" type="number" min="0.25" step="0.25" />
            </div>
          </div>

          <div class="form-group">
            <label for="baseline-weekly">
              Starting Weekly Baseline <span class="optional-label">(optional — used to measure improvement over time)</span>
            </label>
            <input
              id="baseline-weekly"
              v-model="form.baselineWeekly"
              type="number"
              min="0"
              step="0.5"
              :placeholder="`e.g. typical weekly ${form.unit || 'units'} before starting`"
            />
          </div>
        </template>

        <!-- Activity Suggestions (for Activity Mode) -->
        <div v-if="form.mode === 'activity'" class="form-group">
          <label>Quick-Pick Activity Suggestions</label>
          <div class="chips-wrap" v-if="form.suggestions.length">
            <span v-for="(item, idx) in form.suggestions" :key="item" class="chip">
              {{ item }}
              <button type="button" @click="removeSuggestion(idx)">×</button>
            </span>
          </div>
          <div class="add-row">
            <input
              v-model="newSuggestion"
              type="text"
              placeholder="Add an activity (e.g. 5k Run, Yoga)"
              @keydown.enter.prevent="addSuggestion"
            />
            <button type="button" class="btn-secondary" @click="addSuggestion">Add</button>
          </div>
        </div>

        <!-- Default Weekly Plan Template -->
        <div class="form-group">
          <div class="plan-header-row">
            <label>Default Weekly Schedule</label>
            <span v-if="form.mode === 'count'" class="weekly-total-pill mono">
              {{ weeklyPlannedTotal }} {{ form.unit || 'units' }} / wk
            </span>
          </div>
          <div class="default-week-grid">
            <div v-for="dayIdx in WEEKDAY_ORDER" :key="dayIdx" class="day-slot">
              <span class="slot-day">{{ WEEKDAY_SHORT[dayIdx] }}</span>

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

              <template v-else-if="form.mode === 'activity'">
                <input
                  v-model="form.defaultPlan[String(dayIdx)].label"
                  type="text"
                  placeholder="Activity"
                  class="slot-text"
                  :disabled="form.defaultPlan[String(dayIdx)].isOffDay"
                />
                <label class="off-toggle">
                  <input type="checkbox" v-model="form.defaultPlan[String(dayIdx)].isOffDay" />
                  <span>Rest</span>
                </label>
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
  background: rgba(9, 14, 26, 0.7);
  backdrop-filter: blur(8px);
  display: flex;
  justify-content: center;
  align-items: center;
  padding: 16px;
  z-index: 1500;
}

.modal {
  width: 100%;
  max-width: 640px;
  max-height: 90vh;
  display: flex;
  flex-direction: column;
  background: var(--surface-solid);
  border: 1px solid var(--glass-border-strong);
  overflow: hidden;
}

.modal-header {
  padding: 20px 24px;
  border-bottom: 1px solid var(--border-color);
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 12px;
}

.modal-header h2 {
  font-size: 1.35rem;
}

.header-sub {
  color: var(--text-secondary);
  font-size: 0.9rem;
  margin-top: 2px;
}

.close-btn {
  width: 34px;
  height: 34px;
  border-radius: 50%;
  background: var(--surface-subtle);
  color: var(--text-secondary);
  font-size: 1.4rem;
  display: flex;
  align-items: center;
  justify-content: center;
}

.close-btn:hover {
  background: var(--surface-hover);
  color: var(--text-primary);
}

.modal-body {
  padding: 20px 24px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 18px;
}

.templates-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(175px, 1fr));
  gap: 12px;
}

.template-card {
  text-align: left;
  padding: 14px;
  border-radius: var(--radius-md);
  background: var(--surface-subtle);
  border: 1px solid var(--border-color);
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.template-card:hover {
  border-color: var(--tpl-accent);
  transform: translateY(-2px);
  box-shadow: 0 8px 20px -8px var(--tpl-accent);
}

.tpl-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.tpl-icon {
  font-size: 1.6rem;
}

.tpl-badge {
  font-size: 0.7rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  padding: 2px 8px;
  border-radius: 99px;
  background: var(--surface-hover);
  color: var(--text-secondary);
}

.template-card h3 {
  font-size: 1rem;
  color: var(--text-primary);
}

.template-card p {
  font-size: 0.8rem;
  color: var(--text-secondary);
  line-height: 1.35;
}

.custom-start-btn {
  width: 100%;
  padding: 14px;
  border-radius: var(--radius-sm);
  border: 1px dashed var(--glass-border-strong);
  background: transparent;
  color: var(--text-primary);
  font-weight: 600;
  font-size: 0.95rem;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
}

.custom-start-btn:hover {
  border-color: var(--accent-primary);
  background: var(--surface-subtle);
}

.back-link {
  align-self: flex-start;
  background: transparent;
  color: var(--text-secondary);
  font-size: 0.85rem;
  font-weight: 600;
  padding: 0;
}

.back-link:hover {
  color: var(--text-primary);
}

.identity-row {
  display: flex;
  align-items: flex-end;
  gap: 14px;
}

.icon-preview {
  width: 52px;
  height: 52px;
  border-radius: var(--radius-md);
  border: 2px solid var(--accent-primary);
  background: var(--surface-subtle);
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 1.7rem;
  flex-shrink: 0;
}

.flex-1 {
  flex: 1;
}

.form-group,
.picker-section {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

label {
  font-size: 0.85rem;
  font-weight: 600;
  color: var(--text-secondary);
}

.optional-label,
.locked-note {
  font-weight: 400;
  color: var(--text-muted);
  font-size: 0.8rem;
}

input[type="text"],
input[type="number"] {
  background: var(--surface-input);
  border: 1px solid var(--border-color);
  border-radius: var(--radius-sm);
  padding: 10px 12px;
  color: var(--text-primary);
  font-family: inherit;
  font-size: 0.95rem;
  width: 100%;
}

input:focus {
  outline: none;
  border-color: var(--picker-accent, var(--accent-primary));
}

.icon-grid {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.icon-btn {
  width: 36px;
  height: 36px;
  border-radius: var(--radius-sm);
  background: var(--surface-subtle);
  border: 1px solid transparent;
  font-size: 1.15rem;
  display: flex;
  align-items: center;
  justify-content: center;
}

.icon-btn.active {
  border-color: var(--picker-accent);
  background: var(--surface-hover);
  transform: scale(1.08);
}

.color-grid {
  display: flex;
  gap: 10px;
  flex-wrap: wrap;
}

.color-swatch {
  width: 28px;
  height: 28px;
  border-radius: 50%;
  border: 2px solid transparent;
}

.color-swatch.active {
  border-color: var(--text-primary);
  transform: scale(1.18);
}

.mode-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 8px;
}

.mode-card {
  padding: 10px;
  border-radius: var(--radius-sm);
  background: var(--surface-subtle);
  border: 1px solid var(--border-color);
  text-align: left;
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.mode-card.active {
  border-color: var(--picker-accent);
  background: var(--surface-hover);
}

.mode-card.disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

.mode-title {
  font-size: 0.88rem;
  font-weight: 700;
  color: var(--text-primary);
}

.mode-desc {
  font-size: 0.74rem;
  color: var(--text-secondary);
}

.direction-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
}

.dir-btn {
  padding: 10px 12px;
  border-radius: var(--radius-sm);
  background: var(--surface-subtle);
  border: 1px solid var(--border-color);
  text-align: left;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.dir-btn strong {
  font-size: 0.88rem;
  color: var(--text-primary);
}

.dir-btn span {
  font-size: 0.75rem;
  color: var(--text-secondary);
  line-height: 1.3;
}

.dir-btn.active {
  border-color: var(--picker-accent);
  background: var(--surface-hover);
}

.field-row {
  display: grid;
  grid-template-columns: 1fr 1fr 90px;
  gap: 10px;
}

.chips-wrap {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 4px 10px;
  border-radius: 99px;
  background: var(--surface-subtle);
  border: 1px solid var(--border-color);
  font-size: 0.82rem;
  color: var(--text-primary);
}

.chip button {
  background: transparent;
  color: var(--text-muted);
  font-size: 0.95rem;
}

.add-row {
  display: flex;
  gap: 8px;
}

.plan-header-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.weekly-total-pill {
  font-size: 0.8rem;
  font-weight: 700;
  color: var(--picker-accent);
  background: var(--surface-subtle);
  padding: 2px 10px;
  border-radius: 99px;
}

.default-week-grid {
  display: grid;
  grid-template-columns: repeat(7, 1fr);
  gap: 6px;
}

.day-slot {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  padding: 8px 4px;
  border-radius: var(--radius-sm);
  background: var(--surface-subtle);
  border: 1px solid var(--border-color);
}

.slot-day {
  font-size: 0.72rem;
  font-weight: 700;
  text-transform: uppercase;
  color: var(--text-secondary);
}

.slot-number {
  text-align: center;
  padding: 6px 2px !important;
  font-size: 0.9rem !important;
  font-weight: 700;
}

.slot-text {
  padding: 5px 4px !important;
  font-size: 0.72rem !important;
  text-align: center;
}

.off-toggle {
  display: flex;
  align-items: center;
  gap: 3px;
  font-size: 0.72rem;
  color: var(--text-muted);
  cursor: pointer;
}

.form-error {
  color: var(--accent-danger);
  font-size: 0.88rem;
  font-weight: 600;
}

.modal-footer {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
  padding-top: 8px;
  border-top: 1px solid var(--border-color);
}

@media (max-width: 640px) {
  .mode-grid,
  .direction-grid,
  .field-row {
    grid-template-columns: 1fr;
  }

  .default-week-grid {
    grid-template-columns: repeat(4, 1fr);
  }
}
</style>
