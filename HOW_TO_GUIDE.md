# LyndaPlus — User & Administrator How-To Guide

Welcome to **LyndaPlus**, a compliance-first user research platform designed for regulated product, design, and research teams. Use this guide to compose unbiased studies, pre-test scripts with AI personas, protect customer PII with Client-Side Privacy Shield, run moderated or unmoderated sessions, synthesise evidence into tracked tasks, and administer workspace governance.

> **In-App Guide:** You can also browse an interactive, searchable version of this guide inside the app at **`/guide`** (public) or **`/dashboard/guide`** (when signed in).

---

## 1. Getting Started: Accounts, Verification & Demo Preview

### 1.1 Ways to Enter LyndaPlus

Navigate to **`/login`** (or click **Sign In** from the landing page):

1. **Sign in with Google**: Authenticates via Firebase Authentication and optionally requests the least-privilege `drive.file` scope so you can browse and export study briefs in Google Drive. Access tokens are held strictly in browser memory and never persisted to `localStorage`.
2. **Email & Password Account**: Switch to **Create Account**, enter your full name, work email, and an 8+ character password. LyndaPlus sends a verification link to your inbox—workspace access unlocks as soon as you confirm your email (`/auth/action`).
3. **Preview Demo Workspace**: Launches an ephemeral local sandbox preloaded with sample studies and a `12.4h` preview synthesis pool. All demo changes reset automatically when you exit.

### 1.2 Understanding User Roles & Initial Quotas

| Role / Plan | Default Synthesis Hours | Capabilities |
| --- | --- | --- |
| **Free** | `15.0h` | Create studies, run bias audits, record sessions, redeem vouchers |
| **Starter** | `30.0h` | Expanded personal quota and multi-study synthesis |
| **Growth** | `75.0h` | Continuous discovery workflows and team collaboration |
| **Enterprise** | `250.0h` | High-volume research operations, workgroups, and governance |
| **Administrator** | Shared Workspace Pool | Manage users, pending sign-ups, quotas, vouchers, policies, and API keys |

---

## 2. Testing Client-Side Privacy Shield

LyndaPlus redacts sensitive customer data **inside the participant's browser buffer** before video or transcript bytes ever reach cloud storage.

### 2.1 Homepage Interactive Preview (`/#privacy-shield`)
1. Toggle **Biometric Face Blur**, **Card, IBAN & Sort Code Mask**, and **Customer Email & Account ID** to inspect live DOM and camera redaction.
2. Switch to **Local Webcam Test** and click **Start Local Camera Test** to verify real-time canvas blurring locally on your own camera (no frames are uploaded).
3. Click **Generate Audit Receipt** to create a SHA-256 signed JSON proof manifest and download it for InfoSec or compliance sign-off.

### 2.2 Privacy Shield Inside Live Studies & Recordings
- Enable **Privacy Shield** in **Study Composer** (`/dashboard/create`) or when scheduling a session (`/dashboard/sessions`).
- In **Recording Booth** (`/dashboard/projects/:projectId/record`), redaction zones are pixel-burned directly onto the recording canvas before WebM encoding.
- In **Live Sessions** (`/dashboard/projects/:projectId/session`), moderators can verify Privacy Shield status and export redaction certificates per session.

---

## 3. Composing Unbiased Studies (`/dashboard/create`)

1. Open **Study Composer** from the sidebar or click **New Study** in **Overview** (`/dashboard`).
2. Choose a **Research Method**:
   - **Moderated Interview**
   - **Usability Study**
   - **First-Click Test**
   - **Five-Second Test** (supports configurable exposure duration from 1 to 60 seconds)
