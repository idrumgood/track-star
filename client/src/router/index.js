import { createRouter, createWebHistory } from 'vue-router';
import TodayView from '../components/TodayView.vue';
import WeekView from '../components/WeekView.vue';
import UserStats from '../components/UserStats.vue';
import SettingsView from '../components/SettingsView.vue';
import AboutView from '../components/AboutView.vue';
import LegalView from '../components/LegalView.vue';

const routes = [
    { path: '/', name: 'today', component: TodayView },
    { path: '/plan', name: 'plan', component: WeekView },
    { path: '/tracker/:trackerId', name: 'tracker-plan', component: WeekView },
    { path: '/stats', name: 'stats', component: UserStats },
    { path: '/settings', name: 'settings', component: SettingsView },
    { path: '/about', name: 'about', component: AboutView },
    { path: '/legal', name: 'legal', component: LegalView }
];

const router = createRouter({
    history: createWebHistory(),
    routes
});

export default router;
