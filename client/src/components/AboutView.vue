<template>
  <div class="about-container flat-card">
    <div class="about-content">
      <span class="micro-label">ABOUT</span>
      <h1>Track Star</h1>
      <p class="intro">
        Built by <strong>Bryan Dunk</strong>, a Chicago-based web developer and creative.
      </p>

      <div class="links">
        <a href="https://idrumgood.com" target="_blank" rel="noopener">idrumgood.com</a>
      </div>

      <div class="back-link">
        <router-link to="/">Return to App</router-link>
      </div>
    </div>
  </div>
</template>

<style scoped>
.about-container {
  max-width: 720px;
  margin: var(--space-8) auto;
  padding: var(--space-8);
}

.about-content {
  text-align: center;
}

h1 {
  font-size: 2rem;
  margin: var(--space-2) 0 var(--space-4);
}

.intro {
  font-size: 1.05rem;
  color: var(--text-secondary);
  margin-bottom: var(--space-5);
}

.intro strong {
  color: var(--text-primary);
}

.links a {
  color: var(--accent-primary);
  text-decoration: none;
  font-weight: 700;
}

.links a:hover {
  text-decoration: underline;
}

.back-link {
  margin-top: var(--space-5);
}

.back-link a {
  color: var(--text-secondary);
  text-decoration: none;
  font-size: 0.88rem;
  font-weight: 600;
}

.back-link a:hover {
  color: var(--text-primary);
  text-decoration: underline;
}
</style>
