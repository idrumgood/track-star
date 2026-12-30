<script setup>
import { X } from 'lucide-vue-next';
import { useToast } from '../composables/useToast';
import TrackerIcon from './TrackerIcon.vue';

const { toasts, dismissToast } = useToast();
</script>

<template>
  <div class="toast-host" aria-live="polite">
    <transition-group name="toast-slide">
      <div
        v-for="toast in toasts"
        :key="toast.id"
        class="toast-card"
        :class="`tone-${toast.tone}`"
        :style="toast.color ? { '--toast-accent': toast.color } : {}"
        @click="dismissToast(toast.id)"
      >
        <div class="toast-icon">
          <TrackerIcon :name="toast.icon" :size="18" />
        </div>
        <div class="toast-body">
          <div class="toast-title">{{ toast.title }}</div>
          <div class="toast-message">{{ toast.message }}</div>
        </div>
        <button class="toast-close" @click.stop="dismissToast(toast.id)" aria-label="Dismiss">
          <X :size="15" />
        </button>
      </div>
    </transition-group>
  </div>
</template>

<style scoped>
.toast-host {
  position: fixed;
  bottom: 20px;
  right: 20px;
  z-index: 2000;
  display: flex;
  flex-direction: column;
  gap: 8px;
  max-width: 340px;
  width: calc(100vw - 32px);
  pointer-events: none;
}

.toast-card {
  pointer-events: auto;
  display: flex;
  align-items: flex-start;
  gap: 12px;
  padding: 12px 14px;
  background: var(--surface-card);
  border: 1px solid var(--border-strong);
  border-left: 3px solid var(--toast-accent, var(--accent-primary));
  border-radius: var(--radius-sm);
  cursor: pointer;
}

.toast-card.tone-gentle {
  border-left-color: var(--accent-warning);
}

.toast-card.tone-zero {
  border-left-color: var(--accent-primary);
}

.toast-icon {
  color: var(--toast-accent, var(--accent-primary));
  flex-shrink: 0;
  margin-top: 2px;
  display: flex;
}

.toast-card.tone-gentle .toast-icon {
  color: var(--accent-warning);
}

.toast-body {
  flex: 1;
  min-width: 0;
}

.toast-title {
  font-weight: 700;
  font-size: 0.88rem;
  color: var(--text-primary);
}

.toast-message {
  font-size: 0.8rem;
  color: var(--text-secondary);
  line-height: 1.4;
  margin-top: 2px;
}

.toast-close {
  background: transparent;
  color: var(--text-muted);
  display: flex;
  padding: 2px;
}

.toast-close:hover {
  color: var(--text-primary);
}

.toast-slide-enter-active,
.toast-slide-leave-active {
  transition: opacity 0.2s ease, transform 0.2s ease;
}

.toast-slide-enter-from {
  opacity: 0;
  transform: translateY(10px);
}

.toast-slide-leave-to {
  opacity: 0;
  transform: translateX(16px);
}

@media (max-width: 600px) {
  .toast-host {
    bottom: 12px;
    right: 12px;
    left: 12px;
    max-width: none;
  }
}
</style>
