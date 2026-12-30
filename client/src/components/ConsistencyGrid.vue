<script setup>
import { computed } from 'vue';
import { getLocalTodayId } from '../utils/dateHelpers';
import { formatUnit } from '../utils/trackerTemplates';

const props = defineProps({
    days: { type: Array, required: true },
    year: { type: Number, required: true },
    tracker: {
        type: Object,
        default: () => ({ mode: 'activity', direction: 'at_least', color: '#10b981', unit: 'units' })
    }
});

defineEmits(['year-change']);

const mode = computed(() => props.tracker?.mode || 'activity');
const direction = computed(() => props.tracker?.direction || 'at_least');
const accent = computed(() => props.tracker?.color || '#10b981');

const gridData = computed(() => {
    if (!props.year) return [];

    const startUTC = Date.UTC(props.year, 0, 1);
    const endUTC = Date.UTC(props.year, 11, 31);

    const dayMap = new Map();
    props.days.forEach(day => {
        if (day && day.id) dayMap.set(day.id, day);
    });

    const jan1 = new Date(startUTC);
    const dayOfWeek = jan1.getUTCDay();
    const diff = dayOfWeek === 0 ? 6 : dayOfWeek - 1;
    const gridStart = new Date(startUTC - diff * 86400000);

    const dec31 = new Date(endUTC);
    const lastDayOfWeek = dec31.getUTCDay();
    const lastDiff = lastDayOfWeek === 0 ? 0 : 7 - lastDayOfWeek;
    const gridEnd = new Date(endUTC + lastDiff * 86400000);

    const todayId = getLocalTodayId();
    const weeks = [];
    let currentWeek = [];
    const curr = new Date(gridStart);

    while (curr <= gridEnd) {
        const id = curr.toISOString().split('T')[0];
        const dayData = dayMap.get(id);
        const isOutOfRange = curr.getUTCFullYear() !== props.year;
        const isFuture = id > todayId;

        currentWeek.push({
            id,
            date: new Date(curr),
            data: dayData,
            isOutOfRange,
            isFuture
        });

        if (currentWeek.length === 7) {
            weeks.push(currentWeek);
            currentWeek = [];
        }
        curr.setUTCDate(curr.getUTCDate() + 1);
    }

    return weeks;
});

const getLevel = (day) => {
    if (day.isOutOfRange) return 'level-out';
    if (day.isFuture || !day.data) return 'level-0';

    const d = day.data;
    if (d.isOffDay || d.isRestDay || d.status === 'off_day') return 'level-rest';

    if (mode.value === 'count') {
        if (d.status === 'over_target') return 'level-over';
        if (d.status === 'partial') return 'level-partial';
        if (d.status === 'skipped') return 'level-skipped';
        if (d.status === 'on_target') {
            if (direction.value === 'at_most' && d.actualValue === 0) return 'level-4'; // Zero / Dry day!
            if (direction.value === 'at_least' && Number(d.actualValue) > Number(d.plannedTarget || 0)) return 'level-4';
            return 'level-2';
        }
        return 'level-0';
    }

    if (d.status === 'skipped') return 'level-skipped';
    if (d.status === 'completed') {
        const extras = d.extras ? d.extras.length : 0;
        return extras > 0 ? 'level-4' : 'level-2';
    }
    return 'level-0';
};

const formatDate = (date) => {
    return date.toLocaleDateString(undefined, {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        timeZone: 'UTC'
    });
};

const getTooltip = (day) => {
    if (day.isOutOfRange) return '';
    const dateStr = formatDate(day.date);
    if (!day.data || day.isFuture) return `${dateStr}: No data`;

    const d = day.data;
    if (d.isOffDay || d.isRestDay || d.status === 'off_day') {
        return `${dateStr}: ${mode.value === 'activity' ? 'Rest Day' : 'Off Day'}`;
    }

    if (mode.value === 'count') {
        if (!d.logged || d.actualValue === null || d.actualValue === undefined) {
            return `${dateStr}: Not logged (Plan: ${d.plannedTarget ?? 0} ${formatUnit(d.plannedTarget ?? 0, props.tracker)})`;
        }
        const statusLabel = d.status === 'on_target'
            ? (direction.value === 'at_most' && d.actualValue === 0 ? 'Zero Day' : 'On Target')
            : d.status === 'over_target' ? 'Over Plan' : 'In Progress';
        return `${dateStr}: ${d.actualValue} / ${d.plannedTarget ?? 0} ${props.tracker.unit} (${statusLabel})`;
    }

    const status = d.status || 'Pending';
    const activity = d.plannedActivity ? ` - ${d.plannedActivity}` : '';
    const extras = d.extras && d.extras.length > 0 ? ` (+${d.extras.length} extra)` : '';
    return `${dateStr}: ${status}${activity}${extras}`;
};

const weekDays = ['M', '', 'W', '', 'F', '', 'S'];

const monthLabels = computed(() => {
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    return months.map((name, i) => {
        const firstOfMonth = new Date(Date.UTC(props.year, i, 1));
        const jan1 = new Date(Date.UTC(props.year, 0, 1));
        const dayOfWeekJan1 = jan1.getUTCDay();
        const startOffset = dayOfWeekJan1 === 0 ? 6 : dayOfWeekJan1 - 1;
        const daysSinceStart = Math.floor((firstOfMonth - (jan1 - startOffset * 86400000)) / 86400000);
        const weekIndex = Math.floor(daysSinceStart / 7);
        return { name, weekIndex };
    }).filter((m, i, arr) => i === 0 || m.weekIndex !== arr[i - 1].weekIndex);
});
</script>

