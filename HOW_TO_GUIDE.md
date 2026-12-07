# Lynda+ — How-To Guide

Welcome to **Lynda+**, an AI-assisted user research platform designed to help product and research teams compose unbiased studies, recruit and run participant sessions, capture recordings safely, and synthesise findings into actionable insights.

---

## 1. Overview & Key Features

Lynda+ combines a modern React + TypeScript + Tailwind CSS frontend with Firebase Authentication/Firestore and an optional zero-dependency Node.js backend API (`api/server.ts`).

### Core Capabilities

- **Real-Time Bias Auditing**: Automatically analyses interview questions and study scripts for leading phrasing or double-barrelled questions, providing neutrality scores and neutral rewrites (powered by Gemini via the optional backend API, with a built-in local heuristic fallback).
- **Public Participant Runner (`/s/:studyId`)**: Dedicated, authentication-free participant flow for sharing live studies with external panels (e.g. Prolific, Respondent, or User Interviews).
- **MediaRecorder WebM Capture (`/dashboard/projects/:projectId/record`)**: Browser-native audio/video session recording using the `MediaRecorder` API, producing downloadable `.webm` clips directly from the browser.
- **PII Scrubber (Privacy Shield)**: Protects participant privacy by redacting personally identifiable information from transcripts and recordings when Privacy Shield is enabled on a study or session.
- **Google Drive Vault (`/dashboard/drive`)**: Least-privilege Google Drive integration (`https://www.googleapis.com/auth/drive.file`) allowing researchers to export study briefs, import scripts, and attach artefacts directly to Google Drive without granting broad access to unrelated files.
- **Pricing & Billing**: Integrated Stripe webhook scaffolding (`/api/stripe/webhook`) with optional HMAC-SHA256 `Stripe-Signature` verification for managing workspace plans and synthesis-hour pools.

---

## 2. Local Development Setup

### Prerequisites

- **Node.js**: v22+ recommended (v22.6+ or v23.6+ is required if running the optional `api/server.ts` backend locally).
- **npm**: Included with Node.js.

### Installation & Commands

Clone the repository and install dependencies:

```bash
npm install
```

Run the development server (configured in `vite.config.ts` on port `3000` with `host: '0.0.0.0'`):

```bash
npm run dev
```

Open **http://localhost:3000** in your browser.

### Additional Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Starts the Vite development server at `http://localhost:3000` |
| `npm run build` | Type-checks with `tsc -b` and builds the production bundle into `dist/` |
| `npm run lint` | Runs ESLint across the codebase (`eslint .`) |
| `npm run preview` | Serves the production `dist/` build locally for verification |

---

## 3. Researcher Step-by-Step Guide

### 3.1 Sign-In vs. Demo Workspace

1. Navigate to **`/login`** (or click **Sign In** from the landing page at `/`).
2. **Google Sign-In**: Click **Continue with Google** to authenticate via Firebase Authentication. This also requests the least-privilege `drive.file` scope so you can export briefs to Google Drive. Your Google Workspace OAuth access token is kept strictly in memory (never written to `localStorage` or `sessionStorage`).
3. **Demo Workspace**: If you want to explore the interface without connecting a Google account, use the demo workspace option on the login screen to test study creation, previews, and insights locally.

### 3.2 Creating a Study (Study Composer)

1. From the dashboard (`/dashboard` or `/dashboard/projects`), navigate to **`/dashboard/create`**.
2. Define your **Study Name**, **Research Method** (`Moderated Interview`, `First-Click Test`, `Five-Second Test`, or `Usability Study`), **Objective**, and **Primary Question**.
3. Review the **Bias Audit** feedback and neutrality score to ensure your questions are non-leading.
4. Toggle **Privacy Shield** on to enable automatic PII redaction for participant sessions.
5. Save your study as `Draft` or publish it as `Live`.

### 3.3 Sharing Public Study Links (`/s/:studyId`)

