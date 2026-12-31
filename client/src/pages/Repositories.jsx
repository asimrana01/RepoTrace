import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ChevronRight,
  GitBranch,
  Plus,
  Eye,
  EyeOff,
  ExternalLink,
  BookMarked,
  Trash2,
} from 'lucide-react';
import { useWorkspace } from '../context/DataModeContext.jsx';
import { api, registry } from '../services/reprotraceApi.js';
import { buildWorkflowSnippet } from '../services/workflow.js';
import { Badge, CopyButton, Dialog, Empty, ago } from '../components/ui.jsx';
import { RunTable } from './Quality.jsx';
import { useTestLauncher } from '../components/TestLauncher.jsx';

function GitHub() {
  return (
    <svg width="19" height="19" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
      <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82A7.65 7.65 0 0 1 8 3.86c.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8Z" />
    </svg>
  );
}

export function RepoTable({ projects, runs, go }) {
  const { sample } = useWorkspace();
  return (
    <div className="scroll">
      <table className="repos">
        <thead>
          <tr>
            <th>Repository</th>
            <th>Branch</th>
            <th>Builds</th>
            <th>Flaky tests</th>
            <th>Last activity</th>
            <th>Status</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {projects.map((project) => {
            const history = runs.filter((r) => r.projectId === project.id);
            const open = registry(history, sample).filter((t) => t.status !== 'Fixed').length;
            const [owner, name] = project.fullName.split('/');
            return (
              <tr className="clickable" key={project.id} onClick={() => go('/projects/' + project.id)}>
                <td>
                  <button className="repo-name">
                    <GitHub />
                    <span>
                      {owner}/<strong>{name}</strong>
                    </span>
                  </button>
                </td>
                <td>
                  <span className="branch">
                    <GitBranch />
                    {project.defaultBranch || history[0]?.branch || '—'}
                  </span>
                </td>
                <td>{history.length}</td>
                <td className={open ? 'warning' : ''}>{open}</td>
                <td>{ago(history[0]?.createdAt)}</td>
                <td>
                  <Badge status="Connected" />
                </td>
                <td>
                  <ChevronRight size={15} />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function Connect({ close, go }) {
  const { projects, sample, connect, notify } = useWorkspace();
  const [choices, setChoices] = useState();
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    api
      .available(sample)
      .then(setChoices)
      .catch((e) => setError(e.message));
  }, [sample]);
  const available = choices?.filter(
    (repo) =>
      repo.fullName.toLowerCase().includes(query.toLowerCase()) &&
      !projects.some((p) => p.githubRepoId === repo.githubRepoId),
  );
  async function add(repo) {
    setBusy(true);
    try {
      const id = await connect(repo);
      notify(repo.fullName + ' connected' + (sample ? ' in sample data.' : '.'));
      go('/projects/' + id + '?setup=1');
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  }
  return (
    <Dialog
      title="Connect repository"
      close={() => {
        if (!busy) close();
      }}
    >
      <p>
        {sample
          ? 'Try connecting a sample repository in this session.'
          : 'Choose a public GitHub repository you own.'}
      </p>
      <input
        type="search"
        placeholder="Find a repository"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      {error && <p role="alert">{error}</p>}
      <div className="results">
        {available?.map((repo) => (
          <button disabled={busy} key={repo.id} onClick={() => add(repo)}>
            <GitHub />
            {repo.fullName}
            <Plus />
          </button>
        ))}
        {!available && !error && <Empty>Loading repositories…</Empty>}
        {available?.length === 0 && <Empty>No more matching repositories.</Empty>}
      </div>
    </Dialog>
  );
}

export function Repositories({ go, params }) {
  const { projects, runs } = useWorkspace();
  const [add, setAdd] = useState(false);
  const [query, setQuery] = useState(params.get('repo') || '');
  const filtered = projects.filter((p) => p.fullName.toLowerCase().includes(query.toLowerCase()));
  return (
    <div className="stack">
      <div className="page-head">
        <h1>Repositories</h1>
        <button className="control primary" onClick={() => setAdd(true)}>
          <Plus />
          Connect repository
        </button>
      </div>
      <input
        type="search"
        placeholder="Search connected repositories"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      <section className="panel">
        <div className="panel-head">
          <h2>
            <BookMarked />
            Connected repositories
          </h2>
        </div>
        {filtered.length ? (
          <RepoTable projects={filtered} runs={runs} go={go} />
        ) : (
          <Empty>No connected repositories match.</Empty>
        )}
      </section>
      {add && <Connect close={() => setAdd(false)} go={go} />}
    </div>
  );
}

const tunnelCommand = 'ngrok http 3000';
const quickTunnel = 'cloudflared tunnel --url http://localhost:3000';

function urlIssue(value) {
  if (!value) return '';
  let url;
  try {
    url = new URL(value);
  } catch {
    return 'Enter the full public URL, including https://.';
  }
  if (/(^|\.)localhost\.?$/.test(url.hostname) ||
      /^(127\.|0\.0\.0\.0$|\[::1\]$|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(url.hostname)) {
    return 'GitHub-hosted runners cannot reach local addresses. Use your public backend or tunnel URL.';
  }
  if (url.protocol !== 'https:' || !/^https:\/\//i.test(value)) return 'Use an HTTPS address for the backend.';
  if (url.username || url.password || url.search || url.hash) return 'Remove credentials, query parameters and fragments.';
  if (/\/webhook\/*$/i.test(url.pathname)) return 'Remove /webhook. The workflow adds it automatically.';
  return '';
}

function UrlHelp() {
  return (
    <details className="url-help">
      <summary><ChevronRight size={15} />Where do I find this URL?</summary>
      <div>
        <p><strong>One URL for every demo</strong> — Set up <a href="https://ngrok.com/docs/getting-started/"
          target="_blank" rel="noreferrer">ngrok <ExternalLink size={12} /></a> once with your account.
          With RepoTrace running, open a separate terminal and run the command below.
          A public tunnel makes the backend accessible to anyone with the link.</p>
        <div className="row wrap"><code>{tunnelCommand}</code><CopyButton text={tunnelCommand}>Copy command</CopyButton></div>
        <p>Copy the HTTPS forwarding URL into <code>REPROTRACE_URL</code> in GitHub once.
          Use the same account and command each time. Your assigned dev domain stays the same.
          Keep the terminal open for reports and press <kbd>Ctrl+C</kbd> when finished.</p>
        <p><strong>Already hosting the API?</strong> Use the public HTTPS domain in your hosting
          dashboard or the fixed hostname of a <a href="https://developers.cloudflare.com/tunnel/setup/"
          target="_blank" rel="noreferrer">named Cloudflare Tunnel <ExternalLink size={12} /></a>.</p>
        <details>
          <summary><ChevronRight size={15} />Temporary Cloudflare URL for a single session</summary>
          <p>With <a href="https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/"
            target="_blank" rel="noreferrer">cloudflared installed</a>, run this command and copy
            the HTTPS address ending in <code>.trycloudflare.com</code> from the terminal.
            Each new Quick Tunnel needs a new <code>REPROTRACE_URL</code>. Your webhook secret stays the same.</p>
          <div className="row wrap"><code>{quickTunnel}</code><CopyButton text={quickTunnel}>Copy command</CopyButton></div>
        </details>
      </div>
    </details>
  );
}

function SecretRow({ name, children }) {
  return (
    <div className="setup-secret" role="group" aria-label={name}>
      <div>
        <span className="setup-label">Name</span>
        <div className="setup-name inline wrap">
          <code>{name}</code>
          <CopyButton text={name} iconLabel={'Copy name ' + name} />
        </div>
      </div>
      <div>
        <span className="setup-label">Secret value</span>
        {children}
      </div>
    </div>
  );
}

function Setup({ project }) {
  const { sample, notify } = useWorkspace();
  const [secret, setSecret] = useState('');
  const [loading, setLoading] = useState(false);
  const [url, setUrl] = useState('');
  const issue = urlIssue(url.trim());
  const workflow = buildWorkflowSnippet();
  async function toggle() {
    if (secret) return setSecret('');
    setLoading(true);
    try {
      setSecret(sample ? 'sample-only-webhook-secret' : await api.secret(project.id));
    } catch (e) {
      notify(e.message);
    } finally {
      setLoading(false);
    }
  }
  if (!sample && project.fullName === 'asimrana01/Sample_Repo') {
    return (
      <section className="panel pad stack">
        <h2>GitHub Actions · Docker retries</h2>
        <p><strong>No public URL or webhook secret needed.</strong> RepoTrace reads this repository’s
          reports directly from GitHub Actions.</p>
        <p>On pushes and pull requests, CI reruns each failing test file five times with fresh Node.js
          and PostgreSQL containers. RepoTrace checks GitHub for completed reports every 30 seconds while
          the server is running. Build history shows initial passes separately from five-retry reports.</p>
        <a className="link" target="_blank" rel="noreferrer"
          href="https://github.com/asimrana01/Sample_Repo/actions/workflows/ci.yml">
          View workflow <ExternalLink/>
        </a>
      </section>
    );
  }
  return (
    <div className="stack repo-setup">
      <section className="panel pad stack">
        <div className="row wrap">
          <h2><span>1</span>GitHub Actions setup</h2>
          {sample ? <small>Preview only · Sample webhook secret</small> : (
            <a className="control action" target="_blank" rel="noreferrer"
              href={'https://github.com/' + project.fullName + '/settings/secrets/actions'}>
              Open Actions secrets <ExternalLink />
            </a>
          )}
        </div>
        <p>In GitHub, go to <strong>Settings → Secrets and variables → Actions</strong>.
          Choose <strong>New repository secret</strong> for each row and save its name and value.</p>
        <div className="setup-secrets">
          <SecretRow name="REPROTRACE_URL">
            <div className="setup-value inline wrap">
              <input type="url" className="mono" aria-label="REPROTRACE_URL value"
                aria-describedby="url-hint url-error" aria-invalid={!!issue}
                placeholder="https://your-backend.example.com" spellCheck={false} autoComplete="off"
                value={url} onChange={e => setUrl(e.target.value)} />
              {url.trim() && !issue && <CopyButton key={url} text={url.trim()}>Copy URL</CopyButton>}
            </div>
            <small id="url-error" role="status" className="error">{issue}</small>
            <small id="url-hint">Use a fixed HTTPS address from your host or tunnel so you only set this once.
              Leave off <code>/webhook</code>. Save the value in GitHub.</small>
            {!issue && /\.trycloudflare\.com\/?$/i.test(url.trim()) &&
              <small className="warning">Temporary URL. A new Quick Tunnel will change this address.</small>}
            <UrlHelp />
          </SecretRow>
          <SecretRow name="REPROTRACE_SECRET">
            <div className="setup-value inline wrap">
              <code>{secret || '••••••••••••••••'}</code>
              <button className="control" onClick={toggle} disabled={loading}>
                {secret ? <EyeOff /> : <Eye />}
                {loading ? 'Loading…' : secret ? 'Hide secret' : 'Reveal secret'}
              </button>
              {secret && <CopyButton text={secret}>Copy secret</CopyButton>}
            </div>
            <small>Use this repository’s webhook secret. Keep it out of your workflow file.</small>
          </SecretRow>
        </div>
      </section>
      <section className="panel pad stack">
        <div className="row wrap">
          <h2><span>2</span>Report a failed test</h2>
          <CopyButton text={workflow}>Copy workflow</CopyButton>
        </div>
        <p>In your workflow file under <code>.github/workflows/</code>, paste this step after your test command.
          Replace <code>test/users.test.js</code> in <code>TEST_FILE</code> with your test file’s path.</p>
        <pre>{workflow}</pre>
      </section>
    </div>
  );
}

export function Project({ go, id, params }) {
  const { projects, runs, disconnect, sample, notify, loading } = useWorkspace();
  const project = projects.find((p) => p.id === id);
  const launcher = useTestLauncher({ project, go });
  const [setup, setSetup] = useState(params.has('setup'));
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  async function remove() {
    setBusy(true);
    try {
      await disconnect(project);
      go('/repositories');
      notify(project.fullName + ' disconnected.');
    } catch (e) {
      setBusy(false);
      notify(e.message);
      setConfirm(false);
    }
  }
  return (
    <div className="stack">
      <button className="link" onClick={() => go('/repositories')}>
        <ArrowLeft size={15} />
        All repositories
      </button>
      {!project ? (
        <Empty>{loading ? 'Loading…' : 'Repository unavailable in this workspace.'}</Empty>
      ) : (
        <>
          <div className="page-head">
            <h1>{project.fullName}</h1>
            <div className="inline wrap">
              {launcher.trigger}
              {!sample && (
                <a
                  className="control"
                  href={'https://github.com/' + project.fullName}
                  target="_blank"
                  rel="noreferrer"
                >
                  GitHub <ExternalLink />
                </a>
              )}
              <button className="control" onClick={() => setConfirm(true)}>
                <Trash2 />
                Disconnect
              </button>
            </div>
          </div>
          {launcher.panel}
          <div className="tabs">
            {['Build history', 'Repository setup'].map((label, i) => (
              <button key={label} aria-pressed={setup === !!i} onClick={() => setSetup(!!i)}>
                {label}
              </button>
            ))}
          </div>
          {setup ? (
            <Setup key={project.id} project={project} />
          ) : (
            <RunTable runs={runs.filter((r) => r.projectId === id)} go={go} />
          )}
          {confirm && (
            <Dialog title="Disconnect repository?" close={() => setConfirm(false)}>
              <p>
                {project.fullName}{' '}
                {sample
                  ? 'will be hidden from this sample workspace.'
                  : 'and its webhook secret and all recorded runs will be permanently deleted from RepoTrace.'}
              </p>
              <div className="inline">
                <button className="control" onClick={() => setConfirm(false)}>
                  Cancel
                </button>
                <button disabled={busy} className="control danger" onClick={remove}>
                  Disconnect
                </button>
              </div>
            </Dialog>
          )}
        </>
      )}
    </div>
  );
}