<template>
  <div class="consistency-container glass-panel" :style="{ '--grid-accent': accent }">
    <div class="grid-header">
      <div class="title-nav">
        <h3>Yearly Consistency Timeline</h3>
        <div class="year-nav">
          <button class="nav-btn-sm" @click="$emit('year-change', -1)">←</button>
          <span class="year-label mono">{{ year }}</span>
          <button class="nav-btn-sm" @click="$emit('year-change', 1)">→</button>
        </div>
      </div>

      <div class="legend">
        <span class="legend-item"><i class="square level-0"></i> None</span>
        <span class="legend-item"><i class="square level-rest"></i> Off</span>
        <span v-if="mode === 'count' && direction === 'at_most'" class="legend-item">
          <i class="square level-over"></i> Over
        </span>
        <span v-else class="legend-item"><i class="square level-skipped"></i> Skipped</span>
        <span class="legend-item"><i class="square level-2"></i> On Target</span>
        <span class="legend-item">
          <i class="square level-4"></i>
          {{ mode === 'count' && direction === 'at_most' ? 'Zero Day' : 'Bonus' }}
        </span>
      </div>
    </div>

    <div class="grid-wrapper">
      <div class="labels-container">
        <div class="months-labels">
          <span
            v-for="m in monthLabels"
            :key="m.name"
            :style="{ left: `${(m.weekIndex / Math.max(1, gridData.length)) * 100}%` }"
          >
            {{ m.name }}
          </span>
        </div>
        <div class="main-grid-area">
          <div class="days-labels">
            <span v-for="(label, idx) in weekDays" :key="idx">{{ label }}</span>
          </div>
          <div class="weeks-container">
            <div v-for="(week, index) in gridData" :key="index" class="week-column">
              <div
                v-for="day in week"
                :key="day.id"
                class="square"
                :class="[getLevel(day)]"
                :title="getTooltip(day)"
              ></div>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.consistency-container {
  padding: var(--spacing-lg);
  display: flex;
  flex-direction: column;
  gap: var(--spacing-md);
  overflow: hidden;
}

.grid-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: var(--spacing-md);
  flex-wrap: wrap;
}

.title-nav {
  display: flex;
  align-items: center;
  gap: var(--spacing-md);
}

.year-nav {
  display: flex;
  align-items: center;
  gap: 8px;
  background: var(--surface-subtle);
  padding: 2px 8px;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border-color);
}

.year-label {
  font-weight: 700;
  color: var(--grid-accent);
  min-width: 44px;
  text-align: center;
  font-size: 0.9rem;
}

.nav-btn-sm {
  background: none;
  color: var(--text-muted);
  font-weight: 700;
  padding: 2px 6px;
  border-radius: 4px;
}

.nav-btn-sm:hover {
  color: var(--text-primary);
  background: var(--surface-hover);
}

.grid-header h3 {
  font-size: 1rem;
  color: var(--text-secondary);
  text-transform: uppercase;
  letter-spacing: 0.06em;
  margin: 0;
}

.legend {
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 0.72rem;
  color: var(--text-muted);
  flex-wrap: wrap;
}

.legend-item {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.legend .square {
  width: 11px;
  height: 11px;
  display: inline-block;
  flex: none;
}

.grid-wrapper {
  overflow-x: auto;
  padding-bottom: 6px;
}

.labels-container {
  display: flex;
  flex-direction: column;
  min-width: fit-content;
}

.months-labels {
  position: relative;
  height: 1.2rem;
  margin-left: 20px;
  font-size: 0.7rem;
  color: var(--text-muted);
}

.months-labels span {
  position: absolute;
  white-space: nowrap;
}

.main-grid-area {
  display: flex;
  gap: 8px;
}

.days-labels {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  font-size: 0.7rem;
  color: var(--text-muted);
  padding: 2px 0;
  width: 12px;
}

.weeks-container {
  display: flex;
  gap: 3px;
  justify-content: space-between;
  width: 100%;
}

.week-column {
  display: flex;
  flex-direction: column;
  gap: 3px;
  flex: 1;
}

.square {
  width: 100%;
  aspect-ratio: 1 / 1;
  max-width: 15px;
  min-width: 9px;
  border-radius: 3px;
  background-color: var(--heatmap-empty);
  transition: transform 0.1s ease;
}

.square:hover {
  transform: scale(1.3);
  z-index: 10;
  outline: 2px solid var(--grid-accent);
  outline-offset: 1px;
}

.level-out { visibility: hidden; }
.level-0 { background-color: var(--heatmap-empty); }
.level-rest { background-color: rgba(99, 102, 241, 0.35); }
.level-skipped { background-color: rgba(244, 63, 94, 0.45); }
.level-over { background-color: rgba(245, 158, 11, 0.58); }
.level-partial { background-color: color-mix(in srgb, var(--grid-accent) 42%, transparent); }
.level-2 { background-color: var(--grid-accent); }
.level-4 {
  background-color: var(--grid-accent);
  box-shadow: 0 0 8px color-mix(in srgb, var(--grid-accent) 75%, transparent);
  filter: brightness(1.18);
}
</style>
