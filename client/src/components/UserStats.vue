<script setup>
import { ref, onMounted, watch, computed } from 'vue';
import { BarChart3 } from 'lucide-vue-next';
import { Doughnut, Bar } from 'vue-chartjs';
import {
    Chart as ChartJS,
    Title,
    Tooltip,
    Legend,
    ArcElement,
    CategoryScale,
    LinearScale,
    BarElement
} from 'chart.js';
import ConsistencyGrid from './ConsistencyGrid.vue';
import TrackerIcon from './TrackerIcon.vue';
import { apiFetch } from '../utils/api';
import { getLocalTodayId } from '../utils/dateHelpers';
import { getMonthFromCache, saveMonthToCache } from '../utils/statsCache';
import { calculateStats } from '../utils/statsCalculator';
import { useTrackers } from '../composables/useTrackers';
import { useTheme } from '../composables/useTheme';

ChartJS.register(Title, Tooltip, Legend, ArcElement, CategoryScale, LinearScale, BarElement);

const props = defineProps({
    user: { type: Object, required: true }
});

const { activeTrackers, loadTrackers } = useTrackers();
const { theme } = useTheme();

const selectedTrackerId = ref(null);
const stats = ref(null);
const isLoading = ref(true);
const yearDays = ref([]);
const selectedYear = ref(new Date().getFullYear());

const todayId = getLocalTodayId();
const defaultStartDate = (() => {
    const d = new Date();
    d.setDate(d.getDate() - 30);
    return getLocalTodayId(d);
})();

const endDate = ref(sessionStorage.getItem('stats_end_date') || todayId);
const startDate = ref(sessionStorage.getItem('stats_start_date') || defaultStartDate);

const selectedTracker = computed(() =>
    activeTrackers.value.find(t => t.id === selectedTrackerId.value) || activeTrackers.value[0] || null
);

const applyRangePreset = (days) => {
    const now = new Date();
    endDate.value = getLocalTodayId(now);
    if (days === 'ytd') {
        startDate.value = `${now.getFullYear()}-01-01`;
    } else {
        const start = new Date(now);
        start.setDate(start.getDate() - days);
        startDate.value = getLocalTodayId(start);
    }
};

const fetchAndCalculate = async () => {
    if (!props.user || !selectedTracker.value) {
        isLoading.value = false;
        stats.value = null;
        return;
    }

    isLoading.value = true;
    const tracker = selectedTracker.value;
    const year = selectedYear.value;
    const monthsNeeded = new Set();

    for (let m = 1; m <= 12; m++) {
        monthsNeeded.add(`${year}-${String(m).padStart(2, '0')}`);
    }

    const startRange = new Date(`${startDate.value}T12:00:00Z`);
    const endRange = new Date(`${endDate.value}T12:00:00Z`);
    const curr = new Date(Date.UTC(startRange.getUTCFullYear(), startRange.getUTCMonth(), 1));
    const endMonth = new Date(Date.UTC(endRange.getUTCFullYear(), endRange.getUTCMonth(), 1));

    while (curr <= endMonth) {
        monthsNeeded.add(`${curr.getUTCFullYear()}-${String(curr.getUTCMonth() + 1).padStart(2, '0')}`);
        curr.setUTCMonth(curr.getUTCMonth() + 1);
    }

    const allMonths = [...monthsNeeded].sort();
    const monthsData = [];
    const missingMonths = [];

    allMonths.forEach(monthId => {
        const cached = getMonthFromCache(props.user.id, tracker.id, monthId);
        if (cached) {
            monthsData.push(...cached);
        } else {
            missingMonths.push(monthId);
        }
    });

    if (missingMonths.length > 0) {
        try {
            const first = missingMonths[0];
            const last = missingMonths[missingMonths.length - 1];
            const startStr = `${first}-01`;
            const [y, m] = last.split('-').map(Number);
            const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
            const endStr = `${last}-${String(lastDay).padStart(2, '0')}`;

            const res = await apiFetch(
                `/api/trackers/${tracker.id}/stats?start=${startStr}&end=${endStr}&today=${getLocalTodayId()}`
            );
            if (res.ok) {
                const data = await res.json();
                const fetchedDays = data.rawDays || [];
                missingMonths.forEach(monthId => {
                    const monthDays = fetchedDays.filter(d => d.id.startsWith(monthId));
                    saveMonthToCache(props.user.id, tracker.id, monthId, monthDays);
                    monthsData.push(...monthDays);
                });
            }
        } catch (e) {
            console.error('Failed to fetch tracker stats:', e);
        }
    }

    const yearPrefix = `${year}-`;
    yearDays.value = monthsData.filter(d => d.id.startsWith(yearPrefix));
    stats.value = calculateStats(monthsData, startDate.value, endDate.value, tracker, getLocalTodayId());
    isLoading.value = false;
};

