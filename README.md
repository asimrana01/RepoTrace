# ReproTrace — Step 1: Sign in with GitHub

This step implements **only** GitHub OAuth sign-in using plain JavaScript (ES modules), Express 5, Mongoose 9, `express-session` with `connect-mongo`, React 19, Vite 8, and MongoDB 8 via Docker Compose.

## Features in Step 1

- Direct GitHub OAuth web flow using `fetch` (no Passport)
- Cryptographically random `state` stored in the MongoDB-backed session and checked with `crypto.timingSafeEqual` on callback
- Minimal GitHub scope: `read:user`
- `User` model (`githubId`, `username`, `name`, `avatarUrl`) created or updated on each sign-in
- Session cookie configured as `httpOnly`, `sameSite=lax`, and `secure` when `NODE_ENV=production`
- Session regenerated after successful sign-in to prevent session fixation
- GitHub access token is never stored, logged, or sent to the browser
- Startup validation fails immediately if any required `.env` variable is missing or invalid
- Routes:
  - `GET /auth/github`
  - `GET /auth/github/callback`
  - `GET /api/me`
  - `POST /auth/logout`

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

Generate a random `SESSION_SECRET`:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Fill in `SESSION_SECRET`, `GITHUB_CLIENT_ID`, and `GITHUB_CLIENT_SECRET` in `.env`. Keep `.env` out of Git.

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
