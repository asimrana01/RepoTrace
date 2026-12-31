# ReproTrace

ReproTrace helps developers investigate intermittent CI failures. It checks out the reported commit, reruns the failing JavaScript test file five times in Docker, and shows the outcome, duration, and logs for each attempt.

**Phase 1 ends at classification.** The live dashboard helps you distinguish a flaky test from a repeatable failure. Investigation reports, proposed fixes, and patch validation are Phase 2 previews that use sample data.

## How to read a result

The original CI failure triggers the run. Only the five reproduction attempts count toward the verdict.

| Passed reruns | Verdict | What it means |
| --- | --- | --- |
| 1–4 of 5 | Flaky | The same test file both passed and failed on the same commit. |
| 0 of 5 | Consistent failure | All five attempts failed. Inspect the logs for a recurring error. |
| 5 of 5 | Not reproduced | The original failure did not recur in these five attempts. |
| Incomplete | Runner error | Setup, a timeout, or an unexpected exit prevented classification. |

For example, three passes and two failures produce a **Flaky** verdict. The pass count describes this run. The flakiness rate in **Flaky tests** measures the share of retry reports for that file classified as flaky. First-pass results are excluded.

## Dashboard modes

| Mode | What you can do |
| --- | --- |
| **Live API · Phase 1** | Sign in with GitHub, connect public repositories you own, review failure trends, filter build history, and inspect individual attempts. |
| **Sample Data · Phase 2 preview** | Explore example root causes, confidence scores, proposed patches, simulated validation, and review decisions. Team collaboration simulates project assignments, developer fixes and manager review. ML prioritization is also a preview. |

Sample results are illustrative. Preview actions do not start Docker containers, edit a repository, or create pull requests.

### Try the dashboard with sample data

With Node.js and npm installed, run these commands from the project root.

```sh
cd client
npm ci
npm run dev
```

