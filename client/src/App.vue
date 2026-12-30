<script setup>
import { ref, onMounted } from 'vue';
import { auth } from './firebase';
import {
    signInWithEmailAndPassword,
    createUserWithEmailAndPassword,
    signInWithPopup,
    GoogleAuthProvider,
    onAuthStateChanged,
    signOut,
    updateProfile
} from 'firebase/auth';
import ToastHost from './components/ToastHost.vue';
import { useTheme } from './composables/useTheme';
import { useTrackers } from './composables/useTrackers';
import { apiFetch } from './utils/api';

const user = ref(null);
const email = ref('');
const password = ref('');
const displayName = ref('');
const isSignUp = ref(false);
const authError = ref('');
const isLoading = ref(true);

const { theme, toggleTheme, syncThemeFromProfile } = useTheme();
const { clearTrackers } = useTrackers();

const loadUserProfileTheme = async () => {
    try {
        const res = await apiFetch('/api/user/profile');
        if (res.ok) {
            const profile = await res.json();
            if (profile?.settings?.theme) {
                syncThemeFromProfile(profile.settings.theme);
            }
            if (profile?.name && user.value) {
                user.value = { ...user.value, name: profile.name, picture: profile.picture || user.value.picture };
            }
        }
    } catch {
        // Non-blocking
    }
};

const handleThemeToggle = async () => {
    toggleTheme();
    if (user.value) {
        try {
            await apiFetch('/api/user/profile', {
                method: 'PATCH',
                body: JSON.stringify({ settings: { theme: theme.value } })
            });
        } catch {
            // Local preference still persists
        }
    }
};

const handleProfileUpdated = (updated) => {
    if (user.value && updated) {
        user.value = {
            ...user.value,
            name: updated.name ?? user.value.name,
            picture: updated.picture ?? user.value.picture
        };
        localStorage.setItem('track_star_user', JSON.stringify(user.value));
    }
};

onMounted(() => {
    onAuthStateChanged(auth, async (firebaseUser) => {
        if (firebaseUser) {
            const idToken = await firebaseUser.getIdToken();
            user.value = {
                id: firebaseUser.uid,
                name: firebaseUser.displayName,
                email: firebaseUser.email,
                picture: firebaseUser.photoURL,
                idToken
            };
            localStorage.setItem('track_star_user', JSON.stringify(user.value));
            loadUserProfileTheme();
        } else {
            user.value = null;
            localStorage.removeItem('track_star_user');
            clearTrackers();
        }
        isLoading.value = false;
    });
});

const handleEmailAuth = async () => {
    authError.value = '';
    try {
        if (isSignUp.value) {
            const userCredential = await createUserWithEmailAndPassword(auth, email.value, password.value);
            await updateProfile(userCredential.user, {
                displayName: displayName.value
            });
        } else {
            await signInWithEmailAndPassword(auth, email.value, password.value);
        }
    } catch (error) {
        console.error('Auth error:', error);
        authError.value = error.message;
    }
};

const handleGoogleSignIn = async () => {
    authError.value = '';
    const provider = new GoogleAuthProvider();
    try {
        await signInWithPopup(auth, provider);
    } catch (error) {
        console.error('Google sign-in error:', error);
        authError.value = error.message;
    }
};

const logout = async () => {
    try {
        await signOut(auth);
        clearTrackers();
    } catch (error) {
        console.error('Logout error:', error);
    }
};
</script>

