<script setup>
import { computed } from 'vue';
import {
    Activity,
    Award,
    Bike,
    BookOpen,
    Brain,
    Calendar,
    CheckCircle2,
    Coffee,
    Droplets,
    Dumbbell,
    Flame,
    Footprints,
    Heart,
    Moon,
    Music,
    PenLine,
    Pill,
    Smartphone,
    Target,
    Timer,
    TrendingDown,
    TrendingUp,
    Utensils,
    Wine,
    Zap
} from 'lucide-vue-next';

const props = defineProps({
    name: { type: String, default: 'target' },
    size: { type: [Number, String], default: 18 },
    strokeWidth: { type: [Number, String], default: 1.9 }
});

const ICON_MAP = {
    'wine': Wine,
    'dumbbell': Dumbbell,
    'book-open': BookOpen,
    'droplets': Droplets,
    'brain': Brain,
    'smartphone': Smartphone,
    'flame': Flame,
    'footprints': Footprints,
    'bike': Bike,
    'coffee': Coffee,
    'moon': Moon,
    'music': Music,
    'target': Target,
    'activity': Activity,
    'heart': Heart,
    'timer': Timer,
    'pen-line': PenLine,
    'utensils': Utensils,
    'pill': Pill,
    'zap': Zap,
    'award': Award,
    'calendar': Calendar,
    'check-circle': CheckCircle2,
    'trending-down': TrendingDown,
    'trending-up': TrendingUp,
    // Legacy emoji fallbacks so existing saved trackers render cleanly
    '🍷': Wine,
    '🏋️': Dumbbell,
    '📚': BookOpen,
    '💧': Droplets,
    '🧘': Brain,
    '🏃': Footprints,
    '🎸': Music,
    '📵': Smartphone,
    '🥗': Utensils,
    '💤': Moon,
    '✍️': PenLine,
    '💊': Pill,
    '🚶': Footprints,
    '☕': Coffee,
    '🎯': Target,
    '⭐': Target
};

const iconComponent = computed(() => ICON_MAP[props.name] || Target);
</script>

<template>
  <component :is="iconComponent" :size="Number(size)" :stroke-width="Number(strokeWidth)" />
</template>
