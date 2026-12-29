import { useState, Fragment } from 'react';
import {
  ArrowUpDown,
  ChevronRight,
  GitBranch,
  Check,
  X,
  RotateCw,
  ThumbsUp,
  ThumbsDown,
  ExternalLink,
} from 'lucide-react';
import { useWorkspace } from '../context/DataModeContext.jsx';
import { Select, Empty, Badge, CopyButton, dateTime, labels } from '../components/ui.jsx';

function ProjectFilter({ value, onChange }) {
  const { projects } = useWorkspace();
  return (
    <Select
      label="Filter by repository"
      value={value}
      onChange={onChange}
      icon={GitBranch}
      options={[['', 'All repositories'], ...projects.map((p) => [p.id, p.fullName.split('/').pop()])]}
    />
  );
}

function Attempts({ run, go }) {
  const { reports, projects, sample } = useWorkspace();
  const report = reports.find((r) => r.file === run.testFile);
  const [index, choose] = useState(0);
  const current = run.attempts[index];
  const repo = projects.find((p) => p.id === run.projectId);
  return (
    <div className="attempts stack">
      <div className="row wrap">
        <h3>
          {repo?.fullName} · {run.sha.slice(0, 7)}
        </h3>
        <div className="inline wrap">
          {!sample && repo && (
            <a
              className="control"
              href={`https://github.com/${repo.fullName}/commit/${encodeURIComponent(run.sha)}`}
              target="_blank"
              rel="noreferrer"
            >
              View commit <ExternalLink />
            </a>
          )}
          {report && run.status === 'flaky' && (
            <button className="control" onClick={() => go('/investigations/' + report.id)}>
              Open investigation <ChevronRight />
            </button>
          )}
        </div>
      </div>
      {run.errorMessage && <p>{run.errorMessage}</p>}
      {current ? (
        <>
          <div className="inline wrap">
            {run.attempts.map((a, i) => (
              <button
                key={a.number}
                className="control"
                aria-pressed={index === i}
                onClick={() => choose(i)}
              >
                {a.passed ? <Check className="success" /> : <X className="error" />}Attempt {a.number} ·{' '}
                {a.durationMs} ms
              </button>
            ))}
          </div>
          <pre>{current.log || 'No output captured.'}</pre>
        </>
      ) : (
        <p>No attempts recorded yet.</p>
      )}
    </div>
  );
}

