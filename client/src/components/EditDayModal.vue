<script setup>
import { ref, reactive, watch, computed } from 'vue';
import { getLocalTodayId } from '../utils/dateHelpers';

const props = defineProps({
    isOpen: Boolean,
    dayData: Object,
    tracker: {
        type: Object,
        default: () => ({ mode: 'activity', direction: 'at_least', unit: 'units', step: 1, suggestions: [] })
    }
});

const emit = defineEmits(['close', 'save']);

const formState = reactive({
    isOffDay: false,
    plannedTarget: 0,
    actualValue: null,
    logged: false,
    plannedActivity: '',
    extras: [],
    note: ''
});

const newExtra = ref('');
const showSuggestions = ref(false);

const mode = computed(() => props.tracker?.mode || 'activity');
const isFuture = computed(() => props.dayData?.id > getLocalTodayId());

const filteredSuggestions = computed(() => {
    if (mode.value !== 'activity') return [];
    const list = props.tracker?.suggestions || [];
    const query = formState.plannedActivity.toLowerCase().trim();
    if (!showSuggestions.value) return [];
    if (!query) return list.slice(0, 6);
    return list
        .filter(name => name.toLowerCase().includes(query) && name.toLowerCase() !== query)
        .slice(0, 6);
});

watch(
    () => [props.isOpen, props.dayData],
    ([open, data]) => {
        if (!open || !data) return;
        formState.isOffDay = Boolean(data.isOffDay);
        formState.plannedTarget = Number(data.plannedTarget ?? 0);
        formState.actualValue = data.actualValue !== null && data.actualValue !== undefined ? Number(data.actualValue) : null;
        formState.logged = Boolean(data.logged);
        formState.plannedActivity = data.plannedActivity || '';
        formState.extras = [...(data.extras || [])];
        formState.note = data.note || '';
        newExtra.value = '';
    },
    { immediate: true }
);

const selectSuggestion = (name) => {
    formState.plannedActivity = name;
    showSuggestions.value = false;
};

const hideSuggestions = () => {
    setTimeout(() => {
        showSuggestions.value = false;
    }, 180);
};

const addExtra = () => {
    if (newExtra.value.trim()) {
        formState.extras.push(newExtra.value.trim());
        newExtra.value = '';
    }
};

const removeExtra = (index) => {
    formState.extras.splice(index, 1);
};

const clearLogged = () => {
    formState.logged = false;
    formState.actualValue = null;
};

const save = () => {
    const payload = {
        id: props.dayData.id,
        isOffDay: formState.isOffDay,
        note: formState.note.trim()
    };

    if (mode.value === 'count') {
        payload.plannedTarget = Math.max(0, Number(formState.plannedTarget) || 0);
        if (!isFuture.value) {
            if (formState.logged || (formState.actualValue !== null && formState.actualValue !== '')) {
                payload.logged = true;
                payload.actualValue = Math.max(0, Number(formState.actualValue) || 0);
            } else {
                payload.logged = false;
                payload.actualValue = null;
            }
        }
    } else if (mode.value === 'activity') {
        payload.plannedActivity = formState.plannedActivity.trim();
        payload.extras = [...formState.extras];
    }

    emit('save', payload);
    emit('close');
};
</script>

