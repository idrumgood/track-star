# Deployment Guide

Track Star deploys to **Google Cloud Run** automatically on every push to `main` via **Google Cloud Build**, with **GitHub Actions** running unit tests and build checks on pull requests.

## Automated CI/CD (Push to `main`)

1. **GitHub Actions (`.github/workflows/ci.yml`)**:
   - Runs automatically on every PR and push to `main`.
   - Executes server Jest tests, client Vitest tests, and `vite build` (no GCP secrets required in GitHub).
2. **Google Cloud Build (`cloudbuild.yaml`)**:
   - Triggered automatically on every push to `main`.
   - Builds the Docker image (baking in `_VITE_FIREBASE_*` build args from the Cloud Build trigger's substitution variables), pushes to `gcr.io/$PROJECT_ID/track-star:latest`, and deploys directly to Cloud Run (`us-central1`).

### Required IAM Permissions for Cloud Build
The Cloud Build service account (`[PROJECT_NUMBER]@cloudbuild.gserviceaccount.com`) requires:
- `roles/run.admin` (deploy Cloud Run revisions)
- `roles/iam.serviceAccountUser` (act as the Cloud Run runtime service account)

## Manual Build & Deploy (Optional)

If you ever need to deploy manually from your workstation:

```bash
gcloud builds submit --project=track-star-481601 --config cloudbuild.yaml \
  --substitutions=_VITE_FIREBASE_API_KEY="...",_VITE_FIREBASE_AUTH_DOMAIN="track-star-481601.firebaseapp.com",_VITE_FIREBASE_PROJECT_ID="track-star-481601",_VITE_FIREBASE_STORAGE_BUCKET="track-star-481601.firebasestorage.app",_VITE_FIREBASE_MESSAGING_SENDER_ID="...",_VITE_FIREBASE_APP_ID="...",_VITE_FIREBASE_MEASUREMENT_ID="..."
```

Because `cloudbuild.yaml` includes the Cloud Run deploy step, a single `gcloud builds submit` builds, pushes, and deploys.

## Run Container Locally

```bash
docker run -p 3000:3000 \
  -v "$HOME/.config/gcloud:/root/.config/gcloud" \
  -e GOOGLE_CLOUD_PROJECT="track-star-481601" \
  track-star
```

## Console Configuration

### Firebase Console (Authentication)
1. Go to **Authentication > Sign-in method** and enable **Email/Password** and **Google**.
2. Go to **Settings > Authorized domains** and ensure `localhost` and your Cloud Run domain (`*.a.run.app`) are listed.

### Firestore Setup
1. Ensure **Firestore API** and **Identity Toolkit API** are enabled.
2. Database uses **(default)** in **Native Mode**.
3. The Cloud Run runtime service account needs Firestore / Cloud Datastore access.