1. Once a study is created, copy its public participant URL in the format:
   ```text
   https://<your-domain>/s/<studyId>
   ```
   *(For local testing: `http://localhost:3000/s/<studyId>`)*
2. Paste this link into your recruitment platform of choice — **Prolific**, **Respondent**, or **User Interviews** — or manage campaigns under **`/dashboard/recruitment`** and **`/dashboard/panel`**.
3. Participants can complete the study directly at `/s/:studyId` without needing a Lynda+ account.

### 3.4 Previewing Studies & Viewing Insights

- **Study Preview (`/dashboard/preview`)**: Test the participant experience before launching to external panels.
- **Project Insights (`/dashboard/projects/:projectId/insights`)**: Review synthesised findings categorised by severity (`Critical`, `Opportunity`, `Positive`), inspect participant quotes and clip timestamps, and promote key insights directly into tracked tasks (`/dashboard/tasks`).
- **Agentic Session (`/dashboard/projects/:projectId/session`)**: Run or review AI-moderated research sessions.

### 3.5 Recording Sessions & Downloading WebM Clips

1. Open **`/dashboard/projects/:projectId/record`** (or launch a recording from **`/dashboard/sessions`**).
2. Grant browser permissions for your camera and microphone when prompted.
3. Click **Start Recording** to capture the session via the browser's `MediaRecorder` API.
4. Click **Stop Recording** when finished and use the download button to save the `.webm` clip locally.

### 3.6 Exporting Briefs to Google Drive Vault

1. Navigate to **`/dashboard/drive`**.
2. Select the study brief you wish to export.
3. Click **Export to Google Drive** to create the file in your Google Drive using the `drive.file` scope.
4. Exported records are logged in the `driveExports` Firestore collection with their `driveFileId` and `webViewLink` for quick access.

### 3.7 Admin Console & Team Governance

- **Team Settings (`/dashboard/settings/team`)**: Manage team members, workspace defaults, and collaboration preferences.
- **Admin Console (`/dashboard/admin`)**: Available to workspace administrators. Configure:
  - **SAML SSO enforcement** (`samlSsoEnforced`)
  - **Privacy Shield default** (`privacyShieldDefault`)
  - **Data Residency** (`EU-West (London)`, `EU-Central (Frankfurt)`, or `UK-South`)
  - **English (`en-GB`) spelling default** (`britishSpellingDefault`) & auto-correct (`autoCorrectEnabledDefault`)
  - **Synthesis Hours Pool** (`synthesisHoursPool`)
  - **Delegated Admins** (managed via the `admins` Firestore collection)

---

## 4. Deployment & Operations

### 4.1 Frontend Auto-Deployment (Coolify)

The Lynda+ frontend is containerised with a multi-stage `Dockerfile` (`node:22-alpine` builder running `npm ci && npm run build`, served by `nginx:alpine` on port `80` with `nginx.conf`).

- **Pipeline**: Pushing to the `main` branch triggers Coolify auto-deploy via **`coolifyrb-github`**.
- **Build**: Coolify builds `/Dockerfile` at the repository root.
- **Live URL**: `http://lynda.rolanbacalla.online`

### 4.2 Optional Backend API (`api/server.ts`)

A lightweight, zero-dependency Node.js + TypeScript API lives in `api/server.ts` (outside `src/` so the frontend `tsc -b` build stays completely isolated).

