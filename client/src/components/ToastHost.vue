<script setup>
import { useToast } from '../composables/useToast';

const { toasts, dismissToast } = useToast();
</script>

<template>
  <div class="toast-host" aria-live="polite">
    <transition-group name="toast-slide">
      <div
        v-for="toast in toasts"
        :key="toast.id"
        class="toast-card glass-panel"
        :class="`tone-${toast.tone}`"
        :style="toast.color ? { '--toast-accent': toast.color } : {}"
        @click="dismissToast(toast.id)"
      >
        <div class="toast-icon">{{ toast.icon }}</div>
        <div class="toast-body">
          <div class="toast-title">{{ toast.title }}</div>
          <div class="toast-message">{{ toast.message }}</div>
        </div>
        <button class="toast-close" @click.stop="dismissToast(toast.id)" aria-label="Dismiss">×</button>
      </div>
    </transition-group>
  </div>
</template>

<style scoped>
.toast-host {
  position: fixed;
  bottom: 72px;
  right: 20px;
  z-index: 2000;
  display: flex;
  flex-direction: column;
  gap: 10px;
  max-width: 360px;
  width: calc(100vw - 32px);
  pointer-events: none;
}

.toast-card {
  pointer-events: auto;
  display: flex;
  align-items: flex-start;
  gap: 12px;
  padding: 14px 16px;
  border-left: 4px solid var(--toast-accent, var(--accent-primary));
  background: var(--surface-solid);
  box-shadow: var(--shadow-lg);
  cursor: pointer;
}

.toast-card.tone-gentle {
  border-left-color: var(--accent-warning);
}

.toast-card.tone-zero {
  border-left-color: var(--accent-primary);
}

.toast-icon {
  font-size: 1.5rem;
  line-height: 1;
  flex-shrink: 0;
  margin-top: 2px;
}

.toast-body {
  flex: 1;
  min-width: 0;
}

.toast-title {
  font-weight: 700;
  font-size: 0.95rem;
  color: var(--text-primary);
}

.toast-message {
  font-size: 0.85rem;
  color: var(--text-secondary);
  line-height: 1.4;
  margin-top: 2px;
}

.toast-close {
  background: transparent;
  color: var(--text-muted);
  font-size: 1.2rem;
  line-height: 1;
  padding: 0 4px;
}

.toast-close:hover {
  color: var(--text-primary);
}

.toast-slide-enter-active,
.toast-slide-leave-active {
  transition: all 0.28s cubic-bezier(0.16, 1, 0.3, 1);
}

.toast-slide-enter-from {
  opacity: 0;
  transform: translateY(16px) scale(0.96);
}

.toast-slide-leave-to {
  opacity: 0;
  transform: translateX(24px) scale(0.96);
}

@media (max-width: 600px) {
  .toast-host {
    bottom: 16px;
    right: 16px;
    left: 16px;
    max-width: none;
  }
}
</style>