onMounted(async () => {
    await loadTrackers({ includeArchived: true });
    if (activeTrackers.value.length > 0 && !selectedTrackerId.value) {
        selectedTrackerId.value = activeTrackers.value[0].id;
    }
    await fetchAndCalculate();
});

watch([startDate, endDate, selectedYear, selectedTrackerId], () => {
    sessionStorage.setItem('stats_start_date', startDate.value);
    sessionStorage.setItem('stats_end_date', endDate.value);
    fetchAndCalculate();
});

const handleYearChange = (offset) => {
    selectedYear.value += offset;
};

const chartTextColor = computed(() => (theme.value === 'light' ? '#272c36' : '#c9ced8'));
const chartTickColor = computed(() => (theme.value === 'light' ? '#586070' : '#7c8494'));
const chartGridColor = computed(() => (theme.value === 'light' ? '#e5e8ee' : '#22262e'));

const plannedVsActualChartData = computed(() => {
    if (!stats.value || !selectedTracker.value || selectedTracker.value.mode !== 'count') return null;
    if (!stats.value.weeklyTrend.length) return null;

    return {
        labels: stats.value.weeklyTrend.map(w => w.label),
        datasets: [
            {
                label: `Planned (${selectedTracker.value.unit})`,
                data: stats.value.weeklyTrend.map(w => w.planned),
                backgroundColor: theme.value === 'light' ? '#d4d8e2' : '#2c313c',
                borderRadius: 3
            },
            {
                label: `Actual (${selectedTracker.value.unit})`,
                data: stats.value.weeklyTrend.map(w => w.actual),
                backgroundColor: selectedTracker.value.color || '#16c784',
                borderRadius: 3
            }
        ]
    };
});

const dayOfWeekChartData = computed(() => {
    if (!stats.value || !selectedTracker.value) return null;
    const isCount = selectedTracker.value.mode === 'count';

    return {
        labels: stats.value.dayOfWeekBreakdown.map(d => d.label),
        datasets: [
            {
                label: isCount ? `Avg ${selectedTracker.value.unit}` : 'Completion %',
                data: stats.value.dayOfWeekBreakdown.map(d => (isCount ? d.average : d.winRate)),
                backgroundColor: selectedTracker.value.color || '#267fe8',
                borderRadius: 3
            }
        ]
    };
});

const activityChartData = computed(() => {
    if (!stats.value || !stats.value.activities.length) return null;
    const top = stats.value.activities.slice(0, 5);
    const otherCount = stats.value.activities.slice(5).reduce((acc, c) => acc + c.count, 0);

    const labels = top.map(a => a.name);
    const data = top.map(a => a.count);
    if (otherCount > 0) {
        labels.push('Other');
        data.push(otherCount);
    }

    return {
        labels,
        datasets: [{
            data,
            backgroundColor: ['#16c784', '#267fe8', '#fc4c02', '#f59e0b', '#8b5cf6', '#64748b'],
            borderWidth: 0
        }]
    };
});

