<script setup>
import { ref, onMounted } from 'vue';
import { apiFetch } from '../utils/api';
import { getModeLabel } from '../utils/trackerTemplates';
import { useTheme } from '../composables/useTheme';
import { useTrackers } from '../composables/useTrackers';
import { useToast } from '../composables/useToast';
import TrackerFormModal from './TrackerFormModal.vue';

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
            message.value = { text: 'Profile saved!', type: 'success' };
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
            showBlip({ icon: '✅', title: 'Tracker updated', message: `${payload.name} saved.`, tone: 'win' }, { color: payload.color });
        } else {
            await createTracker(payload);
            showBlip({ icon: payload.icon, title: 'Tracker created', message: `${payload.name} is ready!`, tone: 'win' }, { color: payload.color });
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
    <header class="glass-panel">
      <h1>Settings</h1>
      <p>Manage your profile, theme, and trackers.</p>
    </header>

    <div class="settings-grid">
      <!-- Profile & Theme Column -->
      <div class="left-col">
        <section class="settings-section glass-panel">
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

        <section class="settings-section glass-panel">
          <h2>Appearance</h2>
          <p class="subtitle">Choose how Track Star looks on your device.</p>
          <div class="theme-grid">
            <button
              class="theme-card"
              :class="{ active: theme === 'dark' }"
              @click="selectTheme('dark')"
            >
              <span class="theme-emoji">🌙</span>
              <strong>Dark Mode</strong>
              <span>Deep slate & crisp accents</span>
            </button>
            <button
              class="theme-card"
              :class="{ active: theme === 'light' }"
              @click="selectTheme('light')"
            >
              <span class="theme-emoji">☀️</span>
              <strong>Light Mode</strong>
              <span>Warm daylight porcelain</span>
            </button>
          </div>
        </section>
      </div>

      <!-- Manage Trackers Column -->
      <section class="settings-section glass-panel">
        <div class="section-header-row">
          <div>
            <h2>Your Trackers</h2>
            <p class="subtitle">Edit schedules, archive pauses, or add new habits.</p>
          </div>
          <button class="btn-primary" @click="openNewTracker">+ New</button>
        </div>

        <div v-if="isLoadingTrackers" class="skeleton-loader"></div>

        <div v-else class="trackers-manage-list">
          <div v-if="activeTrackers.length === 0" class="empty-state">
            No active trackers yet. Click "+ New" to create one.
          </div>

          <div
            v-for="t in activeTrackers"
            :key="t.id"
            class="tracker-row"
            :style="{ '--row-accent': t.color }"
          >
            <div class="tracker-row-info">
              <span class="row-dot"></span>
              <span class="row-icon">{{ t.icon }}</span>
              <div>
                <strong>{{ t.name }}</strong>
                <span class="row-meta">{{ getModeLabel(t) }}</span>
              </div>
            </div>

            <div class="tracker-row-actions">
              <button class="row-btn" @click="openEditTracker(t)">Edit</button>
              <button class="row-btn" @click="toggleArchive(t)">Archive</button>
              <button class="row-btn danger" @click="handleDeleteTracker(t)">Delete</button>
            </div>
          </div>

          <!-- Archived Trackers -->
          <template v-if="archivedTrackers.length > 0">
            <h3 class="archived-heading">Archived</h3>
            <div
              v-for="t in archivedTrackers"
              :key="t.id"
              class="tracker-row archived"
              :style="{ '--row-accent': t.color }"
            >
              <div class="tracker-row-info">
                <span class="row-dot"></span>
                <span class="row-icon">{{ t.icon }}</span>
                <div>
                  <strong>{{ t.name }}</strong>
                  <span class="row-meta">{{ getModeLabel(t) }}</span>
                </div>
              </div>

              <div class="tracker-row-actions">
                <button class="row-btn" @click="toggleArchive(t)">Restore</button>
                <button class="row-btn danger" @click="handleDeleteTracker(t)">Delete</button>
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
  gap: var(--spacing-md);
}

header {
  padding: 20px 24px;
}

