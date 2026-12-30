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

function Setup({ project }) {
  const { sample, notify } = useWorkspace();
  const [secret, setSecret] = useState('');
  const [visible, reveal] = useState(false);
  const workflow = buildWorkflowSnippet();
  async function toggle() {
    try {
      if (!secret) setSecret(sample ? 'sample-only-webhook-secret' : await api.secret(project.id));
      reveal(!visible);
    } catch (e) {
      notify(e.message);
    }
  }
  if (!sample && project.fullName === 'asimrana01/Sample_Repo') {
    return (
      <section className="panel pad stack">
        <h2>GitHub Actions · Docker retries</h2>
        <p>On pushes and pull requests, CI reruns each failing test file five times with fresh Node.js
          and PostgreSQL containers. ReproTrace checks GitHub for completed reports every 30 seconds while
          the server is running. Successful first attempts do not create a failure report.</p>
        <a className="link" target="_blank" rel="noreferrer"
          href="https://github.com/asimrana01/Sample_Repo/actions/workflows/ci.yml">
          View workflow <ExternalLink/>
        </a>
      </section>
    );
  }
  return (
    <section className="panel pad stack">
      <h2>GitHub Actions setup</h2>
      <p>
        {sample && 'This preview uses a sample secret. '}In your repository, add REPROTRACE_URL and
        REPROTRACE_SECRET under Settings → Secrets and variables → Actions. Use the public server URL and
        the webhook secret below.
      </p>
      <div className="inline wrap">
        <code>{visible ? secret : '••••••••••••••••••'}</code>
        <button className="control" onClick={toggle}>
          {visible ? (
            <>
              <EyeOff />
              Hide secret
            </>
          ) : (
            <>
              <Eye />
              Reveal secret
            </>
          )}
        </button>
        {visible && <CopyButton text={secret} />}
      </div>
      <div className="row">
        <h3>Report a failed test</h3>
        <CopyButton text={workflow}>Copy workflow</CopyButton>
      </div>
      <p>Set TEST_FILE to your test path and add this step after your test command.</p>
      <pre>{workflow}</pre>
    </section>
  );
}

export function Project({ go, id, params }) {
  const { projects, runs, disconnect, sample, notify, loading } = useWorkspace();
  const project = projects.find((p) => p.id === id);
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
          <div className="tabs">
            {['Build history', 'Repository setup'].map((label, i) => (
              <button key={label} aria-pressed={setup === !!i} onClick={() => setSetup(!!i)}>
                {label}
              </button>
            ))}
          </div>
          {setup ? (
            <Setup project={project} />
          ) : (
            <RunTable runs={runs.filter((r) => r.projectId === id)} go={go} />
          )}
          {confirm && (
            <Dialog title="Disconnect repository?" close={() => setConfirm(false)}>
              <p>
                {project.fullName}{' '}
                {sample
                  ? 'will be hidden from this sample workspace.'
                  : 'and its webhook secret and all recorded runs will be permanently deleted from ReproTrace.'}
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