const weeklyCompletionChartData = computed(() => {
    if (!stats.value || !stats.value.weeklyTrend.length) return null;
    return {
        labels: stats.value.weeklyTrend.map(w => w.label),
        datasets: [{
            label: 'Completion %',
            data: stats.value.weeklyTrend.map(w => w.completionPct),
            backgroundColor: selectedTracker.value?.color || '#16c784',
            borderRadius: 3
        }]
    };
});

const baseChartOptions = computed(() => ({
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
        legend: {
            position: 'bottom',
            labels: {
                color: chartTextColor.value,
                boxWidth: 10,
                boxHeight: 10,
                font: { family: 'Plus Jakarta Sans', size: 11, weight: '600' }
            }
        }
    }
}));

const countBarOptions = computed(() => ({
    ...baseChartOptions.value,
    scales: {
        y: {
            beginAtZero: true,
            grid: { color: chartGridColor.value },
            ticks: { color: chartTickColor.value, font: { family: 'JetBrains Mono', size: 11 } }
        },
        x: {
            grid: { display: false },
            ticks: { color: chartTickColor.value, font: { family: 'JetBrains Mono', size: 11 } }
        }
    }
}));

const percentBarOptions = computed(() => ({
    ...baseChartOptions.value,
    scales: {
        y: {
            beginAtZero: true,
            max: 100,
            grid: { color: chartGridColor.value },
            ticks: { color: chartTickColor.value, font: { family: 'JetBrains Mono', size: 11 } }
        },
        x: {
            grid: { display: false },
            ticks: { color: chartTickColor.value, font: { family: 'JetBrains Mono', size: 11 } }
        }
    }
}));

const baselineImprovementText = computed(() => {
    if (!stats.value || stats.value.summary.baselineDeltaPct === null || !selectedTracker.value) return null;
    const delta = stats.value.summary.baselineDeltaPct;
    const isReduction = selectedTracker.value.direction === 'at_most';
    const isPositiveProgress = isReduction ? delta <= 0 : delta >= 0;
    const sign = delta > 0 ? '+' : '';
    return {
        text: `${sign}${delta}% vs ${selectedTracker.value.baselineWeekly}/wk`,
        positive: isPositiveProgress
    };
});
</script>