<template>
  <header class="app-header">
    <router-link to="/" class="brand">
      <img src="/logo.svg" alt="Track Star Logo" class="logo-img" />
      <div class="logo-text">Track Star</div>
    </router-link>

    <nav v-if="user" class="main-nav">
      <router-link to="/" class="nav-item" exact-active-class="active">Today</router-link>
      <router-link
        to="/plan"
        class="nav-item"
        :class="{ active: $route.path === '/plan' || $route.path.startsWith('/tracker/') }"
      >
        Weekly Plan
      </router-link>
      <router-link to="/stats" class="nav-item" active-class="active">Stats</router-link>
      <router-link to="/settings" class="nav-item" active-class="active">Settings</router-link>
    </nav>

    <div class="user-controls">
      <button
        class="theme-toggle-btn"
        @click="handleThemeToggle"
        :title="theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'"
        aria-label="Toggle theme"
      >
        {{ theme === 'dark' ? '☀️' : '🌙' }}
      </button>

      <div v-if="user" class="user-info">
        <img v-if="user.picture" :src="user.picture" class="user-avatar" alt="Avatar" />
        <span class="user-name">{{ user.name || user.email }}</span>
        <button class="auth-btn" @click="logout">Logout</button>
      </div>
      <div v-else-if="!isLoading" class="auth-options">
        <button class="auth-btn" @click="isSignUp = !isSignUp">
          {{ isSignUp ? 'Switch to Login' : 'Sign Up' }}
        </button>
      </div>
    </div>
  </header>

  <main>
    <div v-if="isLoading" class="loading-screen">
      <div class="loader"></div>
      <p>Initializing Session...</p>
    </div>

    <div v-else-if="!user" class="landing-page">
      <section class="hero-section glass-panel">
        <div class="hero-content">
          <span class="hero-eyebrow">Plan your week. Log your day. See real progress.</span>
          <h1 class="hero-title">Master <span class="text-gradient">Any Habit</span></h1>
          <p class="hero-subtitle">
            Whether you’re cutting back on drinks, planning weekly workouts, reading more pages, or building a daily routine — Track Star adapts to every goal you care about.
          </p>

          <div class="auth-form-container glass-panel">
            <h2 class="form-title">{{ isSignUp ? 'Create Account' : 'Welcome Back' }}</h2>
            <form @submit.prevent="handleEmailAuth" class="auth-form">
              <div v-if="isSignUp" class="form-group">
                <label>Name</label>
                <input v-model="displayName" type="text" placeholder="Your Name" required />
              </div>
              <div class="form-group">
                <label>Email</label>
                <input v-model="email" type="email" placeholder="email@example.com" required />
              </div>
              <div class="form-group">
                <label>Password</label>
                <input v-model="password" type="password" placeholder="••••••••" required />
              </div>
              <div v-if="authError" class="auth-error">{{ authError }}</div>
              <button type="submit" class="auth-submit-btn">
                {{ isSignUp ? 'Sign Up' : 'Sign In' }}
              </button>
            </form>

            <div class="auth-divider"><span>OR</span></div>

            <button class="google-signin-btn" @click="handleGoogleSignIn">
              <img src="https://www.gstatic.com/firebasejs/ui/2.0.0/images/auth/google.svg" alt="Google" />
              Sign in with Google
            </button>

            <p class="auth-toggle">
              {{ isSignUp ? 'Already have an account?' : "Don't have an account?" }}
              <a href="#" @click.prevent="isSignUp = !isSignUp">
                {{ isSignUp ? 'Login' : 'Sign Up' }}
              </a>
            </p>
          </div>
        </div>

        <div class="hero-visual">
          <img src="/hero.png" alt="Track Star Preview" class="hero-img" />
          <div class="hero-pills">
            <span class="hero-pill">🍷 Mindful Drinking</span>
            <span class="hero-pill">🏋️ Workouts</span>
            <span class="hero-pill">📚 Reading</span>
            <span class="hero-pill">💧 Hydration</span>
            <span class="hero-pill">🧘 Meditation</span>
          </div>
        </div>
      </section>

      <section class="features-section">
        <h2 class="section-title">Built for Real-Life Habits</h2>
        <div class="features-grid">
          <div class="feature-card glass-panel">
            <div class="feature-icon">🎯</div>
            <h3>Build or Cut Back</h3>
            <p>Track numeric limits (like mindful drinking), daily targets (pages, water), named workouts, or simple yes/no habits — all in one place.</p>
          </div>
          <div class="feature-card glass-panel">
            <div class="feature-icon">📅</div>
            <h3>Plan Your Week Ahead</h3>
            <p>Set realistic daily targets every Monday, copy last week, or step down gradually with zero guilt.</p>
          </div>
          <div class="feature-card glass-panel">
            <div class="feature-icon">✨</div>
            <h3>Kind Motivational Blips</h3>
            <p>Check in across all your trackers in seconds and get encouraging, data-backed nudges that celebrate consistency over perfection.</p>
          </div>
          <div class="feature-card glass-panel">
            <div class="feature-icon">📈</div>
            <h3>See Trends Over Time</h3>
            <p>Watch weekly averages drop or streaks climb with planned-vs-actual charts, day-of-week patterns, and yearly heatmaps.</p>
          </div>
        </div>
      </section>
    </div>

    <router-view v-else v-slot="{ Component }">
      <component :is="Component" :user="user" @profile-updated="handleProfileUpdated" />
    </router-view>
  </main>

  <ToastHost />

  <footer>
    <div class="footer-content">
      <p>&copy; {{ new Date().getFullYear() }} Bryan Dunk</p>
      <div class="footer-links">
        <router-link to="/about" class="footer-link">About</router-link>
        <span class="divider">•</span>
        <router-link to="/legal" class="footer-link">Legal</router-link>
      </div>
    </div>
  </footer>
