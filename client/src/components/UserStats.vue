<script setup>
import { ref, onMounted, watch, computed } from 'vue';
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

// Theme-aware chart styling
const chartTextColor = computed(() => (theme.value === 'light' ? '#334155' : '#e2e8f0'));
const chartTickColor = computed(() => (theme.value === 'light' ? '#475569' : '#94a3b8'));
const chartGridColor = computed(() => (theme.value === 'light' ? 'rgba(15,23,42,0.08)' : 'rgba(255,255,255,0.06)'));

// Count Mode: Weekly Planned vs Actual Chart
const plannedVsActualChartData = computed(() => {
    if (!stats.value || !selectedTracker.value || selectedTracker.value.mode !== 'count') return null;
    if (!stats.value.weeklyTrend.length) return null;

    return {
        labels: stats.value.weeklyTrend.map(w => w.label),
        datasets: [
            {
                label: `Planned (${selectedTracker.value.unit})`,
                data: stats.value.weeklyTrend.map(w => w.planned),
                backgroundColor: theme.value === 'light' ? 'rgba(15, 23, 42, 0.16)' : 'rgba(148, 163, 184, 0.28)',
                borderRadius: 6
            },
            {
                label: `Actual (${selectedTracker.value.unit})`,
                data: stats.value.weeklyTrend.map(w => w.actual),
                backgroundColor: selectedTracker.value.color || '#10b981',
                borderRadius: 6
            }
        ]
    };
});

// Day-of-Week Pattern Chart (average count for count mode, win rate % for binary/activity)
const dayOfWeekChartData = computed(() => {
    if (!stats.value || !selectedTracker.value) return null;
    const isCount = selectedTracker.value.mode === 'count';

    return {
        labels: stats.value.dayOfWeekBreakdown.map(d => d.label),
        datasets: [
            {
                label: isCount ? `Avg ${selectedTracker.value.unit}` : 'Completion %',
                data: stats.value.dayOfWeekBreakdown.map(d => (isCount ? d.average : d.winRate)),
                backgroundColor: selectedTracker.value.color || '#6366f1',
                borderRadius: 8
            }
        ]
    };
});

// Activity Distribution Doughnut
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
            backgroundColor: ['#10b981', '#6366f1', '#f59e0b', '#0ea5e9', '#ec4899', '#64748b'],
            borderWidth: 0
        }]
    };
});

// Weekly Completion % Chart (activity / binary)
const weeklyCompletionChartData = computed(() => {
    if (!stats.value || !stats.value.weeklyTrend.length) return null;
    return {
        labels: stats.value.weeklyTrend.map(w => w.label),
        datasets: [{
            label: 'Completion %',
            data: stats.value.weeklyTrend.map(w => w.completionPct),
            backgroundColor: selectedTracker.value?.color || '#6366f1',
            borderRadius: 8
        }]
    };
});

const baseChartOptions = computed(() => ({
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
        legend: {
            position: 'bottom',
            labels: { color: chartTextColor.value, font: { family: 'Outfit', size: 12 } }
        }
    }
}));

const countBarOptions = computed(() => ({
    ...baseChartOptions.value,
    scales: {
        y: {
            beginAtZero: true,
            grid: { color: chartGridColor.value },
            ticks: { color: chartTickColor.value }
        },
        x: {
            grid: { display: false },
            ticks: { color: chartTickColor.value }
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
            ticks: { color: chartTickColor.value }
        },
        x: {
            grid: { display: false },
            ticks: { color: chartTickColor.value }
        }
    }
}));

const baselineImprovementText = computed(() => {
    if (!stats.value || stats.value.summary.baselineDeltaPct === null || !selectedTracker.value) return null;
    const delta = stats.value.summary.baselineDeltaPct;
    const isReduction = selectedTracker.value.direction === 'at_most';
    const isPositiveProgress = isReduction ? delta <= 0 : delta >= 0;
    const arrow = delta < 0 ? '↓' : (delta > 0 ? '↑' : '→');
    return {
        text: `${arrow} ${Math.abs(delta)}% vs baseline (${selectedTracker.value.baselineWeekly}/wk)`,
        positive: isPositiveProgress
    };
});
</script>