<template>
  <div class="stats-view" :style="selectedTracker ? { '--stats-accent': selectedTracker.color } : {}">
    <!-- Tracker Switcher -->
    <div v-if="activeTrackers.length" class="switcher-bar">
      <div class="tracker-tabs">
        <button
          v-for="t in activeTrackers"
          :key="t.id"
          class="tracker-tab"
          :class="{ active: selectedTracker?.id === t.id }"
          :style="{ '--tab-accent': t.color }"
          @click="selectedTrackerId = t.id"
        >
          <span class="tab-dot"></span>
          <TrackerIcon :name="t.icon" :size="14" />
          <span>{{ t.name }}</span>
        </button>
      </div>
    </div>

    <div v-if="!isLoading && !selectedTracker" class="empty-panel flat-card">
      <BarChart3 :size="28" class="muted-icon" />
      <h2>No trackers to analyze</h2>
      <p>Create a tracker on the Today tab and log a few days to unlock telemetry.</p>
      <router-link to="/" class="btn-primary link-btn">Go to Today</router-link>
    </div>

    <template v-else-if="selectedTracker">
      <header class="stats-header flat-card">
        <div class="header-main">
          <div class="title-wrap">
            <span class="icon-badge">
              <TrackerIcon :name="selectedTracker.icon" :size="18" />
            </span>
            <div>
              <h1>{{ selectedTracker.name }} Telemetry</h1>
              <span class="micro-label">PERFORMANCE & TRENDS</span>
            </div>
          </div>

          <div class="range-bar">
            <div class="preset-btns">
              <button class="preset-btn mono" @click="applyRangePreset(30)">30D</button>
              <button class="preset-btn mono" @click="applyRangePreset(90)">90D</button>
              <button class="preset-btn mono" @click="applyRangePreset('ytd')">YTD</button>
            </div>
            <div class="range-controls">
              <input type="date" v-model="startDate" class="date-input mono" />
              <span class="micro-label">TO</span>
              <input type="date" v-model="endDate" class="date-input mono" />
            </div>
          </div>
        </div>
      </header>

      <div v-if="isLoading" class="loader">
        <div class="spinner"></div>
        <span class="micro-label">CALCULATING METRICS</span>
      </div>

      <div v-else-if="stats" class="dashboard-grid">
        <!-- Unified Telemetry KPI Strip -->
        <div class="kpi-strip flat-card">
          <div class="kpi-cell">
            <span class="micro-label">
              {{ selectedTracker.mode === 'count' ? 'ON-TARGET RATE' : 'CONSISTENCY' }}
            </span>
            <span class="kpi-value accent-color mono">{{ stats.summary.consistency }}%</span>
          </div>

          <template v-if="selectedTracker.mode === 'count'">
            <div class="kpi-cell">
              <span class="micro-label">WEEKLY AVG</span>
              <span class="kpi-value mono">
                {{ stats.summary.weeklyAverage }} <small>{{ selectedTracker.unit }}</small>
              </span>
              <span
                v-if="baselineImprovementText"
                class="delta-tag mono"
                :class="{ good: baselineImprovementText.positive }"
              >
                {{ baselineImprovementText.text }}
              </span>
            </div>

            <div class="kpi-cell" v-if="selectedTracker.direction === 'at_most'">
              <span class="micro-label">ZERO / DRY DAYS</span>
              <span class="kpi-value mono">{{ stats.summary.zeroDays }} <small>days</small></span>
            </div>
            <div class="kpi-cell" v-else>
              <span class="micro-label">TOTAL LOGGED</span>
              <span class="kpi-value mono">{{ stats.summary.totalActual }} <small>{{ selectedTracker.unit }}</small></span>
            </div>
          </template>

          <template v-else>
            <div class="kpi-cell">
              <span class="micro-label">LONGEST STREAK</span>
              <span class="kpi-value mono">{{ stats.streaks.longest }} <small>days</small></span>
            </div>
          </template>

          <div class="kpi-cell">
            <span class="micro-label">CURRENT STREAK</span>
            <span class="kpi-value mono">{{ stats.streaks.current }} <small>days</small></span>
            <span class="kpi-sub mono">BEST {{ stats.streaks.longest }}D</span>
          </div>

          <div v-if="selectedTracker.mode === 'activity'" class="kpi-cell">
            <span class="micro-label">BONUS EXTRAS</span>
            <span class="kpi-value mono">{{ stats.summary.extraActivitiesCount }}</span>
          </div>
        </div>

        <!-- Yearly Matrix -->
        <ConsistencyGrid
          :days="yearDays"
          :year="selectedYear"
          :tracker="selectedTracker"
          @year-change="handleYearChange"
        />

        <!-- Charts Row: COUNT MODE -->
        <div v-if="selectedTracker.mode === 'count'" class="charts-row two-col">
          <div class="chart-card flat-card">
            <span class="micro-label">WEEKLY PLANNED VS ACTUAL ({{ selectedTracker.unit.toUpperCase() }})</span>
            <div class="chart-wrapper">
              <Bar v-if="plannedVsActualChartData" :data="plannedVsActualChartData" :options="countBarOptions" />
              <p v-else class="empty-state">Log a few days to populate weekly trends.</p>
            </div>
          </div>

          <div class="chart-card flat-card">
            <span class="micro-label">AVERAGE BY DAY OF WEEK</span>
            <div class="chart-wrapper">
              <Bar v-if="dayOfWeekChartData" :data="dayOfWeekChartData" :options="countBarOptions" />
              <p v-else class="empty-state">No day-of-week data yet.</p>
            </div>
          </div>
        </div>

        <!-- Charts Row: ACTIVITY MODE -->
        <div v-else-if="selectedTracker.mode === 'activity'" class="charts-row">
          <div class="chart-card flat-card">
            <span class="micro-label">ACTIVITY DISTRIBUTION</span>
            <div class="chart-wrapper">
              <Doughnut v-if="activityChartData" :data="activityChartData" :options="baseChartOptions" />
              <p v-else class="empty-state">No completed activities in this range.</p>
            </div>
          </div>

          <div class="chart-card flat-card">
            <span class="micro-label">WEEKLY COMPLETION %</span>
            <div class="chart-wrapper">
              <Bar v-if="weeklyCompletionChartData" :data="weeklyCompletionChartData" :options="percentBarOptions" />
              <p v-else class="empty-state">No progress data available.</p>
            </div>
          </div>
        </div>

        <!-- Charts Row: BINARY MODE -->
        <div v-else class="charts-row two-col">
          <div class="chart-card flat-card">
            <span class="micro-label">WEEKLY COMPLETION %</span>
            <div class="chart-wrapper">
              <Bar v-if="weeklyCompletionChartData" :data="weeklyCompletionChartData" :options="percentBarOptions" />
              <p v-else class="empty-state">No progress data available.</p>
            </div>
          </div>

          <div class="chart-card flat-card">
            <span class="micro-label">CONSISTENCY BY DAY OF WEEK</span>
            <div class="chart-wrapper">
              <Bar v-if="dayOfWeekChartData" :data="dayOfWeekChartData" :options="percentBarOptions" />
              <p v-else class="empty-state">No pattern data yet.</p>
            </div>
          </div>
        </div>

        <!-- Range Breakdown Footer -->
        <div class="details-strip flat-card">
          <div class="metric-item">
            <span class="micro-label">{{ selectedTracker.mode === 'count' ? 'ON TARGET' : 'COMPLETED' }}</span>
            <span class="m-val mono">{{ stats.summary.onTarget }}</span>
          </div>
          <div class="metric-item" v-if="selectedTracker.mode === 'count' && selectedTracker.direction === 'at_most'">
            <span class="micro-label">OVER PLAN</span>
            <span class="m-val warn mono">{{ stats.summary.overTarget }}</span>
          </div>
          <div class="metric-item" v-else>
            <span class="micro-label">MISSED</span>
            <span class="m-val danger mono">{{ stats.summary.skipped }}</span>
          </div>
          <div class="metric-item">
            <span class="micro-label">{{ selectedTracker.mode === 'activity' ? 'REST DAYS' : 'OFF DAYS' }}</span>
            <span class="m-val mono">{{ stats.summary.offDays }}</span>
          </div>
          <div class="metric-item">
            <span class="micro-label">DAYS LOGGED</span>
            <span class="m-val mono">{{ stats.summary.loggedDays }}</span>
          </div>
        </div>
      </div>
    </template>
  </div>