3. Enter your **Study Name**, **Objective**, and build your **Questionnaire** (up to 50 ordered prompts).
4. **Run Observer Bias Audit**: Check your questions for leading, loaded, or double-barrelled phrasing. Review the **Neutrality Score (0–100)** and apply suggested neutral rewrites.
5. **English (`en-GB`) Spell & Auto-Correct**: If enabled by workspace policy, spelling checks validate British English conventions directly in the editor.
6. **Attach Stimulus Assets**: Upload a compressed PNG/JPEG/WebP screenshot or attach an HTTPS **Figma** design/prototype URL.
7. Save as **Draft** to iterate privately, or set status to **Live** to activate the public participant link.

---

## 4. Pre-Testing with AI Personas (`/dashboard/synthetic-lab`)

Before recruiting paid human participants, dry-run your script with synthetic personas to spot confusing instructions and predicted drop-off points:

1. Open **AI Personas (Dry-Run)** in the sidebar.
2. Select a study from your workspace and choose up to **4 preset or custom personas** (configurable by role, age, tech comfort, skepticism, goals, pain points, and accessibility needs).
3. Run the dry-run simulation to inspect:
   - **Overall Readiness Score (0–100)**
   - **Script Warnings** and **Predicted Frictions** (severity + affected personas)
   - Individual **Persona Reactions** (`Completed Smoothly`, `Completed with Friction`, or `Likely Drop-Off`)
4. **Strict Data Segregation**: Synthetic runs are stored in dedicated `syntheticPersonas` and `syntheticRuns` collections and are never mixed into human evidence or insight counts.

---

## 5. Recruiting & Running Participant Sessions

### 5.1 Sharing Public Study Links (`/s/:studyId`)
1. Publish your study as **Live** and preview the participant experience via **Study Preview** (`/dashboard/preview`).
2. Copy the shareable URL (`https://<your-app-url>/s/<studyId>`). Participants complete the study with **no login required**, and any personal identifiers entered in responses are scrubbed by Privacy Shield.

### 5.2 Participant Panel & External Recruiting
- **Participant Panel (`/dashboard/panel`)**: Maintain your own BYO customer panel with tags, reliability scores, shortlisting, and session history.
- **Recruiting (`/dashboard/recruitment`)**: Route participants from **Prolific**, **Respondent**, or **User Interviews** straight into your `/s/:studyId` link with zero panel markup.
- **Sessions (`/dashboard/sessions`) & Messages (`/dashboard/inbox`)**: Schedule moderated sessions, download `.ics` calendar invites, launch live sessions, and communicate with participants.

---

## 6. Recording, Synthesis & Action Handoff

### 6.1 Recording Booth (`/dashboard/projects/:projectId/record`)
1. Open a study's recording booth from **Overview** or **Sessions**.
2. Choose **Camera**, **Screen Share**, or **Simulated Feed** (helpful when testing without a camera).
3. Start and stop recording to capture a Privacy-Shielded `.webm` clip locally, or upload an existing audio/video recording.
4. Click **Analyse Recording** to run Gemini transcription and thematic synthesis, automatically generating structured findings in **Study Insights**.

### 6.2 Study Insights & Action Items
- Open **Study Insights** (`/dashboard/projects/:projectId/insights`) to review findings grouped by `Critical`, `Opportunity`, and `Positive`, complete with participant quotes, mention counts, and clip timestamps.
- Click **Promote to Task** on any insight to create a tracked item in **Action Items** (`/dashboard/tasks`) with priority, assignee, and due date.

### 6.3 Google Drive Vault & External Integrations
- **Google Drive Vault (`/dashboard/drive`)**: Browse your Google Docs discussion guides, run bias audits on Drive scripts, and export compliance-ready synthesis briefs straight to your Drive (`drive.file` scope). A free local-file audit mode is also available without signing in to Drive.
- **Integrations (`/dashboard/integrations`)**: Configure **Linear**, **Jira**, and **Slack** webhooks to push promoted insights and research summaries directly into engineering workflows.

---

## 7. Synthesis Hours, Vouchers & Account Self-Service

