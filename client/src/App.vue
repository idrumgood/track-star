<script setup>
import { ref, onMounted } from 'vue';
import { auth } from './firebase';
import {
    signInWithEmailAndPassword,
    createUserWithEmailAndPassword,
    signInWithPopup,
    signInWithRedirect,
    getRedirectResult,
    GoogleAuthProvider,
    onAuthStateChanged,
    signOut,
    updateProfile
} from 'firebase/auth';
import {
    Activity,
    BarChart3,
    Calendar,
    CheckSquare,
    ClipboardCheck,
    LogOut,
    Moon,
    Settings,
    SlidersHorizontal,
    Sun,
    Target,
    TrendingDown
} from 'lucide-vue-next';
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
const isSigningIn = ref(false);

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
            // Local preference persists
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
    if (typeof getRedirectResult === 'function') {
        getRedirectResult(auth).catch((error) => {
            console.error('Google redirect sign-in error:', error);
            if (!auth.currentUser && error?.code !== 'auth/popup-closed-by-user') {
                authError.value = error?.message || 'Google sign-in failed. Please try again.';
            }
        });
    }

    onAuthStateChanged(auth, async (firebaseUser) => {
        if (firebaseUser) {
            try {
                const idToken = await firebaseUser.getIdToken();
                user.value = {
                    id: firebaseUser.uid,
                    name: firebaseUser.displayName,
                    email: firebaseUser.email,
                    picture: firebaseUser.photoURL,
                    idToken
                };
                localStorage.setItem('track_star_user', JSON.stringify(user.value));
                authError.value = '';
                loadUserProfileTheme();
            } catch (error) {
                console.error('Error initializing user session:', error);
            }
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
    if (isSigningIn.value) return;
    authError.value = '';
    isSigningIn.value = true;
    const provider = new GoogleAuthProvider();
    try {
        await signInWithPopup(auth, provider);
    } catch (error) {
        console.error('Google sign-in error:', error);
        const code = error?.code || '';
        if (
            (code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-this-environment') &&
            typeof signInWithRedirect === 'function'
        ) {
            try {
                await signInWithRedirect(auth, provider);
                return;
            } catch (redirectErr) {
                console.error('Google redirect fallback error:', redirectErr);
                authError.value = redirectErr?.message || 'Google sign-in failed. Please try again.';
            }
        } else if (
            auth.currentUser ||
            code === 'auth/popup-closed-by-user' ||
            code === 'auth/cancelled-popup-request'
        ) {
            // Ignore benign popup cancellation or already-completed sign-in
            return;
        } else {
            authError.value = error?.message || 'Google sign-in failed. Please try again.';
        }
    } finally {
        isSigningIn.value = false;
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
      <span class="brand-mark">
        <Activity :size="18" :stroke-width="2.4" />
      </span>
      <span class="logo-text">TRACK STAR</span>
    </router-link>

    <nav v-if="user" class="main-nav">
      <router-link to="/" class="nav-item" exact-active-class="active">
        <CheckSquare :size="15" />
        <span>Today</span>
      </router-link>
      <router-link
        to="/plan"
        class="nav-item"
        :class="{ active: $route.path === '/plan' || $route.path.startsWith('/tracker/') }"
      >
        <Calendar :size="15" />
        <span class="nav-label-full">Weekly Plan</span>
        <span class="nav-label-short">Plan</span>
      </router-link>
      <router-link to="/review" class="nav-item" active-class="active">
        <ClipboardCheck :size="15" />
        <span>Review</span>
      </router-link>
      <router-link to="/stats" class="nav-item" active-class="active">
        <BarChart3 :size="15" />
        <span>Stats</span>
      </router-link>
      <router-link to="/settings" class="nav-item" active-class="active">
        <Settings :size="15" />
        <span>Settings</span>
      </router-link>
    </nav>

    <div class="user-controls">
      <button
        class="icon-btn"
        @click="handleThemeToggle"
        :title="theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'"
        aria-label="Toggle theme"
      >
        <Sun v-if="theme === 'dark'" :size="16" />
        <Moon v-else :size="16" />
      </button>

      <div v-if="user" class="user-info">
        <img v-if="user.picture" :src="user.picture" class="user-avatar" alt="Avatar" />
        <span class="user-name">{{ user.name || user.email }}</span>
        <button class="icon-btn" @click="logout" title="Log out" aria-label="Log out">
          <LogOut :size="15" />
        </button>
      </div>
      <div v-else-if="!isLoading" class="auth-options">
        <button class="btn-secondary" @click="isSignUp = !isSignUp">
          {{ isSignUp ? 'Sign In' : 'Sign Up' }}
        </button>
      </div>
    </div>
  </header>

  <main class="app-main">
    <div v-if="isLoading" class="loading-screen">
      <div class="loader"></div>
      <span class="micro-label">INITIALIZING SESSION</span>
    </div>

    <router-view v-else-if="user || $route?.meta?.public" v-slot="{ Component }">
      <component :is="Component" :user="user" @profile-updated="handleProfileUpdated" />
    </router-view>

    <div v-else class="landing-page">
      <section class="hero-grid">
        <div class="hero-copy">
          <span class="micro-label accent-kicker">WEEKLY HABIT TELEMETRY</span>
          <h1 class="hero-title">Master Any Habit.<br />One Week at a Time.</h1>
          <p class="hero-subtitle">
            Plan daily targets on Monday, log honestly in seconds, and track real progress across workouts, mindful drinking, reading, hydration, or any custom routine.
          </p>

          <div class="feature-matrix">
            <div class="feature-item">
              <div class="feature-icon"><TrendingDown :size="18" /></div>
              <div>
                <h3>Build or Cut Back</h3>
                <p>Track daily limits (drinks, screen time), numeric targets (pages, glasses), named workouts, or yes/no habits.</p>
              </div>
            </div>
            <div class="feature-item">
              <div class="feature-icon"><Calendar :size="18" /></div>
              <div>
                <h3>Weekly Planning Ritual</h3>
                <p>Set realistic daily numbers each week, copy last week, or step down gradually with zero clutter.</p>
              </div>
            </div>
            <div class="feature-item">
              <div class="feature-icon"><Target :size="18" /></div>
              <div>
                <h3>One-Tap Daily Check-Ins</h3>
                <p>Log across every active tracker from one flat Today view with grounded, data-backed feedback.</p>
              </div>
            </div>
            <div class="feature-item">
              <div class="feature-icon"><SlidersHorizontal :size="18" /></div>
              <div>
                <h3>Clear Trend Analytics</h3>
                <p>Planned vs. actual weekly bars, baseline comparisons, day-of-week patterns, and yearly heatmaps.</p>
              </div>
            </div>
          </div>
        </div>

        <div class="auth-panel flat-card">
          <span class="micro-label">{{ isSignUp ? 'NEW ACCOUNT' : 'MEMBER ACCESS' }}</span>
          <h2 class="form-title">{{ isSignUp ? 'Create your account' : 'Sign in to Track Star' }}</h2>

          <form @submit.prevent="handleEmailAuth" class="auth-form">
            <div v-if="isSignUp" class="form-group">
              <label>Name</label>
              <input v-model="displayName" type="text" placeholder="Your name" required />
            </div>
            <div class="form-group">
              <label>Email</label>
              <input v-model="email" type="email" placeholder="you@example.com" required />
            </div>
            <div class="form-group">
              <label>Password</label>
              <input v-model="password" type="password" placeholder="••••••••" required />
            </div>
            <div v-if="authError" class="auth-error">{{ authError }}</div>
            <button type="submit" class="btn-primary auth-submit-btn">
              {{ isSignUp ? 'Create Account' : 'Sign In' }}
            </button>
          </form>

          <div class="auth-divider"><span>OR</span></div>

          <button class="google-signin-btn" :disabled="isSigningIn" @click="handleGoogleSignIn">
            <img src="https://www.gstatic.com/firebasejs/ui/2.0.0/images/auth/google.svg" alt="Google" />
            {{ isSigningIn ? 'Signing in...' : 'Continue with Google' }}
          </button>

          <p class="auth-toggle">
            {{ isSignUp ? 'Already have an account?' : "Don't have an account?" }}
            <a href="#" @click.prevent="isSignUp = !isSignUp">
              {{ isSignUp ? 'Sign in' : 'Sign up' }}
            </a>
          </p>
        </div>
      </section>
    </div>
  </main>

  <ToastHost />

  <footer class="app-footer">
    <div class="footer-content">
      <span>&copy; {{ new Date().getFullYear() }} Bryan Dunk</span>
      <div class="footer-links">
        <router-link to="/about" class="footer-link">About</router-link>
        <span class="divider">·</span>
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
  padding: var(--space-4) 0;
  border-bottom: 1px solid var(--border-color);
  margin-bottom: var(--space-6);
  gap: var(--space-4);
}

.brand {
  display: flex;
  align-items: center;
  gap: 10px;
  text-decoration: none;
}

.brand-mark {
  width: 30px;
  height: 30px;
  border-radius: var(--radius-sm);
  background: var(--accent-primary);
  color: #090b0d;
  display: flex;
  align-items: center;
  justify-content: center;
}

[data-theme="light"] .brand-mark {
  color: #ffffff;
}

.logo-text {
  font-size: 1rem;
  font-weight: 800;
  color: var(--text-primary);
  letter-spacing: 0.08em;
}

.main-nav {
  display: flex;
  gap: 4px;
  background: var(--surface-card);
  padding: 4px;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border-color);
}

.nav-item {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  text-decoration: none;
  color: var(--text-secondary);
  padding: 7px 12px;
  border-radius: var(--radius-xs);
  font-weight: 600;
  font-size: 0.84rem;
  white-space: nowrap;
}

.nav-label-short {
  display: none;
}

.nav-item:hover {
  color: var(--text-primary);
  background: var(--surface-hover);
}

.nav-item.active {
  color: var(--text-primary);
  background: var(--surface-raised);
  box-shadow: inset 0 -2px 0 var(--accent-primary);
}

.user-controls {
  display: flex;
  align-items: center;
  gap: 8px;
}

.icon-btn {
  width: 34px;
  height: 34px;
  border-radius: var(--radius-sm);
  background: var(--surface-card);
  border: 1px solid var(--border-color);
  color: var(--text-secondary);
  display: flex;
  align-items: center;
  justify-content: center;
}

.icon-btn:hover {
  color: var(--text-primary);
  border-color: var(--border-strong);
  background: var(--surface-hover);
}

.user-info {
  display: flex;
  align-items: center;
  gap: 8px;
}

.user-avatar {
  width: 30px;
  height: 30px;
  border-radius: 50%;
  border: 1px solid var(--border-strong);
  object-fit: cover;
}

.user-name {
  font-weight: 600;
  color: var(--text-secondary);
  font-size: 0.84rem;
}

.app-main {
  flex: 1;
  min-width: 0;
  width: 100%;
}

.app-footer {
  margin-top: var(--space-12);
  padding: var(--space-5) 0;
  border-top: 1px solid var(--border-color);
  color: var(--text-muted);
  font-size: 0.8rem;
}

.footer-content {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.footer-links {
  display: flex;
  align-items: center;
  gap: 8px;
}

.footer-link {
  color: var(--text-secondary);
  text-decoration: none;
  font-weight: 600;
}

.footer-link:hover {
  color: var(--text-primary);
}

/* Landing Page */
.landing-page {
  padding: var(--space-6) 0;
}

.hero-grid {
  display: grid;
  grid-template-columns: 1.25fr 0.85fr;
  gap: var(--space-8);
  align-items: start;
}

.accent-kicker {
  color: var(--accent-primary);
}

.hero-title {
  font-size: 3.1rem;
  font-weight: 800;
  line-height: 1.06;
  margin-top: var(--space-3);
  letter-spacing: -0.035em;
}

.hero-subtitle {
  font-size: 1.02rem;
  color: var(--text-secondary);
  margin-top: var(--space-4);
  max-width: 540px;
  line-height: 1.55;
}

.feature-matrix {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: var(--space-4);
  margin-top: var(--space-8);
  padding-top: var(--space-6);
  border-top: 1px solid var(--border-color);
}

.feature-item {
  display: flex;
  align-items: flex-start;
  gap: 12px;
}

.feature-icon {
  width: 34px;
  height: 34px;
  border-radius: var(--radius-sm);
  background: var(--surface-card);
  border: 1px solid var(--border-color);
  color: var(--accent-primary);
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.feature-item h3 {
  font-size: 0.94rem;
  margin-bottom: 3px;
}

.feature-item p {
  font-size: 0.83rem;
  color: var(--text-secondary);
  line-height: 1.45;
}

.auth-panel {
  padding: var(--space-6);
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}

.form-title {
  font-size: 1.35rem;
  margin-top: -6px;
}

.auth-form {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.form-group {
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.form-group label {
  font-size: 0.8rem;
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
  font-size: 0.92rem;
}

.form-group input:focus {
  outline: none;
  border-color: var(--accent-primary);
}

.auth-submit-btn {
  width: 100%;
  padding: 11px;
  margin-top: 4px;
}

.auth-divider {
  display: flex;
  align-items: center;
  color: var(--text-muted);
  font-size: 0.72rem;
  font-weight: 700;
  letter-spacing: 0.08em;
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
  background: var(--surface-raised);
  color: var(--text-primary);
  padding: 10px;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border-color);
  font-weight: 600;
  font-size: 0.88rem;
}

.google-signin-btn:hover {
  background: var(--surface-hover);
  border-color: var(--border-strong);
}

.google-signin-btn img {
  width: 16px;
  height: 16px;
}

.auth-error {
  color: var(--accent-danger);
  font-size: 0.82rem;
  background: rgba(239, 68, 68, 0.1);
  padding: 8px 10px;
  border-radius: var(--radius-xs);
  border-left: 2px solid var(--accent-danger);
}

.auth-toggle {
  text-align: center;
  font-size: 0.84rem;
  color: var(--text-secondary);
}

.auth-toggle a {
  color: var(--accent-primary);
  font-weight: 700;
  text-decoration: none;
}

.loading-screen {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  height: 45vh;
  gap: 14px;
}

.loader {
  width: 28px;
  height: 28px;
  border: 2px solid var(--border-strong);
  border-top-color: var(--accent-primary);
  border-radius: 50%;
  animation: spin 0.75s linear infinite;
}

@keyframes spin {
  to { transform: rotate(360deg); }
}

@media (max-width: 900px) {
  .app-header {
    flex-wrap: wrap;
    gap: var(--space-3);
  }

  .main-nav {
    order: 3;
    width: 100%;
    display: grid;
    grid-template-columns: repeat(5, minmax(0, 1fr));
    gap: 2px;
  }

  .nav-item {
    justify-content: center;
    padding: 7px 6px;
    min-width: 0;
  }

  .hero-grid {
    grid-template-columns: 1fr;
  }

  .hero-title {
    font-size: 2.3rem;
  }

  .feature-matrix {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 600px) {
  .user-name {
    display: none;
  }

  .nav-item {
    flex-direction: column;
    gap: 3px;
    padding: 7px 2px;
    font-size: 0.68rem;
  }

  .nav-label-full {
    display: none;
  }

  .nav-label-short {
    display: inline;
  }

  .hero-title {
    font-size: 1.95rem;
  }

  .auth-panel {
    padding: var(--space-5);
  }
}
</style>