<template>
  <div class="stats-view" :style="selectedTracker ? { '--stats-accent': selectedTracker.color } : {}">
    <!-- Tracker Switcher -->
    <div v-if="activeTrackers.length" class="switcher-bar">
      <div class="tracker-pills">
        <button
          v-for="t in activeTrackers"
          :key="t.id"
          class="tracker-pill"
          :class="{ active: selectedTracker?.id === t.id }"
          :style="{ '--pill-accent': t.color }"
          @click="selectedTrackerId = t.id"
        >
          <span class="pill-dot"></span>
          <span>{{ t.icon }}</span>
          <span>{{ t.name }}</span>
        </button>
      </div>
    </div>

    <div v-if="!isLoading && !selectedTracker" class="empty-panel glass-panel">
      <div class="empty-emoji">📊</div>
      <h2>No trackers to analyze yet</h2>
      <p>Create a tracker on the Today tab and start logging to unlock trends and insights.</p>
      <router-link to="/" class="btn-primary link-btn">Go to Today</router-link>
    </div>

    <template v-else-if="selectedTracker">
      <header class="stats-header glass-panel">
        <div class="header-main">
          <div class="title-wrap">
            <span class="header-icon">{{ selectedTracker.icon }}</span>
            <div>
              <h1>{{ selectedTracker.name }} Insights</h1>
              <span class="header-sub">Track trends, streaks, and progress over time</span>
            </div>
          </div>

          <div class="range-bar">
            <div class="preset-btns">
              <button class="preset-btn" @click="applyRangePreset(30)">30D</button>
              <button class="preset-btn" @click="applyRangePreset(90)">90D</button>
              <button class="preset-btn" @click="applyRangePreset('ytd')">YTD</button>
            </div>
            <div class="range-controls">
              <input type="date" v-model="startDate" class="date-input" />
              <span>to</span>
              <input type="date" v-model="endDate" class="date-input" />
            </div>
          </div>
        </div>
      </header>

      <div v-if="isLoading" class="loader">
        <div class="spinner"></div>
        <p>Crunching your progress...</p>
      </div>

      <div v-else-if="stats" class="dashboard-grid">
        <!-- Summary Cards (Mode-Aware) -->
        <div class="summary-cards">
          <div class="stat-card glass-panel">
            <span class="stat-label">
              {{ selectedTracker.mode === 'count' ? 'On-Target Rate' : 'Consistency' }}
            </span>
            <span class="stat-value accent-color mono">{{ stats.summary.consistency }}%</span>
          </div>

          <template v-if="selectedTracker.mode === 'count'">
            <div class="stat-card glass-panel">
              <span class="stat-label">Weekly Average</span>
              <span class="stat-value mono">
                {{ stats.summary.weeklyAverage }} <small>{{ selectedTracker.unit }}/wk</small>
              </span>
              <span
                v-if="baselineImprovementText"
                class="delta-badge"
                :class="{ good: baselineImprovementText.positive }"
              >
                {{ baselineImprovementText.text }}
              </span>
            </div>

            <div class="stat-card glass-panel" v-if="selectedTracker.direction === 'at_most'">
              <span class="stat-label">Zero / Dry Days</span>
              <span class="stat-value highlight-green mono">{{ stats.summary.zeroDays }} <small>days</small></span>
            </div>
            <div class="stat-card glass-panel" v-else>
              <span class="stat-label">Total Logged</span>
              <span class="stat-value mono">{{ stats.summary.totalActual }} <small>{{ selectedTracker.unit }}</small></span>
            </div>
          </template>

          <template v-else>
            <div class="stat-card glass-panel">
              <span class="stat-label">Longest Streak</span>
              <span class="stat-value highlight-blue mono">{{ stats.streaks.longest }} <small>days</small></span>
            </div>
          </template>

          <div class="stat-card glass-panel">
            <span class="stat-label">Current Streak</span>
            <span class="stat-value highlight-pink mono">{{ stats.streaks.current }} <small>days</small></span>
            <span class="stat-sub">Best: {{ stats.streaks.longest }} days</span>
          </div>

          <div v-if="selectedTracker.mode === 'activity'" class="stat-card glass-panel">
            <span class="stat-label">Bonus Extras</span>
            <span class="stat-value mono">{{ stats.summary.extraActivitiesCount }} <small>items</small></span>
          </div>
        </div>

        <!-- Yearly Heatmap -->
        <ConsistencyGrid
          :days="yearDays"
          :year="selectedYear"
          :tracker="selectedTracker"
          @year-change="handleYearChange"
        />

        <!-- Charts Row: COUNT MODE -->
        <div v-if="selectedTracker.mode === 'count'" class="charts-row two-col">
          <div class="chart-container glass-panel">
            <h3>Weekly Planned vs. Actual ({{ selectedTracker.unit }})</h3>
            <div class="chart-wrapper">
              <Bar v-if="plannedVsActualChartData" :data="plannedVsActualChartData" :options="countBarOptions" />
              <p v-else class="empty-state">Log a few days to see your weekly trend.</p>
            </div>
          </div>

          <div class="chart-container glass-panel">
            <h3>Average by Day of Week</h3>
            <div class="chart-wrapper">
              <Bar v-if="dayOfWeekChartData" :data="dayOfWeekChartData" :options="countBarOptions" />
              <p v-else class="empty-state">No day-of-week data yet.</p>
            </div>
          </div>
        </div>

        <!-- Charts Row: ACTIVITY MODE -->
        <div v-else-if="selectedTracker.mode === 'activity'" class="charts-row">
          <div class="chart-container glass-panel">
            <h3>Activity Distribution</h3>
            <div class="chart-wrapper">
              <Doughnut v-if="activityChartData" :data="activityChartData" :options="baseChartOptions" />
              <p v-else class="empty-state">No completed activities in this range.</p>
            </div>
          </div>

          <div class="chart-container glass-panel">
            <h3>Weekly Completion %</h3>
            <div class="chart-wrapper">
              <Bar v-if="weeklyCompletionChartData" :data="weeklyCompletionChartData" :options="percentBarOptions" />
              <p v-else class="empty-state">No progress data available.</p>
            </div>
          </div>
        </div>

        <!-- Charts Row: BINARY MODE -->
        <div v-else class="charts-row two-col">
          <div class="chart-container glass-panel">
            <h3>Weekly Completion %</h3>
            <div class="chart-wrapper">
              <Bar v-if="weeklyCompletionChartData" :data="weeklyCompletionChartData" :options="percentBarOptions" />
              <p v-else class="empty-state">No progress data available.</p>
            </div>
          </div>

          <div class="chart-container glass-panel">
            <h3>Consistency by Day of Week</h3>
            <div class="chart-wrapper">
              <Bar v-if="dayOfWeekChartData" :data="dayOfWeekChartData" :options="percentBarOptions" />
              <p v-else class="empty-state">No pattern data yet.</p>
            </div>
          </div>
        </div>

        <!-- Range Breakdown Footer -->
        <div class="details-row glass-panel">
          <h3>Range Breakdown</h3>
          <div class="metrics-grid">
            <div class="metric-item">
              <span class="m-val mono">{{ stats.summary.onTarget }}</span>
              <span class="m-label">{{ selectedTracker.mode === 'count' ? 'On Target' : 'Completed' }}</span>
            </div>
            <div class="metric-item" v-if="selectedTracker.mode === 'count' && selectedTracker.direction === 'at_most'">
              <span class="m-val warn mono">{{ stats.summary.overTarget }}</span>
              <span class="m-label">Over Plan</span>
            </div>
            <div class="metric-item" v-else>
              <span class="m-val skipped mono">{{ stats.summary.skipped }}</span>
              <span class="m-label">Skipped</span>
            </div>
            <div class="metric-item">
              <span class="m-val mono">{{ stats.summary.offDays }}</span>
              <span class="m-label">{{ selectedTracker.mode === 'activity' ? 'Rest Days' : 'Off Days' }}</span>
            </div>
            <div class="metric-item">
              <span class="m-val mono">{{ stats.summary.loggedDays }}</span>
              <span class="m-label">Days Logged</span>
            </div>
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
  gap: var(--spacing-md);
}