</template>

<style scoped>
.stats-view {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
  min-width: 0;
  width: 100%;
}

.switcher-bar {
  max-width: 100%;
  min-width: 0;
  overflow-x: auto;
  -webkit-overflow-scrolling: touch;
  padding-bottom: 2px;
}

.tracker-tabs {
  display: flex;
  gap: 6px;
  min-width: fit-content;
}

.tracker-tab {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 7px 12px;
  border-radius: var(--radius-sm);
  background: var(--surface-card);
  border: 1px solid var(--border-color);
  color: var(--text-secondary);
  font-weight: 600;
  font-size: 0.84rem;
}

.tracker-tab.active {
  color: var(--text-primary);
  background: var(--surface-raised);
  border-color: var(--tab-accent);
}

.tab-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--tab-accent);
}

.stats-header {
  padding: var(--space-5);
  border-left: 3px solid var(--stats-accent, var(--accent-primary));
}

.header-main {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--space-4);
}

.title-wrap {
  display: flex;
  align-items: center;
  gap: 12px;
}

.icon-badge {
  width: 38px;
  height: 38px;
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--stats-accent) 14%, var(--surface-raised));
  color: var(--stats-accent);
  display: flex;
  align-items: center;
  justify-content: center;
}

.title-wrap h1 {
  font-size: 1.35rem;
}