export function RunTable({ runs, go, id }) {
  const [expanded, setExpanded] = useState(id);
  if (!runs.length)
    return (
      <div className="panel">
        <Empty>No matching builds.</Empty>
      </div>
    );
  return (
    <div className="panel scroll">
      <table className="history">
        <thead>
          <tr>
            <th>Test file / commit</th>
            <th>Verdict</th>
            <th>Attempts</th>
            <th>Duration</th>
            <th>Started</th>
          </tr>
        </thead>
        <tbody>
          {runs.map((r) => {
            const open = expanded === r.id;
            const duration = r.attempts.reduce((sum, a) => sum + a.durationMs, 0);
            return (
              <Fragment key={r.id}>
                <tr className="clickable" onClick={() => setExpanded(open ? null : r.id)}>
                  <td>
                    <button className="file" aria-expanded={open}>
                      <ChevronRight className={open ? 'rotate' : ''} />
                      {r.testFile}
                    </button>
                    <small className="mono">
                      {r.sha.slice(0, 7)} {r.branch && ' · ' + r.branch}
                    </small>
                  </td>
                  <td>
                    <Badge status={r.status} />
                    {r.status === 'consistently_failing' && (
                      <small>AI skipped — deterministic failure</small>
                    )}
                  </td>
                  <td>
                    <div className="marks">
                      {r.attempts.map((a) => (
                        <i className={a.passed ? 'green' : 'red'} key={a.number} />
                      ))}
                    </div>
                    <small>
                      {r.attempts.filter((a) => a.passed).length}/{r.attempts.length} passed
                    </small>
                  </td>
                  <td>{r.attempts.length ? (duration / 1000).toFixed(2) + 's' : '—'}</td>
                  <td>{dateTime(r.createdAt)}</td>
                </tr>
                <tr className="detail">
                  <td colSpan="5">
                    <div className={open ? 'expand open' : 'expand'} inert={!open}>
                      <div>
                        <Attempts run={r} go={go} />
                      </div>
                    </div>
                  </td>
                </tr>
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function HistoryPage({ go, id, params }) {
  const { runs } = useWorkspace();
  const [query, setQuery] = useState(params.get('file') || '');
  const [repo, choose] = useState(params.get('repo') || '');
  const [filter, setFilter] = useState('');
  const visible = runs.filter(
    (r) =>
      (!repo || repo === r.projectId) &&
      (!filter || filter === r.status) &&
      [r.sha, r.branch, r.testFile].some((s) => s?.toLowerCase().includes(query.toLowerCase())),
  );
  const target = visible.find((r) => r.id === id);
  return (
    <div className="stack">
      <div className="page-head">
        <h1>Build history</h1>
        <ProjectFilter value={repo} onChange={choose} />
      </div>
      <div className="row wrap">
        <div className="tabs">
          {['', 'flaky', 'consistently_failing', 'not_reproduced'].map((key) => (
            <button aria-pressed={key === filter} key={key} onClick={() => setFilter(key)}>
              {labels[key] || 'All'}
            </button>
          ))}
        </div>
        <input
          type="search"
          placeholder="Find file, branch or SHA"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>
      {target && (
        <button className="link" onClick={() => go('/runs')}>
          Show all builds
        </button>
      )}
      <RunTable runs={target ? [target] : visible} id={id} go={go} />
    </div>
  );
}

export function Registry({ go, params }) {
  const { registry, sample } = useWorkspace();
  const [status, setStatus] = useState('');
  const [repo, choose] = useState(params.get('repo') || '');
  const [asc, toggle] = useState(false);
  const matches = registry.filter(
    (t) => (!status || t.status === status) && (!repo || t.run.projectId === repo),
  );
  if (asc) matches.reverse();
  return (
    <div className="stack">
      <div className="page-head">
        <h1>Flaky tests</h1>
        <div className="inline wrap">
          <ProjectFilter value={repo} onChange={choose} />
          <Select
            label="Filter by status"
            value={status}
            onChange={setStatus}
            options={[['', 'All statuses'], ...['Open', 'Needs Review', 'Fixed'].map((s) => [s, s])]}
          />
        </div>
      </div>
      <p>
        {sample
          ? 'Historical flakiness rates from the sample dataset.'
          : 'Rates show the share of recorded runs classified as flaky.'}{' '}
        Select a file to inspect its builds.
      </p>
      <section className="panel scroll">
        <table>
          <thead>
            <tr>
              <th>Test file</th>
              <th aria-sort={asc ? 'ascending' : 'descending'}>
                <button className="inline" onClick={() => toggle(!asc)}>
                  Flakiness rate <ArrowUpDown size={14} />
                </button>
              </th>
              <th>First seen</th>
              <th>Last seen</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {matches.map(({ key, run, rate, first, last, status }) => (
              <tr
                key={key}
                className="clickable"
                onClick={() =>
                  go('/runs?repo=' + run.projectId + '&file=' + encodeURIComponent(run.testFile))
                }
              >
                <td>
                  <button className="file">{run.testFile}</button>
                </td>
                <td>
                  <div className="inline">
                    {rate}%<meter min="0" max="100" value={rate} />
                  </div>
                </td>
                <td>{dateTime(first)}</td>
                <td>{dateTime(last)}</td>
                <td>
                  <Badge status={status} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!matches.length && <Empty>No matching flaky tests.</Empty>}
      </section>
    </div>
  );
}

function Report({ item, go }) {
  const { feedback, setFeedback, runs } = useWorkspace();
  const state = feedback[item.id] || {};
  const [busy, setBusy] = useState(false);
  function save(changes) {
    setFeedback((prev) => ({ ...prev, [item.id]: { ...prev[item.id], ...changes } }));
  }
  async function validate() {
    setBusy(true);
    await new Promise((resolve) => setTimeout(resolve, 1200));
    save({ last: new Date().toLocaleTimeString() });
    setBusy(false);
  }
  const run = runs.find((r) => r.testFile === item.file);
  return (
    <article className="panel pad stack">
      <div className="row wrap">
        <h2 className="mono">{item.file}</h2>
        <Badge
          status={busy ? 'running' : state.decision || (item.diff ? 'Validated' : 'Needs Human Review')}
        />
      </div>
      <div className="row wrap rule">
        <div>
          <small>Root cause · {item.confidence}% confidence</small>
          <h2>{item.category}</h2>
        </div>
        <button className="control" onClick={() => go('/runs/' + run.id)}>
          View evidence <ChevronRight />
        </button>
      </div>
      <p>
        {item.cause} {item.evidence}
      </p>
      {item.diff && (
        <div>
          <div className="row">
            <h3>Proposed patch</h3>
            <CopyButton text={item.diff}>Copy Patch</CopyButton>
          </div>
          <pre className="diff">
            {item.diff
              .trimEnd()
              .split('\n')
              .map((line, i) => (
                <span
                  key={i}
                  className={/^\+(?!\+\+)/.test(line) ? 'add' : /^-(?!--)/.test(line) ? 'del' : ''}
                >
                  {line}
                  {'\n'}
                </span>
              ))}
          </pre>
        </div>
      )}
      <div className="row wrap rule">
        <div role="status">
          <h3 className={busy ? '' : item.diff ? 'success' : 'error'}>
            {busy ? 'Running sandbox validation…' : item.validation}
          </h3>
          {state.last && <small>Sample validation completed at {state.last}</small>}
        </div>
        <div className="inline wrap">
          <button className="control" disabled={busy} onClick={validate}>
            <RotateCw />
            Re-run Validation
          </button>
          {item.diff && (
            <>
              <button
                className="control"
                disabled={busy}
                aria-pressed={state.decision === 'Rejected'}
                onClick={() => save({ decision: 'Rejected' })}
              >
                <X />
                Reject Fix
              </button>
              <button
                className="control primary"
                disabled={busy}
                aria-pressed={state.decision === 'Accepted'}
                onClick={() => save({ decision: 'Accepted' })}
              >
                <Check />
                Accept Fix
              </button>
            </>
          )}
        </div>
      </div>
      <div className="row wrap rule">
        <h3>{state.verdict ? 'Verdict marked ' + state.verdict : 'Was the verdict accurate?'}</h3>
        <div className="inline wrap">
          {['accurate', 'incorrect'].map((v, i) => (
            <button
              className="control"
              key={v}
              aria-pressed={state.verdict === v}
              onClick={() => save({ verdict: v })}
            >
              {i ? <ThumbsDown /> : <ThumbsUp />}
              {i ? 'Incorrect' : 'Verdict Accurate'}
            </button>
          ))}
        </div>
      </div>
    </article>
  );
}

export function Investigations({ go, id, params }) {
  const { reports, runs, sample } = useWorkspace();
  const [repo, choose] = useState(params.get('repo') || '');
  const items = reports.filter(
    (item) =>
      (!id || id === item.id) &&
      (!repo || runs.some((r) => r.testFile === item.file && r.projectId === repo)),
  );
  return (
    <div className="stack">
      <div className="page-head">
        <h1>Investigations</h1>
        {id ? (
          <button className="control" onClick={() => go('/investigations')}>
            All reports
          </button>
        ) : (
          <ProjectFilter value={repo} onChange={choose} />
        )}
      </div>
      {items.map((item) => (
        <Report key={item.id} item={item} go={go} />
      ))}
      {!items.length && (
        <div className="panel">
          <Empty>
            {sample
              ? 'No reports for this selection.'
              : 'Investigation reports and patch validation are available in Sample Data only.'}
          </Empty>
        </div>
      )}
    </div>
  );
}