<template>
  <div v-if="isOpen && dayData" class="modal-backdrop" @click.self="$emit('close')">
    <div class="modal glass-panel" :style="{ '--modal-accent': tracker?.color || '#10b981' }">
      <div class="modal-header">
        <div>
          <h2>{{ dayData.dayName }} — {{ dayData.id }}</h2>
          <span class="modal-sub">{{ tracker?.icon }} {{ tracker?.name }}</span>
        </div>
        <button class="close-btn" @click="$emit('close')" aria-label="Close">×</button>
      </div>

      <div class="modal-body">
        <label class="checkbox-label">
          <input type="checkbox" v-model="formState.isOffDay" />
          <span>{{ mode === 'activity' ? 'Mark as Rest Day' : 'Mark as Off Day (neutral for streaks)' }}</span>
        </label>

        <!-- COUNT MODE FIELDS -->
        <template v-if="mode === 'count'">
          <div class="form-group" :class="{ disabled: formState.isOffDay }">
            <label>
              {{ tracker.direction === 'at_most' ? `Planned Limit (${tracker.unit})` : `Daily Target (${tracker.unit})` }}
            </label>
            <input
              type="number"
              min="0"
              :step="tracker.step || 1"
              v-model.number="formState.plannedTarget"
              :disabled="formState.isOffDay"
              class="mono"
            />
          </div>

          <div v-if="!isFuture" class="form-group" :class="{ disabled: formState.isOffDay }">
            <div class="label-row">
              <label>Actual Logged ({{ tracker.unit }})</label>
              <button v-if="formState.logged" type="button" class="clear-link" @click="clearLogged">
                Clear log
              </button>
            </div>
            <input
              type="number"
              min="0"
              :step="tracker.step || 1"
              v-model="formState.actualValue"
              @input="formState.logged = formState.actualValue !== '' && formState.actualValue !== null"
              :disabled="formState.isOffDay"
              placeholder="Not logged yet"
              class="mono"
            />
          </div>
        </template>

        <!-- ACTIVITY MODE FIELDS -->
        <template v-if="mode === 'activity'">
          <div class="form-group" :class="{ disabled: formState.isOffDay }">
            <label>Planned Activity</label>
            <div class="autocomplete-wrapper">
              <input
                type="text"
                v-model="formState.plannedActivity"
                placeholder="e.g. 5k Run, Upper Body Lift..."
                :disabled="formState.isOffDay"
                @focus="showSuggestions = true"
                @blur="hideSuggestions"
              />
              <div v-if="filteredSuggestions.length" class="suggestions glass-panel">
                <div
                  v-for="name in filteredSuggestions"
                  :key="name"
                  class="suggestion-item"
                  @mousedown.prevent="selectSuggestion(name)"
                >
                  {{ name }}
                </div>
              </div>
            </div>
          </div>

          <div class="form-group">
            <label>Bonus / Extra Activities</label>
            <div v-if="formState.extras.length" class="extras-list">
              <div v-for="(extra, idx) in formState.extras" :key="idx" class="extra-tag">
                {{ extra }}
                <span @click="removeExtra(idx)" class="remove-extra">×</span>
              </div>
            </div>
            <div class="add-extra">
              <input
                type="text"
                v-model="newExtra"
                placeholder="Add bonus activity (e.g. Walk, Stretching)"
                @keyup.enter="addExtra"
              />
              <button type="button" @click="addExtra" class="btn-secondary">+</button>
            </div>
          </div>
        </template>

        <!-- NOTE (ALL MODES) -->
        <div class="form-group">
          <label>Daily Note <span class="opt">(optional)</span></label>
          <textarea
            v-model="formState.note"
            rows="2"
            maxlength="300"
            placeholder="How did today feel? Any context worth remembering..."
          ></textarea>
        </div>
      </div>

      <div class="modal-footer">
        <button class="btn-secondary" @click="$emit('close')">Cancel</button>
        <button class="btn-primary" :style="{ backgroundColor: tracker?.color || '#10b981' }" @click="save">
          Save Day
        </button>
      </div>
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
  z-index: 1400;
}

.modal {
  width: 100%;
  max-width: 480px;
  background: var(--surface-solid);
  border: 1px solid var(--glass-border-strong);
}

.modal-header {
  padding: 18px 20px;
  border-bottom: 1px solid var(--border-color);
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
}

.modal-header h2 {
  font-size: 1.2rem;
}

.modal-sub {
  font-size: 0.84rem;
  color: var(--text-secondary);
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
  padding: 20px;
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.checkbox-label {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 0.92rem;
  font-weight: 600;
  color: var(--text-primary);
  cursor: pointer;
}

.form-group {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.form-group.disabled {
  opacity: 0.45;
  pointer-events: none;
}

.label-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.clear-link {
  background: transparent;
  color: var(--accent-danger);
  font-size: 0.78rem;
  font-weight: 600;
}

label {
  font-size: 0.84rem;
  font-weight: 600;
  color: var(--text-secondary);
}

.opt {
  font-weight: 400;
  color: var(--text-muted);
}

input[type="text"],
input[type="number"],
textarea {
  background: var(--surface-input);
  border: 1px solid var(--border-color);
  border-radius: var(--radius-sm);
  padding: 10px 12px;
  color: var(--text-primary);
  font-family: inherit;
  font-size: 0.95rem;
  width: 100%;
}

input:focus,
textarea:focus {
  outline: none;
  border-color: var(--modal-accent);
}

.autocomplete-wrapper {
  position: relative;
}

.suggestions {
  position: absolute;
  top: calc(100% + 4px);
  left: 0;
  right: 0;
  background: var(--surface-solid);
  border: 1px solid var(--glass-border-strong);
  z-index: 20;
  overflow: hidden;
}

.suggestion-item {
  padding: 10px 12px;
  cursor: pointer;
  font-size: 0.92rem;
  color: var(--text-primary);
}

.suggestion-item:hover {
  background: var(--surface-hover);
}

.extras-list {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.extra-tag {
  background: var(--surface-subtle);
  color: var(--accent-secondary);
  padding: 4px 10px;
  border-radius: 99px;
  font-size: 0.84rem;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  border: 1px solid var(--border-color);
}

.remove-extra {
  cursor: pointer;
  font-weight: 700;
}

.add-extra {
  display: flex;
  gap: 8px;
}

.modal-footer {
  padding: 16px 20px;
  border-top: 1px solid var(--border-color);
  display: flex;
  justify-content: flex-end;
  gap: 10px;
}
</style>