.range-bar {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

.preset-btns {
  display: flex;
  gap: 2px;
  background: var(--surface-raised);
  padding: 3px;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border-color);
}

.preset-btn {
  background: transparent;
  color: var(--text-secondary);
  padding: 5px 9px;
  border-radius: var(--radius-xs);
  font-size: 0.74rem;
  font-weight: 700;
}

.preset-btn:hover {
  background: var(--surface-hover);
  color: var(--text-primary);
}

.range-controls {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.date-input {
  background: var(--surface-input);
  border: 1px solid var(--border-color);
  color: var(--text-primary);
  padding: 6px 9px;
  border-radius: var(--radius-sm);
  font-size: 0.8rem;
  min-width: 0;
  max-width: 100%;
}

.dashboard-grid {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}

.kpi-strip {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(170px, 1fr));
}

.kpi-cell {
  padding: var(--space-5);
  display: flex;
  flex-direction: column;
  gap: 4px;
  border-right: 1px solid var(--border-color);
}

.kpi-cell:last-child {
  border-right: none;
}

.kpi-value {
  font-size: 1.9rem;
  font-weight: 700;
  color: var(--text-primary);
  line-height: 1.15;
}

.kpi-value small {
  font-size: 0.82rem;
  color: var(--text-muted);
  font-weight: 600;
}

.accent-color {
  color: var(--stats-accent, var(--accent-primary));
}

.kpi-sub {
  font-size: 0.72rem;
  color: var(--text-muted);
}

.delta-tag {
  font-size: 0.72rem;
  font-weight: 700;
  color: var(--accent-warning);
}

.delta-tag.good {
  color: var(--accent-primary);
}

.charts-row {
  display: grid;
  grid-template-columns: 1fr;
  gap: var(--space-4);
}

@media (min-width: 960px) {
  .charts-row {
    grid-template-columns: 360px 1fr;
  }

  .charts-row.two-col {
    grid-template-columns: 1.35fr 1fr;
  }
}

.chart-card {
  padding: var(--space-5);
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}

.chart-wrapper {
  height: 270px;
  position: relative;
}

.empty-state {
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--text-muted);
  font-size: 0.88rem;
}

.details-strip {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
}

.metric-item {
  padding: var(--space-4) var(--space-5);
  display: flex;
  flex-direction: column;
  gap: 4px;
  border-right: 1px solid var(--border-color);
}

.metric-item:last-child {
  border-right: none;
}

.m-val {
  font-size: 1.35rem;
  font-weight: 700;
}

.m-val.warn { color: var(--accent-warning); }
.m-val.danger { color: var(--accent-danger); }

.empty-panel {
  padding: 44px 24px;
  text-align: center;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
}

.muted-icon { color: var(--text-muted); }
.link-btn { text-decoration: none; }

.loader {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 44px;
  gap: 12px;
}

.spinner {
  width: 28px;
  height: 28px;
  border: 2px solid var(--border-strong);
  border-top-color: var(--stats-accent, var(--accent-primary));
  border-radius: 50%;
  animation: rotate 0.75s infinite linear;
}

@keyframes rotate {
  to { transform: rotate(360deg); }
}

@media (max-width: 720px) {
  .stats-header,
  .chart-card {
    padding: var(--space-4);
  }

  .range-bar {
    width: 100%;
  }

  .range-controls {
    width: 100%;
  }

  .date-input {
    flex: 1 1 120px;
  }

  .kpi-strip {
    grid-template-columns: 1fr 1fr;
  }

  .kpi-cell {
    padding: var(--space-4);
    border-bottom: 1px solid var(--border-color);
    min-width: 0;
  }

  .kpi-value {
    font-size: 1.5rem;
  }

  .details-strip {
    grid-template-columns: 1fr 1fr;
  }

  .metric-item {
    padding: var(--space-4);
    border-bottom: 1px solid var(--border-color);
    min-width: 0;
  }
}
</style>