header h1 {
  font-size: 1.8rem;
}

header p {
  color: var(--text-secondary);
  margin-top: 2px;
}

.settings-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(340px, 1fr));
  gap: var(--spacing-md);
  align-items: start;
}

.left-col {
  display: flex;
  flex-direction: column;
  gap: var(--spacing-md);
}

.settings-section {
  padding: 22px 24px;
}

.settings-section h2 {
  font-size: 1.3rem;
  color: var(--accent-primary);
  margin-bottom: 6px;
}

.section-header-row {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 12px;
  margin-bottom: 14px;
}

.subtitle {
  font-size: 0.88rem;
  color: var(--text-secondary);
  margin-bottom: 14px;
}

.form-group {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

label {
  font-size: 0.86rem;
  font-weight: 600;
  color: var(--text-secondary);
}

input {
  background: var(--surface-input);
  border: 1px solid var(--border-color);
  padding: 10px 12px;
  border-radius: var(--radius-sm);
  color: var(--text-primary);
  font-size: 0.95rem;
  font-family: inherit;
}

input:focus {
  border-color: var(--accent-primary);
  outline: none;
}

.avatar-preview {
  margin-top: 4px;
  width: 58px;
  height: 58px;
  border-radius: 50%;
  overflow: hidden;
  border: 2px solid var(--accent-primary);
}

.avatar-preview img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.save-btn {
  margin-top: 8px;
}

.message {
  padding: 9px;
  border-radius: var(--radius-sm);
  font-size: 0.88rem;
  text-align: center;
}

.message.success {
  background: rgba(16, 185, 129, 0.14);
  color: var(--accent-primary);
}

.message.error {
  background: rgba(244, 63, 94, 0.14);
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
  background: var(--surface-subtle);
  border: 1px solid var(--border-color);
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 4px;
  text-align: left;
}

.theme-card.active {
  border-color: var(--accent-primary);
  background: rgba(16, 185, 129, 0.12);
}

.theme-emoji { font-size: 1.4rem; }
.theme-card strong { color: var(--text-primary); font-size: 0.92rem; }
.theme-card span:last-child { color: var(--text-secondary); font-size: 0.78rem; }

.trackers-manage-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.tracker-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  padding: 12px 14px;
  border-radius: var(--radius-sm);
  background: var(--surface-subtle);
  border: 1px solid var(--border-color);
  flex-wrap: wrap;
}

.tracker-row.archived {
  opacity: 0.65;
}

.tracker-row-info {
  display: flex;
  align-items: center;
  gap: 10px;
}

.row-dot {
  width: 9px;
  height: 9px;
  border-radius: 50%;
  background: var(--row-accent);
}

.row-icon {
  font-size: 1.35rem;
}

.tracker-row-info strong {
  display: block;
  font-size: 0.95rem;
}

.row-meta {
  font-size: 0.76rem;
  color: var(--text-secondary);
}

.tracker-row-actions {
  display: flex;
  gap: 6px;
}

.row-btn {
  padding: 5px 10px;
  border-radius: 6px;
  font-size: 0.78rem;
  font-weight: 600;
  background: var(--surface-solid);
  color: var(--text-primary);
  border: 1px solid var(--border-color);
}

.row-btn:hover {
  background: var(--surface-hover);
}

.row-btn.danger {
  color: var(--accent-danger);
  border-color: rgba(244, 63, 94, 0.25);
}

.row-btn.danger:hover {
  background: var(--accent-danger);
  color: #ffffff;
}

.archived-heading {
  margin-top: 12px;
  font-size: 0.82rem;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: var(--text-muted);
}

.empty-state {
  color: var(--text-muted);
  font-style: italic;
  text-align: center;
  padding: 20px;
}

.skeleton-loader {
  height: 160px;
  background: var(--surface-subtle);
  border-radius: var(--radius-sm);
  animation: pulse 1.4s infinite ease-in-out;
}

@keyframes pulse {
  0%, 100% { opacity: 0.35; }
  50% { opacity: 0.7; }
}
</style>
