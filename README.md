# Track Star

Track Star is a flexible weekly habit planning and daily tracking application designed to help you plan your week, check in daily, and measure real improvement over time — whether you're cutting back on drinks, planning weekly workouts, reading more pages, or building any daily habit.

## Features

- **Track Anything (3 Modes + 2 Directions)**:
  - **Numeric Count (`at_most` / `at_least`)**: Plan daily limits (e.g., Mindful Drinking with zero/dry days) or daily targets (e.g., Reading pages, Hydration glasses) with one-tap check-ins and steppers.
  - **Planned Activity**: Plan named activities per day (e.g., Workouts) with per-tracker autocomplete suggestions, rest days, and bonus extras.
  - **Daily Check-In**: Simple yes/no habits with off-day support.
- **Today Check-In Hub**: Log across all active trackers in seconds from a single daily command center.
- **Weekly Planning Ritual**: Plan all 7 days at once with *Apply Default Schedule*, *Copy Last Week*, and *Step Down (-1)* helpers for reduction goals.
- **Motivational Blips & Reflections**: Non-judgmental, data-backed micro-celebrations and weekly insights.
- **Tracker-Aware Analytics**: Planned-vs-Actual weekly trend charts, baseline % improvement, Day-of-Week patterns, streaks, and accent-colored yearly heatmaps.
- **Dark & Light Themes**: Per-tracker accent colors and switchable dark/light appearance persisted in your profile.

## Tech Stack

- **Frontend**: [Vue 3](https://vuejs.org/), [Vue Router](https://router.vuejs.org/), [Vite](https://vitejs.dev/), [Chart.js](https://www.chartjs.org/)
- **Backend**: [Node.js](https://nodejs.org/), [Express](https://expressjs.com/), [Firebase Admin / Firestore](https://firebase.google.com/)
- **Auth**: Firebase Authentication (Email/Password + Google)

## Setup & Running Locally

```bash
npm run setup
npm start
```

- **Server**: `http://localhost:3000`
- **Client**: `http://localhost:5173`

## Testing

```bash
# Server unit tests (Jest)
cd server && npm test

# Client unit tests (Vitest)
cd client && npm test
```

## Deployment

For Docker and Google Cloud Run deployment instructions, see [DEPLOYMENT.md](docs/DEPLOYMENT.md).
