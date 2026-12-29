# ReproTrace — Steps 1–5

Plain JavaScript (ES modules) app using Express 5, Mongoose 9, `express-session` with `connect-mongo`, React 19, Vite 8, and MongoDB 8 via Docker Compose. Frontend (`client/`) and backend (`server/`) live in separate folders.

## Features Implemented

### Step 1: Sign in with GitHub
- Direct GitHub OAuth web flow using `fetch` (no Passport)
- Cryptographically random `state` stored in the MongoDB-backed session and checked with `crypto.timingSafeEqual` on callback
- Minimal GitHub scope: `read:user`
- `User` model (`githubId`, `username`, `name`, `avatarUrl`, plus server-only `encryptedAccessToken`) created or updated on each sign-in
- Session cookie configured as `httpOnly`, `sameSite=lax`, and `secure` when `NODE_ENV=production`
- Session regenerated after successful sign-in to prevent session fixation
- Startup validation fails immediately if any required `.env` variable is missing or invalid

### Step 2: Public Repositories
- GitHub access token stored **only server-side**, encrypted with **AES-256-GCM** using `TOKEN_ENCRYPTION_KEY` (`select: false` in Mongoose, never logged or sent to the browser, cleared on logout or token invalidation)
- `GET /api/repos` (signed-in only) calls GitHub `/user/repos?visibility=public&affiliation=owner&per_page=100`, follows `Link: rel="next"` pagination, sorts by `updatedAt` descending, and returns only `id`, `name`, `fullName`, `description`, `language`, `defaultBranch`, `updatedAt`, and `url`
- Invalid/revoked/missing tokens destroy the session and prompt the user to sign in again (`401`, `code: "reauth_required"`)
- Rate-limit responses (`429` or `403` rate limit) return a clear message with reset time when available
- Signed-in UI shows a searchable public repository list with loading, empty, and error states

### Step 3: Connect a Repository
- `Project` model (`userId`, unique `githubRepoId`, `fullName`, encrypted `webhookSecret` with `select: false`, `createdAt`)
- `POST /api/projects` accepts only `{ githubRepoId }`, verifies ownership and public visibility via GitHub using the signed-in user's stored token, generates a random 32-byte webhook secret encrypted with AES-256-GCM, and rejects duplicates with `409`
- `GET /api/projects`, `GET /api/projects/:id`, and `DELETE /api/projects/:id` scoped to the signed-in `userId`
- CSRF protection (`Origin` validation + session-bound `X-CSRF-Token` checked with `crypto.timingSafeEqual`) required on `POST /auth/logout`, `POST /api/projects`, and `DELETE /api/projects/:id`
- UI supports connecting/disconnecting repositories with inline confirmation, loading/error/already-connected states, and a project setup page showing the webhook secret, GitHub Actions secret instructions (`REPROTRACE_URL`, `REPROTRACE_SECRET`), and a ready-to-copy HMAC-SHA256 webhook step

### Step 4: Webhook Receiver & Run History
- `POST /webhook` mounted with `express.raw({ type: 'application/json', limit: '64kb' })` before `express.json()` and session middleware
- Exact match lookup of `repo` against `Project.fullName`, HMAC-SHA256 verification of the raw body with the decrypted project secret via `crypto.timingSafeEqual` (`401` on unknown repo or bad signature)
- Validates 40-char hex `sha` and safe relative `testFile` ending in `.test.js` and not starting with `-` (`400` on invalid input)
- `Run` model (`projectId`, `sha`, `testFile`, `status`, timestamps) with unique `{ projectId, sha, testFile }` index to deduplicate reports
- `GET /api/projects/:id/runs` scoped to the project owner; disconnecting a project deletes its runs
- Local test script at `server/scripts/send-test-report.js`
- Project page shows four filterable summary cards (Pending, Flaky, Consistently failing, Not reproduced) and a run list refreshing every 5 seconds with local date/time