</template>

<style scoped>
.app-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding-bottom: var(--spacing-md);
  border-bottom: 1px solid var(--border-color);
  margin-bottom: var(--spacing-lg);
  gap: var(--spacing-md);
}

.brand {
  display: flex;
  align-items: center;
  gap: 12px;
  text-decoration: none;
}

.logo-img {
  width: 42px;
  height: 42px;
  filter: drop-shadow(0 0 8px var(--accent-glow));
}

.logo-text {
  font-size: 1.75rem;
  font-weight: 800;
  color: var(--text-primary);
  letter-spacing: -0.04em;
}

.main-nav {
  display: flex;
  gap: 4px;
  background: var(--surface-subtle);
  padding: 4px;
  border-radius: var(--radius-md);
  border: 1px solid var(--border-color);
}

.nav-item {
  text-decoration: none;
  color: var(--text-secondary);
  padding: 8px 16px;
  border-radius: 11px;
  font-weight: 600;
  font-size: 0.92rem;
  transition: all 0.2s ease;
  white-space: nowrap;
}

.nav-item:hover {
  color: var(--text-primary);
  background: var(--surface-hover);
}

.nav-item.active {
  color: var(--accent-primary);
  background: rgba(16, 185, 129, 0.14);
}

.user-controls {
  display: flex;
  align-items: center;
  gap: 10px;
}

.theme-toggle-btn {
  width: 36px;
  height: 36px;
  border-radius: 50%;
  background: var(--surface-subtle);
  border: 1px solid var(--border-color);
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 1rem;
}

.theme-toggle-btn:hover {
  background: var(--surface-hover);
  transform: rotate(12deg);
}

.user-info {
  display: flex;
  align-items: center;
  gap: 10px;
}

.user-avatar {
  width: 32px;
  height: 32px;
  border-radius: 50%;
  border: 2px solid var(--accent-primary);
  object-fit: cover;
}

.user-name {
  font-weight: 600;
  color: var(--text-secondary);
  font-size: 0.9rem;
}

.auth-btn {
  background: var(--surface-subtle);
  color: var(--text-primary);
  padding: 7px 14px;
  border-radius: var(--radius-sm);
  font-size: 0.88rem;
  font-weight: 600;
  border: 1px solid var(--border-color);
}

.auth-btn:hover {
  background: var(--surface-hover);
}

main {
  padding-bottom: 84px;
}

footer {
  position: fixed;
  bottom: 0;
  left: 0;
  right: 0;
  padding: 12px 0;
  background: var(--surface-header-bar);
  backdrop-filter: blur(8px);
  border-top: 1px solid var(--border-color);
  text-align: center;
  color: var(--text-secondary);
  font-size: 0.82rem;
  z-index: 900;
}

.footer-content {
  display: flex;
  justify-content: center;
  align-items: center;
  gap: 14px;
}

.footer-links {
  display: flex;
  align-items: center;
  gap: 8px;
}

.divider {
  color: var(--text-muted);
}

.footer-link {
  color: var(--accent-secondary);
  text-decoration: none;
  font-weight: 600;
}

.footer-link:hover {
  color: var(--accent-primary);
  text-decoration: underline;
}

/* Landing Page */
.landing-page {
  display: flex;
  flex-direction: column;
  gap: 72px;
  padding: var(--spacing-lg) 0;
}

.hero-section {
  display: grid;
  grid-template-columns: 1.05fr 0.95fr;
  align-items: center;
  gap: var(--spacing-xl);
  padding: var(--spacing-xl);
  border-radius: var(--radius-lg);
}