On [the homepage](http://localhost:5173), choose **Try now**, then **Explore sample data**. Open **Investigations** under **Future plans**. The sample workspace runs without a GitHub account, MongoDB, or the API server.

## Run the live app locally

Use Node.js 22.12+ or Node.js 24, npm, Git, Docker with Linux containers, Docker Compose, and a GitHub account. The API server needs both `git` and `docker` on its PATH.

### 1. Configure GitHub sign-in

Register a [GitHub OAuth app](https://github.com/settings/developers) with these local development URLs.

| Setting | Value |
| --- | --- |
| Homepage URL | `http://localhost:5173` |
| Authorization callback URL | `http://localhost:5173/auth/github/callback` |

Copy [`.env.example`](.env.example) to `.env` at the project root. Set `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET` to your OAuth app credentials. Run the command below twice. Use the first output for `SESSION_SECRET` and the second for `TOKEN_ENCRYPTION_KEY`.

```sh
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

Keep `.env` out of Git. The default Vite server proxies `/auth` and `/api` to Express on port 3000. If you change the client port, update `CLIENT_URL`, `GITHUB_CALLBACK_URL`, and the OAuth app URLs together.

### 2. Start MongoDB and the API

Run these commands from the project root in a separate terminal.

```sh
docker compose up -d
cd server
npm ci
npm run dev
```

[Docker Compose](docker-compose.yml) starts MongoDB 8 on `127.0.0.1:27017`. If you already have MongoDB running on that port, set `MONGODB_URI` to the intended database and skip the Compose command.

### 3. Connect a repository

Start the client using the commands above if it is not already running. Open [ReproTrace](http://localhost:5173), choose **Try now**, then **Log in with GitHub**. Under **Repositories**, connect a public repository you own and open **Repository setup**.

After GitHub sign-in, [the dashboard](http://localhost:5173/dashboard) loads your live workspace. Signing out clears the session and stored GitHub token. Your connected repositories and build history stay in MongoDB. Sign in with the same GitHub account to see them again. Disconnecting a project deletes its runs.

The local runner supports repository-relative `.test.js` files that run with Node's built-in test runner. It provides PostgreSQL through `DATABASE_URL`.

### 4. Send a failure report

Choose either the local helper or a GitHub Actions step. Both send a signed report to `POST /webhook`.

**Local test.** Set `REPROTRACE_SECRET` in your shell to the connected project's webhook secret. From the ReproTrace root, replace the example repository, commit, and file path with values from that project.

```sh
node server/scripts/send-test-report.js --repo OWNER/REPOSITORY --sha FULL_40_CHARACTER_COMMIT_SHA --test-file test/users.test.js
```

The [helper](server/scripts/send-test-report.js) defaults to `http://localhost:3000`. Use `--url` to target a different API base URL.

**GitHub Actions.** Add two Actions secrets in the connected repository.

| Secret | Value |
| --- | --- |
| `REPROTRACE_URL` | An HTTPS base URL that the runner can reach, without the `/webhook` suffix. A GitHub-hosted runner cannot reach your laptop through `localhost`. |
| `REPROTRACE_SECRET` | The webhook secret shown in **Repository setup**. |

Copy the [reporting step](client/src/services/workflow.js) from **Repository setup** into the workflow after the test step. Set `TEST_FILE` to the file that step runs. The snippet uses a fixed path, so a multi-file suite must supply the actual failing path.

### 5. Inspect the build

Open **Build history**, select the test file, and select an attempt to read its output. The live dashboard refreshes every 15 seconds. The runner processes one report at a time and resumes unfinished runs on server startup.

The repository setup snippet signs the GitHub run ID and attempt number along with the commit and file. A new workflow run or GitHub rerun creates a separate history entry and five fresh retries. Redelivering the same signed report preserves its existing result. Older senders without both identifiers still deduplicate by project, commit and file. Replace their reporting step with the current setup snippet to track individual runs.

### Run a test from the Windows demo

Use **Start ReproTrace.bat**, sign in as the repository owner, and open **Live API → Overview → Run test**. Pick a connected repository and a test, then select **Run on GitHub**. The status panel links to the GitHub Actions run. A passing run needs no retries and creates no failure report.

- **asimrana01/Sample_Repo** offers the flaky users test, an intentional failure, a stable test, and the regular suite. An initial pass appears in Build history as **Passed first try** with its original log and duration. **Not reproduced** means the first test failed and all five retries passed. Choose the intentional failure for a predictable retry demonstration.
- **asimrana01/Consistent-Failure-Repo** offers the orders test, a stable test, and the suite. Each failed GitHub run and rerun has its own report, even at the same commit.

Only the Windows demo launcher enables dispatch. It uses the existing Git Credential Manager sign-in for GitHub on this computer. That account must match the signed-in owner. The backend accepts only the listed tests in each repository's `ci.yml` on `main`. It never sends the Git credential to the browser.

## How reproduction works

1. Express verifies the HMAC-SHA256 signature over the raw webhook body, checks the repository, commit SHA, and file path, and queues the run.
2. The [Docker runner](server/runner/dockerRunner.js) checks out the commit in a temporary directory and installs dependencies with lifecycle scripts disabled.
3. Each attempt gets a fresh PostgreSQL 16 container and a Node.js 20 test container on an internal Docker network. The test workspace is read-only.
4. The runner records pass or fail, elapsed milliseconds, and the last 4,000 characters of output per attempt. It cleans up the containers and network, then stores the verdict in MongoDB.

## API reference

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/auth/github`, `/auth/github/callback` | Start and complete GitHub OAuth. |
| POST | `/auth/logout` | End the session. |
| GET | `/api/activity` | Show local rerun container counts and active Sample_Repo workflows. |
| GET | `/api/me` | Get the signed-in user and CSRF token. |
| GET | `/api/repos` | List public repositories owned by the user. |
| GET, POST | `/api/projects` | List or connect repositories. |
| GET, DELETE | `/api/projects/:id` | Read project setup or disconnect the project and remove its runs. |
| GET | `/api/projects/:id/runs` | Return build history and attempts for a connected project. |
| POST | `/api/projects/:id/test-runs` | Start a listed demo test with a single `fixture` input. |
| GET | `/api/projects/:id/test-runs/:runId` | Read the status of a manually dispatched demo workflow. |
| POST | `/webhook` | Receive a signed failure report containing `repo`, `sha`, `testFile` and optionally both `workflowRunId` and `workflowRunAttempt`. |

The server stores sessions in MongoDB and encrypts GitHub tokens and webhook secrets using AES-256-GCM. Session-based write requests require `X-CSRF-Token`. The webhook checks `x-signature-256` instead.

## Build and shutdown

Run `npm run build` inside `client/` to produce the production frontend in `client/dist/`. For production, configure HTTPS, the matching OAuth callback and client URLs, an authenticated MongoDB connection, and `NODE_ENV=production`.

Stop the client and API with Ctrl+C in their terminals. If you started MongoDB with Compose, run `docker compose down` from the project root. The named volume retains the database.