#### Endpoints

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/health` | Coolify health check and environment readiness probe |
| `POST` | `/api/bias-audit` | Audits interview questions for leading/double-barrelled bias (Gemini + local fallback) |
| `POST` | `/api/synthesize` | Synthesises participant transcripts into themes and recommendations |
| `POST` | `/api/stripe/webhook` | Receives Stripe billing webhooks with optional HMAC-SHA256 verification |

#### Running Locally

- Node.js 22.6+:
  ```bash
  node --experimental-strip-types api/server.ts
  ```
- Node.js 23.6+:
  ```bash
  node api/server.ts
  ```

#### Deploying on Coolify

1. Create a new **Application** in Coolify pointing to this repository.
2. Set the **Start Command** to `node api/server.ts` (using a Node 22/23 image).
3. Set the **Health Check Path** to `/health`.
4. Configure the environment variables below:

| Variable | Where | Required | Default | Description |
| --- | --- | --- | --- | --- |
| `PORT` | Backend API | No | `3001` | Port the HTTP server listens on |
| `GEMINI_API_KEY` | Backend API | No | *(empty)* | Google Gemini API key for live bias-audit and synthesis |
| `STRIPE_SECRET_KEY` | Backend API | No | *(empty)* | Stripe secret key for billing operations |
| `STRIPE_WEBHOOK_SECRET` | Backend API | No | *(empty)* | Stripe webhook signing secret (`whsec_...`) |
| `ALLOWED_ORIGIN` | Backend API | No | `*` | CORS `Access-Control-Allow-Origin` header value |
| `VITE_API_BASE_URL` | Frontend | No | *(empty)* | Base URL of the deployed Coolify Backend API (e.g. `https://api.lynda.rolanbacalla.online`) |

### 4.3 Firebase & Firestore Security Rules Notes

- Firebase configuration is loaded from `firebase-applet-config.json` in `src/firebase.ts`.
- **Default Deny**: `firestore.rules` enforces a global deny-all fallback (`allow read, write: if false`).
- **Ownership & Verified Email**: Creating, updating, or deleting documents in `projects`, `insights`, `sessions`, `participants`, `tasks`, and `driveExports` requires a signed-in user with a verified email (`request.auth.token.email_verified == true`) and matching `ownerId` (or admin privileges).
- **Strict Schema Validation**: Every collection enforces exact allowed keys (`hasAll` / `hasOnly`), field types, string length bounds, and server timestamps (`request.time`).
- **Admin Access**: Root admin access is bootstrapped by verified email, and delegated admins are stored in `/admins/{adminUid}`. Only admins can list or modify `/workspaceSettings/{settingId}` and `/admins/{adminUid}`.

---

## 5. Troubleshooting

### Google OAuth Popup Blocked or Unauthorised Domain Error

- **Popup Blocked**: Ensure your browser allows popups for `http://localhost:3000` (or `http://lynda.rolanbacalla.online`) when clicking **Continue with Google** (`signInWithPopup`).
- **Unauthorised Domain (`auth/unauthorized-domain`)**: In the **Firebase Console** → **Authentication** → **Settings** → **Authorised domains**, add your deployment domain (e.g. `lynda.rolanbacalla.online` and `localhost`).

### Camera or Microphone Fallback During Recording

- **HTTPS / Secure Context**: Browsers restrict `navigator.mediaDevices.getUserMedia` to `https://` or `http://localhost`. If you are testing on a non-HTTPS remote domain, switch to HTTPS or test locally on `http://localhost:3000`.
- **Permission Denied / No Device Found**: Check your browser's site permissions (padlock/settings icon in the address bar) and confirm no other application is holding exclusive access to your camera or microphone. If a camera is unavailable, fall back to audio-only recording or check device selection in your OS settings.

### Google Drive Re-Consent for `drive.file`

- Because Lynda+ stores the Google Workspace OAuth access token **strictly in memory** (never in `localStorage` or `sessionStorage`), refreshing the page or letting the token expire clears the cached Drive token.
- If a Google Drive export fails with an authentication or insufficient-scope error:
  1. Sign out and sign back in via **Continue with Google** (`signInWithGoogleAndDrive()`), which prompts account selection (`prompt: 'select_account'`) and requests the `https://www.googleapis.com/auth/drive.file` scope.
  2. Confirm that the Google Drive permission checkbox is ticked on the Google OAuth consent screen before continuing.
