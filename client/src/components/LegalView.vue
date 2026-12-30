<template>
  <div class="legal-container flat-card">
    <div class="legal-content">
      <span class="micro-label">LEGAL</span>
      <h1>Terms of Service</h1>

      <section class="legal-section">
        <h3>1. Nature of Service</h3>
        <p>
          Track Star is provided "AS IS" and "AS AVAILABLE" for personal, non-commercial use.
          The service is currently offered free of charge. We reserve the right to modify, suspend,
          or terminate the service at any time without prior notice.
        </p>
      </section>

      <section class="legal-section">
        <h3>2. Data Ownership and Retention</h3>
        <p>
          By using Track Star, you acknowledge and agree that you have no ownership rights or
          legal claims to any data entered into the system. All user-generated content, weekly
          plans, and habit logs may be modified, moved, or permanently deleted at any time
          without recovery options or compensation.
        </p>
      </section>

      <section class="legal-section">
        <h3>3. Limitation of Liability</h3>
        <p>
          In no event shall the creator or maintainers of Track Star be liable for any indirect,
          incidental, special, consequential, or punitive damages, including without limitation,
          loss of profits, data, or other intangible losses resulting from your access to or
          use of the service.
        </p>
      </section>

      <section class="legal-section">
        <h3>4. No Warranties</h3>
        <p>
          We provide no warranties, express or implied, regarding the accuracy, reliability, or
          availability of the service. Your use of Track Star is at your own risk.
        </p>
      </section>

      <p class="last-updated mono">Last Updated: December 30, 2026</p>

      <div class="back-link">
        <router-link to="/">Return to App</router-link>
      </div>
    </div>
  </div>
</template>

<style scoped>
.legal-container {
  max-width: 820px;
  margin: var(--space-8) auto;
  padding: var(--space-8);
}

.legal-content {
  color: var(--text-secondary);
  line-height: 1.65;
}

h1 {
  margin: var(--space-2) 0 var(--space-6);
  font-size: 1.9rem;
}

.legal-section {
  margin-bottom: var(--space-5);
}

h3 {
  color: var(--text-primary);
  margin-bottom: var(--space-2);
  font-size: 1.05rem;
}

.last-updated {
  margin-top: var(--space-6);
  font-size: 0.78rem;
  color: var(--text-muted);
}

.back-link {
  margin-top: var(--space-4);
}

.back-link a {
  color: var(--accent-primary);
  text-decoration: none;
  font-weight: 700;
}

.back-link a:hover {
  text-decoration: underline;
}
</style>