### 7.1 Adding Synthesis Hours & Redeeming Vouchers
1. Click the **Synthesis Hours** card at the bottom of the left sidebar to open **Add Synthesis Hours**.
2. **Credit Packs**: When Stripe Checkout is configured by your workspace admin, choose a pack (`+5h`, `+20h`, or `+100h`) to top up immediately after server-verified payment.
3. **Voucher Codes**: Enter a promo code (e.g. `LP-XXXX-XXXX`) and click **Redeem** to credit bonus synthesis hours, record a percentage discount, or unlock a plan upgrade.

### 7.2 Appearance, Team Settings & Complete Account Removal (`/dashboard/settings/team`)
- Switch between **Light** and **Dark** themes at any time.
- View team roles (`Admin`, `Editor`, `Viewer`) and active workspace compliance policies.
- **Remove Your Account**: Scroll to **Account Removal** at the bottom of **Team & Governance** (or click **Delete Unverified Account** on the email verification screen). After re-authenticating with your password or Google popup, LyndaPlus permanently deletes your owned studies, sessions, insights, panellists, tasks, exports, account record, and authentication login.

---

## 8. Administrator Guide (`/dashboard/admin`)

Verified workspace administrators have access to the **Admin Control Centre**:

- **Governance (`?tab=governance`)**: Enforce SAML SSO, mandatory Privacy Shield defaults, UK/EU data residency (`EU-West (London)`, `EU-Central (Frankfurt)`, `UK-South`), British English defaults, and adjust the global synthesis pool.
- **Users & Workgroups (`?tab=users`)**:
  - View **Active**, **Suspended**, and **Pending** (unverified email) users in one table.
  - Approve, suspend, change plan tier, or permanently **Deny / Delete** any user (including pending sign-ups).
  - Edit hours inline or click **Reset** (single user) / **Reset Quotas** (bulk) to restore plan-default hours, zero out balances, or set a custom quota.
  - Create workgroups with seat caps, regional routing, and Privacy Shield locks, and grant/revoke delegated admins.
- **Billing, Sales & Vouchers (`?tab=billing`)**:
  - Log enterprise invoices or comped grants and export the billing ledger as CSV.
  - Use **Voucher Creation & Generator** to create custom codes, click **Generate** for a random code, or switch to **Batch Generator** to mint 1–50 unique codes at once, copy all, filter by status (`Active`, `Paused`, `Ended`), and export as CSV.
  - Admins can also expand **Create / Generate Voucher** directly inside the **Add Synthesis Hours** modal.
- **Integrations, API & MCP (`?tab=platform`)**: Check live configuration status for Gemini, Stripe, Figma, and the Verification Mailer; issue SHA-256 hashed workspace API keys; and manage MCP server endpoints.
- **Studies, Sessions & Audit Tabs**: Inspect and moderate workspace-wide studies, sessions, insights, panellists, and Google Drive export logs.

---

## 9. Troubleshooting

- **Verification email hasn't arrived**: Check Spam/Junk, wait for the resend timer, and click **Resend Verification Link** on `/login`. Once you click the email link, return and select **I've Verified — Continue**.
- **Google sign-in popup blocked or unauthorised domain**: Allow popups for the app domain in your browser settings. Administrators should verify the live domain is listed in **Firebase Console → Authentication → Settings → Authorised domains**.
- **Card checkout shows "Not Ready Yet"**: Live card payments require a valid Stripe secret key (`sk_test_...` or `sk_live_...`) configured in Environment Secrets. In the meantime, ask an administrator for a **Voucher Code** or a direct quota update.
- **Camera or screen capture unavailable**: Ensure the app is opened over `https://` (or `http://localhost`), check browser site permissions, or use the Recording Booth's **Simulated Feed** / file upload option.
- **Google Drive asks to reconnect after refresh**: By design, Drive OAuth tokens stay strictly in browser memory and clear on page reload. Click **Sign in with Google** inside **Google Drive Vault** to reconnect.
- **Account deletion asks you to sign in again**: Firebase requires recent authentication before permanently deleting an account. Confirm with your password or Google sign-in popup inside the removal dialog.
