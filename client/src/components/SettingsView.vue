<script setup>
import { ref, onMounted } from 'vue';
import { Archive, Moon, Pencil, Plus, RotateCcw, Sun, Trash2 } from 'lucide-vue-next';
import { apiFetch } from '../utils/api';
import { getModeLabel } from '../utils/trackerTemplates';
import { useTheme } from '../composables/useTheme';
import { useTrackers } from '../composables/useTrackers';
import { useToast } from '../composables/useToast';
import TrackerFormModal from './TrackerFormModal.vue';
import TrackerIcon from './TrackerIcon.vue';

const props = defineProps({
    user: { type: Object, required: true }
});

const emit = defineEmits(['profile-updated']);

const { theme, setTheme } = useTheme();
const {
    activeTrackers,
    archivedTrackers,
    isLoadingTrackers,
    loadTrackers,
    createTracker,
    updateTracker,
    deleteTracker
} = useTrackers();
const { showBlip } = useToast();

const profile = ref({
    name: '',
    picture: '',
    email: '',
    settings: { theme: theme.value }
});

const isLoadingProfile = ref(true);
const isSaving = ref(false);
const message = ref({ text: '', type: '' });

const isModalOpen = ref(false);
const editingTracker = ref(null);

const fetchProfile = async () => {
    try {
        const res = await apiFetch('/api/user/profile');
        if (res.ok) {
            const data = await res.json();
            profile.value = {
                ...data,
                settings: data.settings || { theme: theme.value }
            };
        }
    } catch (e) {
        console.error('Failed to fetch profile:', e);
    } finally {
        isLoadingProfile.value = false;
    }
};

const selectTheme = async (nextTheme) => {
    setTheme(nextTheme);
    profile.value.settings = { ...(profile.value.settings || {}), theme: nextTheme };
    try {
        await apiFetch('/api/user/profile', {
            method: 'PATCH',
            body: JSON.stringify({ settings: { theme: nextTheme } })
        });
    } catch (e) {
        console.error('Failed to persist theme:', e);
    }
};

const saveProfile = async () => {
    isSaving.value = true;
    message.value = { text: '', type: '' };
    try {
        const res = await apiFetch('/api/user/profile', {
            method: 'PATCH',
            body: JSON.stringify({
                name: profile.value.name,
                picture: profile.value.picture,
                settings: { theme: theme.value }
            })
        });

        if (res.ok) {
            const updated = await res.json();
            message.value = { text: 'Profile saved.', type: 'success' };
            emit('profile-updated', updated);
        } else {
            message.value = { text: 'Failed to save profile.', type: 'error' };
        }
    } catch (e) {
        console.error('Error saving profile:', e);
        message.value = { text: 'An error occurred.', type: 'error' };
    } finally {
        isSaving.value = false;
    }
};

const openNewTracker = () => {
    editingTracker.value = null;
    isModalOpen.value = true;
};

const openEditTracker = (tracker) => {
    editingTracker.value = tracker;
    isModalOpen.value = true;
};

const handleSaveTracker = async (payload) => {
    try {
        if (editingTracker.value) {
            await updateTracker(editingTracker.value.id, payload);
            showBlip({ icon: 'check-circle', title: 'Tracker updated', message: `${payload.name} saved.`, tone: 'win' }, { color: payload.color });
        } else {
            await createTracker(payload);
            showBlip({ icon: payload.icon, title: 'Tracker created', message: `${payload.name} is ready.`, tone: 'win' }, { color: payload.color });
        }
        isModalOpen.value = false;
    } catch (e) {
        console.error('Failed to save tracker:', e);
    }
};

const toggleArchive = async (tracker) => {
    try {
        await updateTracker(tracker.id, { archived: !tracker.archived });
    } catch (e) {
        console.error('Failed to archive/restore tracker:', e);
    }
};

const handleDeleteTracker = async (tracker) => {
    if (!confirm(`Delete "${tracker.name}" and all of its logged history? This cannot be undone.`)) return;
    try {
        await deleteTracker(tracker.id, props.user.id);
    } catch (e) {
        console.error('Failed to delete tracker:', e);
    }
};