.switcher-bar {
  overflow-x: auto;
  padding-bottom: 4px;
}

.tracker-pills {
  display: flex;
  gap: 8px;
  min-width: fit-content;
}

.tracker-pill {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 8px 14px;
  border-radius: 99px;
  background: var(--surface-card);
  border: 1px solid var(--border-color);
  color: var(--text-secondary);
  font-weight: 600;
  font-size: 0.9rem;
}

.tracker-pill.active {
  color: var(--text-primary);
  border-color: var(--pill-accent);
  background: color-mix(in srgb, var(--pill-accent) 16%, var(--surface-solid));
}

.pill-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--pill-accent);
}

.stats-header {
  padding: 20px 24px;
  border-top: 3px solid var(--stats-accent, var(--accent-primary));
}

.header-main {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 16px;
}

.title-wrap {
  display: flex;
  align-items: center;
  gap: 12px;
}

.header-icon {
  font-size: 2rem;
}

.header-sub {
  font-size: 0.85rem;
  color: var(--text-secondary);
}

.range-bar {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
}

.preset-btns {
  display: flex;
  gap: 4px;
  background: var(--surface-subtle);
  padding: 3px;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border-color);
}

.preset-btn {
  background: transparent;
  color: var(--text-secondary);
  padding: 5px 10px;
  border-radius: 6px;
  font-size: 0.78rem;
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
  color: var(--text-secondary);
}