### Step 5: Docker Test Runner & Verdict
- Serial in-process run queue executes one run at a time after `POST /webhook` responds and requeues runs left as `received` or `running` on server startup
- Duplicate webhook reports for a run with status `error` reset the run (`received`, cleared attempts/error) and re-queue it (`200`); other duplicates stay unchanged
- Runs `git` and `docker` via `spawn` with argument arrays (`shell: false`), explicit timeouts, and a minimal host environment (`PATH`, `SystemRoot`, `USERPROFILE`, `APPDATA`, `LOCALAPPDATA`, `ProgramData`, `ProgramFiles`, `TEMP`, `TMP`)
- Pulls `node:20-alpine` and `postgres:16-alpine` if missing (10-minute timeout) before installing dependencies (`npm ci/install --ignore-scripts`)
- Runs `node --test -- <testFile>` 5 times, each with a fresh `postgres:16-alpine` container on an isolated `--internal` Docker network with `DATABASE_URL`, memory/CPU/PID limits, no Docker socket, and no server env vars
- Verdict: 5/5 pass = `not_reproduced`, 0/5 pass = `consistently_failing`, mixed = `flaky`, unexpected exit code/timeout/setup failure = `error`
- Always cleans up containers, networks, and the temporary folder; saves each attempt (`number`, `passed`, `durationMs`, last 4,000 log chars) and short `errorMessage`
- Project page shows pass/fail attempt marks with expandable plain-text logs

## Routes

- `GET /auth/github`
- `GET /auth/github/callback`
- `POST /auth/logout` (CSRF-protected)
- `GET /api/me`
- `GET /api/repos`
- `GET /api/projects`
- `POST /api/projects` (CSRF-protected)
- `GET /api/projects/:id`
- `GET /api/projects/:id/runs`
- `DELETE /api/projects/:id` (CSRF-protected)
- `POST /webhook` (HMAC-SHA256 signed via `x-signature-256`)

## Prerequisites

- Node.js 20.19+ (tested with Node 24)
- Docker and Docker Compose
- A GitHub account

## Setup

### 1. Create a GitHub OAuth App

1. Open GitHub -> **Settings** -> **Developer settings** -> **OAuth Apps** -> **New OAuth App**.
2. Fill in:
   - **Application name**: `ReproTrace Local`
   - **Homepage URL**: `http://localhost:5173`
   - **Authorization callback URL**: `http://localhost:5173/auth/github/callback`
3. Click **Register application**.
4. Copy the **Client ID**.
5. Click **Generate a new client secret** and copy it.

### 2. Configure `.env`

Copy `.env.example` to `.env` at the project root:

```bash
cp .env.example .env
```

Generate two **separate** random 64-character hex strings (one for `SESSION_SECRET`, one for `TOKEN_ENCRYPTION_KEY`):

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Fill in `SESSION_SECRET`, `TOKEN_ENCRYPTION_KEY`, `GITHUB_CLIENT_ID`, and `GITHUB_CLIENT_SECRET` in `.env`. Keep `.env` out of Git.

### 3. Start MongoDB

```bash
docker compose up -d
```

MongoDB binds only to `127.0.0.1:27017` and stores data in the `mongo_data` Docker volume.

### 4. Install dependencies and run

In one terminal (backend on port `3000`):

```bash
cd server
npm install
npm run dev
```

In a second terminal (frontend on port `5173`, proxying `/auth` and `/api` to port `3000`):

```bash
cd client
npm install
npm run dev
```

Open `http://localhost:5173` in your browser.

## Stopping

- Press `Ctrl+C` in the server and client terminals.
- Stop MongoDB with `docker compose down` (keeps data). Add `-v` only if you want to wipe the database volume.

## Notes for Production

- Set `NODE_ENV=production` and serve the app over HTTPS so `secure: true` session cookies are sent by the browser.
- Update `GITHUB_CALLBACK_URL` and `CLIENT_URL` to your HTTPS origin, and update the callback URL in your GitHub OAuth App settings.
- Use an authenticated MongoDB connection URI.