onMounted(() => {
    fetchProfile();
    loadTrackers({ includeArchived: true, force: true });
});
</script>

<template>
  <div class="settings-view">
    <header class="settings-header flat-card">
      <span class="micro-label">PREFERENCES</span>
      <h1>Settings</h1>
    </header>

    <div class="settings-grid">
      <div class="left-col">
        <section class="settings-section flat-card">
          <span class="micro-label">ACCOUNT</span>
          <h2>Profile</h2>

          <div v-if="isLoadingProfile" class="skeleton-loader"></div>
          <div v-else class="form-group">
            <label for="displayName">Display Name</label>
            <input id="displayName" v-model="profile.name" type="text" placeholder="Your name" />

            <label for="avatarUrl">Avatar URL</label>
            <input id="avatarUrl" v-model="profile.picture" type="text" placeholder="https://..." />

            <div v-if="profile.picture" class="avatar-preview">
              <img :src="profile.picture" alt="Avatar preview" />
            </div>

            <button class="btn-primary save-btn" :disabled="isSaving" @click="saveProfile">
              {{ isSaving ? 'Saving...' : 'Save Changes' }}
            </button>

            <div v-if="message.text" :class="['message', message.type]">
              {{ message.text }}
            </div>
          </div>
        </section>

        <section class="settings-section flat-card">
          <span class="micro-label">DISPLAY</span>
          <h2>Theme</h2>
          <div class="theme-grid">
            <button
              class="theme-card"
              :class="{ active: theme === 'dark' }"
              @click="selectTheme('dark')"
            >
              <Moon :size="18" />
              <strong>Dark</strong>
              <span>Matte carbon</span>
            </button>
            <button
              class="theme-card"
              :class="{ active: theme === 'light' }"
              @click="selectTheme('light')"
            >
              <Sun :size="18" />
              <strong>Light</strong>
              <span>Clean daylight</span>
            </button>
          </div>
        </section>
      </div>

      <section class="settings-section flat-card">
        <div class="section-header-row">
          <div>
            <span class="micro-label">HABITS</span>
            <h2>Manage Trackers</h2>
          </div>
          <button class="btn-primary" @click="openNewTracker">
            <Plus :size="15" /> New
          </button>
        </div>

        <div v-if="isLoadingTrackers" class="skeleton-loader"></div>

        <div v-else class="trackers-manage-list">
          <div v-if="activeTrackers.length === 0" class="empty-state">
            No active trackers yet.
          </div>

          <div
            v-for="t in activeTrackers"
            :key="t.id"
            class="tracker-row"
            :style="{ '--row-accent': t.color }"
          >
            <div class="tracker-row-info">
              <span class="row-badge">
                <TrackerIcon :name="t.icon" :size="15" />
              </span>
              <div>
                <strong>{{ t.name }}</strong>
                <span class="micro-label">{{ getModeLabel(t) }}</span>
              </div>
            </div>

            <div class="tracker-row-actions">
              <button class="icon-action" @click="openEditTracker(t)" title="Edit">
                <Pencil :size="14" />
              </button>
              <button class="icon-action" @click="toggleArchive(t)" title="Archive">
                <Archive :size="14" />
              </button>
              <button class="icon-action danger" @click="handleDeleteTracker(t)" title="Delete">
                <Trash2 :size="14" />
              </button>
            </div>
          </div>

          <template v-if="archivedTrackers.length > 0">
            <span class="micro-label archived-heading">ARCHIVED</span>
            <div
              v-for="t in archivedTrackers"
              :key="t.id"
              class="tracker-row archived"
              :style="{ '--row-accent': t.color }"
            >
              <div class="tracker-row-info">
                <span class="row-badge">
                  <TrackerIcon :name="t.icon" :size="15" />
                </span>
                <div>
                  <strong>{{ t.name }}</strong>
                  <span class="micro-label">{{ getModeLabel(t) }}</span>
                </div>
              </div>

              <div class="tracker-row-actions">
                <button class="icon-action" @click="toggleArchive(t)" title="Restore">
                  <RotateCcw :size="14" />
                </button>
                <button class="icon-action danger" @click="handleDeleteTracker(t)" title="Delete">
                  <Trash2 :size="14" />
                </button>
              </div>
            </div>
          </template>
        </div>
      </section>
    </div>

    <TrackerFormModal
      :isOpen="isModalOpen"
      :tracker="editingTracker"
      @close="isModalOpen = false"
      @save="handleSaveTracker"
    />
  </div>