.date-input {
  background: var(--surface-input);
  border: 1px solid var(--border-color);
  color: var(--text-primary);
  padding: 7px 10px;
  border-radius: var(--radius-sm);
  font-family: inherit;
  font-size: 0.86rem;
}

.dashboard-grid {
  display: flex;
  flex-direction: column;
  gap: var(--spacing-md);
}

.summary-cards {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(210px, 1fr));
  gap: 14px;
}

.stat-card {
  padding: 20px;
  text-align: center;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
}

.stat-label {
  text-transform: uppercase;
  font-size: 0.74rem;
  letter-spacing: 0.08em;
  color: var(--text-secondary);
  font-weight: 700;
}

.stat-value {
  font-size: 2.2rem;
  font-weight: 800;
}

.stat-value small {
  font-size: 0.9rem;
  color: var(--text-muted);
  font-weight: 600;
}

.stat-sub {
  font-size: 0.78rem;
  color: var(--text-muted);
}

.delta-badge {
  font-size: 0.74rem;
  font-weight: 700;
  padding: 2px 9px;
  border-radius: 99px;
  background: rgba(245, 158, 11, 0.16);
  color: var(--accent-warning);
}

.delta-badge.good {
  background: rgba(16, 185, 129, 0.16);
  color: var(--accent-primary);
}

.accent-color { color: var(--stats-accent, var(--accent-primary)); }
.highlight-green { color: var(--accent-primary); }
.highlight-blue { color: var(--accent-secondary); }
.highlight-pink { color: var(--accent-tertiary); }

.charts-row {
  display: grid;
  grid-template-columns: 1fr;
  gap: var(--spacing-md);
}

@media (min-width: 960px) {
  .charts-row {
    grid-template-columns: 380px 1fr;
  }

  .charts-row.two-col {
    grid-template-columns: 1.35fr 1fr;
  }
}

.chart-container {
  padding: 20px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.chart-container h3 {
  font-size: 0.96rem;
  color: var(--text-secondary);
  text-transform: uppercase;
  letter-spacing: 0.05em;
}

.chart-wrapper {
  height: 290px;
  position: relative;
}

.empty-state {
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--text-muted);
  font-style: italic;
}

.details-row {
  padding: 20px;
}

.details-row h3 {
  font-size: 0.96rem;
  color: var(--text-secondary);
  text-transform: uppercase;
  letter-spacing: 0.05em;
}

.metrics-grid {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  margin-top: 16px;
  gap: 12px;
}

.metric-item {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
}

.m-val {
  font-size: 1.6rem;
  font-weight: 800;
}

.m-val.warn { color: var(--accent-warning); }
.m-val.skipped { color: var(--accent-danger); }

.m-label {
  font-size: 0.8rem;
  color: var(--text-secondary);
}

.empty-panel {
  padding: 48px 24px;
  text-align: center;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
}

.empty-emoji { font-size: 2.8rem; }
.link-btn { text-decoration: none; display: inline-block; }

.loader {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 48px;
  gap: 14px;
}

.spinner {
  width: 38px;
  height: 38px;
  border: 3px solid var(--border-color);
  border-top-color: var(--stats-accent, var(--accent-primary));
  border-radius: 50%;
  animation: rotate 0.9s infinite linear;
}

@keyframes rotate {
  to { transform: rotate(360deg); }
}

@media (max-width: 640px) {
  .metrics-grid {
    grid-template-columns: repeat(2, 1fr);
  }
}
</style>