.hero-content {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.hero-eyebrow {
  font-size: 0.85rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  color: var(--accent-primary);
}

.hero-title {
  font-size: 3.6rem;
  font-weight: 800;
  line-height: 1.08;
}

.text-gradient {
  background: linear-gradient(135deg, var(--accent-primary), var(--accent-secondary), var(--accent-warning));
  -webkit-background-clip: text;
  background-clip: text;
  -webkit-text-fill-color: transparent;
}

.hero-subtitle {
  font-size: 1.15rem;
  color: var(--text-secondary);
  max-width: 520px;
}

.hero-visual {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.hero-img {
  width: 100%;
  height: auto;
  border-radius: var(--radius-md);
  box-shadow: var(--shadow-lg);
}

.hero-pills {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 8px;
}

.hero-pill {
  font-size: 0.82rem;
  font-weight: 600;
  padding: 6px 12px;
  border-radius: 99px;
  background: var(--surface-subtle);
  border: 1px solid var(--border-color);
  color: var(--text-primary);
}

.auth-form-container {
  padding: 20px;
  width: 100%;
  max-width: 400px;
  margin-top: 8px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.form-title {
  font-size: 1.35rem;
  text-align: center;
}

.auth-form {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.form-group {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.form-group label {
  font-size: 0.82rem;
  font-weight: 600;
  color: var(--text-secondary);
}

.form-group input {
  background: var(--surface-input);
  border: 1px solid var(--border-color);
  border-radius: var(--radius-sm);
  padding: 10px 12px;
  color: var(--text-primary);
  font-family: inherit;
  font-size: 0.95rem;
}

.form-group input:focus {
  outline: none;
  border-color: var(--accent-primary);
}

.auth-submit-btn {
  background: var(--accent-primary);
  color: #ffffff;
  padding: 11px;
  border-radius: var(--radius-sm);
  font-weight: 700;
  font-size: 0.95rem;
}

.auth-submit-btn:hover {
  filter: brightness(1.08);
}

.auth-divider {
  display: flex;
  align-items: center;
  color: var(--text-muted);
  font-size: 0.78rem;
  font-weight: 600;
}

.auth-divider::before,
.auth-divider::after {
  content: '';
  flex: 1;
  border-bottom: 1px solid var(--border-color);
}

.auth-divider span {
  padding: 0 10px;
}

.google-signin-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  background: #ffffff;
  color: #1f2937;
  padding: 10px;
  border-radius: var(--radius-sm);
  border: 1px solid #e5e7eb;
  font-weight: 600;
  font-size: 0.92rem;
}

.google-signin-btn img {
  width: 18px;
  height: 18px;
}

.google-signin-btn:hover {
  background: #f9fafb;
}

.auth-error {
  color: var(--accent-danger);
  font-size: 0.84rem;
  background: rgba(244, 63, 94, 0.1);
  padding: 8px 12px;
  border-radius: 6px;
  border-left: 3px solid var(--accent-danger);
}

.auth-toggle {
  text-align: center;
  font-size: 0.88rem;
  color: var(--text-secondary);
}

.auth-toggle a {
  color: var(--accent-secondary);
  font-weight: 600;
  text-decoration: none;
}

.features-section {
  display: flex;
  flex-direction: column;
  gap: 28px;
}

.section-title {
  font-size: 2.2rem;
  text-align: center;
}

.features-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(250px, 1fr));
  gap: 20px;
}

.feature-card {
  padding: 24px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.feature-icon {
  font-size: 2.1rem;
}

.feature-card h3 {
  font-size: 1.25rem;
}

.feature-card p {
  color: var(--text-secondary);
  font-size: 0.94rem;
}

.loading-screen {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  height: 50vh;
  gap: 16px;
}

.loader {
  width: 44px;
  height: 44px;
  border: 4px solid var(--border-color);
  border-top: 4px solid var(--accent-primary);
  border-radius: 50%;
  animation: spin 0.9s linear infinite;
}

@keyframes spin {
  to { transform: rotate(360deg); }
}

@media (max-width: 900px) {
  .app-header {
    flex-wrap: wrap;
    justify-content: center;
  }

  .hero-section {
    grid-template-columns: 1fr;
    padding: 24px;
  }

  .hero-title {
    font-size: 2.6rem;
  }

  .auth-form-container {
    max-width: 100%;
  }

  main {
    padding-bottom: 16px;
  }

  footer {
    position: static;
    margin-top: 32px;
  }
}

@media (max-width: 540px) {
  .user-name {
    display: none;
  }

  .nav-item {
    padding: 7px 11px;
    font-size: 0.84rem;
  }
}
</style>