</template>

<style scoped>
.settings-view {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}

.settings-header {
  padding: var(--space-5);
}

.settings-header h1 {
  font-size: 1.55rem;
  margin-top: 2px;
}

.settings-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 340px), 1fr));
  gap: var(--space-4);
  align-items: start;
}

.left-col {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
  min-width: 0;
}

.settings-section {
  padding: var(--space-5);
  min-width: 0;
}

.settings-section h2 {
  font-size: 1.15rem;
  margin: 2px 0 var(--space-4);
}

.section-header-row {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 12px;
}

.section-header-row h2 {
  margin-bottom: var(--space-4);
}

.form-group {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

label {
  font-size: 0.8rem;
  font-weight: 600;
  color: var(--text-secondary);
}

input {
  background: var(--surface-input);
  border: 1px solid var(--border-color);
  padding: 9px 11px;
  border-radius: var(--radius-sm);
  color: var(--text-primary);
  font-size: 0.9rem;
  font-family: inherit;
}

input:focus {
  border-color: var(--accent-primary);
  outline: none;
}

.avatar-preview {
  margin-top: 4px;
  width: 52px;
  height: 52px;
  border-radius: 50%;
  overflow: hidden;
  border: 1px solid var(--border-strong);
}

.avatar-preview img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.save-btn {
  margin-top: 6px;
}

.message {
  padding: 8px 10px;
  border-radius: var(--radius-xs);
  font-size: 0.84rem;
}

.message.success {
  background: rgba(22, 199, 132, 0.12);
  color: var(--accent-primary);
}

.message.error {
  background: rgba(239, 68, 68, 0.12);
  color: var(--accent-danger);
}

.theme-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
}

.theme-card {
  padding: 14px;
  border-radius: var(--radius-sm);
  background: var(--surface-raised);
  border: 1px solid var(--border-color);
  color: var(--text-secondary);
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 4px;
  text-align: left;
}

.theme-card.active {
  border-color: var(--accent-primary);
  color: var(--accent-primary);
}

.theme-card strong {
  color: var(--text-primary);
  font-size: 0.9rem;
}

.theme-card span {
  color: var(--text-muted);
  font-size: 0.76rem;
}

.trackers-manage-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.tracker-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
  padding: 10px 12px;
  border-radius: var(--radius-sm);
  background: var(--surface-raised);
  border: 1px solid var(--border-color);
  border-left: 3px solid var(--row-accent);
}

.tracker-row.archived {
  opacity: 0.6;
}

.tracker-row-info {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
  flex: 1;
}

.tracker-row-info > div {
  min-width: 0;
}

.row-badge {
  width: 30px;
  height: 30px;
  border-radius: var(--radius-xs);
  background: color-mix(in srgb, var(--row-accent) 14%, var(--surface-card));
  color: var(--row-accent);
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.tracker-row-info strong {
  display: block;
  font-size: 0.9rem;
  line-height: 1.2;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.tracker-row-actions {
  display: flex;
  gap: 4px;
  flex-shrink: 0;
}

.icon-action {
  width: 30px;
  height: 30px;
  border-radius: var(--radius-xs);
  background: var(--surface-card);
  border: 1px solid var(--border-color);
  color: var(--text-secondary);
  display: flex;
  align-items: center;
  justify-content: center;
}

.icon-action:hover {
  color: var(--text-primary);
  border-color: var(--border-strong);
}

.icon-action.danger:hover {
  color: var(--accent-danger);
  border-color: var(--accent-danger);
}

.archived-heading {
  margin-top: 10px;
}

.empty-state {
  color: var(--text-muted);
  font-size: 0.88rem;
  text-align: center;
  padding: 20px;
}

.skeleton-loader {
  height: 140px;
  background: var(--surface-raised);
  border-radius: var(--radius-sm);
}
</style>
