<script setup>
import { ref, reactive, watch, computed } from 'vue';
import { Plus, X } from 'lucide-vue-next';
import TrackerIcon from './TrackerIcon.vue';
import { getLocalTodayId } from '../utils/dateHelpers';
import { useBodyScrollLock } from '../composables/useBodyScrollLock';

const props = defineProps({
    isOpen: Boolean,
    dayData: Object,
    tracker: {
        type: Object,
        default: () => ({ mode: 'activity', direction: 'at_least', unit: 'units', step: 1, suggestions: [] })
    }
});

const emit = defineEmits(['close', 'save']);

useBodyScrollLock(() => props.isOpen);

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
    <div class="modal flat-card" :style="{ '--modal-accent': tracker?.color || '#16c784' }">
      <div class="modal-header">
        <div class="title-row">
          <span class="icon-badge">
            <TrackerIcon :name="tracker?.icon" :size="16" />
          </span>
          <div>
            <h2>{{ dayData.dayName }} · <span class="mono">{{ dayData.id }}</span></h2>
            <span class="micro-label">{{ tracker?.name }}</span>
          </div>
        </div>
        <button class="close-btn" @click="$emit('close')" aria-label="Close">
          <X :size="16" />
        </button>
      </div>

      <div class="modal-body">
        <label class="checkbox-label">
          <input type="checkbox" v-model="formState.isOffDay" />
          <span>{{ mode === 'activity' ? 'Mark as Rest Day' : 'Mark as Off Day' }}</span>
        </label>

        <template v-if="mode === 'count'">
          <div class="form-group" :class="{ disabled: formState.isOffDay }">
            <label>
              {{ tracker.direction === 'at_most' ? `Planned Cap (${tracker.unit})` : `Daily Target (${tracker.unit})` }}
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

        <template v-if="mode === 'activity'">
          <div class="form-group" :class="{ disabled: formState.isOffDay }">
            <label>Planned Session</label>
            <div class="autocomplete-wrapper">
              <input
                type="text"
                v-model="formState.plannedActivity"
                placeholder="e.g. 5k Run, Upper Body..."
                :disabled="formState.isOffDay"
                @focus="showSuggestions = true"
                @blur="hideSuggestions"
              />
              <div v-if="filteredSuggestions.length" class="suggestions flat-card">
                <div
                  v-for="name in filteredSuggestions"
                  :key="name"
                  class="suggestion-item"
                  @pointerdown.prevent="selectSuggestion(name)"
                >
                  {{ name }}
                </div>
              </div>
            </div>
          </div>

          <div class="form-group">
            <label>Bonus Activities</label>
            <div v-if="formState.extras.length" class="extras-list">
              <div v-for="(extra, idx) in formState.extras" :key="idx" class="extra-tag">
                <span>{{ extra }}</span>
                <button type="button" @click="removeExtra(idx)" class="remove-extra">
                  <X :size="12" />
                </button>
              </div>
            </div>
            <div class="add-extra">
              <input
                type="text"
                v-model="newExtra"
                placeholder="Add bonus (e.g. Walk, Mobility)"
                @keyup.enter="addExtra"
              />
              <button type="button" @click="addExtra" class="btn-secondary">
                <Plus :size="15" />
              </button>
            </div>
          </div>
        </template>

        <div class="form-group">
          <label>Note <span class="opt">(optional)</span></label>
          <textarea
            v-model="formState.note"
            rows="2"
            maxlength="300"
            placeholder="Quick context or reflection..."
          ></textarea>
        </div>
      </div>

      <div class="modal-footer">
        <button class="btn-secondary" @click="$emit('close')">Cancel</button>
        <button class="btn-primary save-accent" :style="{ backgroundColor: tracker?.color || '#16c784' }" @click="save">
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
  background: rgba(0, 0, 0, 0.72);
  display: flex;
  justify-content: center;
  align-items: center;
  padding: 16px;
  z-index: 1400;
  overscroll-behavior: contain;
  touch-action: none;
}

.modal {
  width: 100%;
  max-width: 460px;
  max-height: 90vh;
  max-height: 90dvh;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  background: var(--surface-card);
  border: 1px solid var(--border-strong);
}

.modal-header {
  padding: 16px 20px;
  border-bottom: 1px solid var(--border-color);
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-shrink: 0;
}

.title-row {
  display: flex;
  align-items: center;
  gap: 10px;
}

.icon-badge {
  width: 32px;
  height: 32px;
  border-radius: var(--radius-xs);
  background: color-mix(in srgb, var(--modal-accent) 14%, var(--surface-raised));
  color: var(--modal-accent);
  display: flex;
  align-items: center;
  justify-content: center;
}

.modal-header h2 {
  font-size: 1.08rem;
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
  padding: 18px 20px;
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  -webkit-overflow-scrolling: touch;
  overscroll-behavior: contain;
  touch-action: pan-y;
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.checkbox-label {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 0.88rem;
  font-weight: 600;
  color: var(--text-primary);
  cursor: pointer;
}

.form-group {
  display: flex;
  flex-direction: column;
  gap: 5px;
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
  font-size: 0.76rem;
  font-weight: 600;
}

label {
  font-size: 0.8rem;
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
  padding: 9px 11px;
  color: var(--text-primary);
  font-family: inherit;
  font-size: 0.9rem;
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
  background: var(--surface-card);
  border: 1px solid var(--border-strong);
  z-index: 20;
  overflow: hidden;
}

.suggestion-item {
  padding: 9px 12px;
  cursor: pointer;
  font-size: 0.88rem;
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
  background: var(--surface-raised);
  color: var(--text-primary);
  padding: 3px 8px;
  border-radius: var(--radius-xs);
  font-size: 0.8rem;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  border: 1px solid var(--border-color);
}

.remove-extra {
  background: transparent;
  color: var(--text-muted);
  display: flex;
}

.add-extra {
  display: flex;
  gap: 8px;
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
</style>
