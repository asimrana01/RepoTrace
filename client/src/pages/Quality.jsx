import { useState, Fragment } from 'react';
import {
  ArrowUpDown,
  ChevronRight,
  GitBranch,
  Check,
  X,
  Play,
  Boxes,
  ScanSearch,
  CalendarClock,
  Database,
  GitCommitHorizontal,
  FileDiff,
  LoaderCircle,
  ThumbsUp,
  ThumbsDown,
  ExternalLink,
} from 'lucide-react';
import { useWorkspace } from '../context/DataModeContext.jsx';
import { inFlight, retryStep } from '../services/progress.js';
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
  const { projects, sample } = useWorkspace();
  const [index, choose] = useState(null);
  const repo = projects.find((p) => p.id === run.projectId);
  return (
    <div className="attempts stack">
      <div className="row wrap">
        <h3>
          {repo?.fullName} · {run.sha.slice(0, 7)}
        </h3>
        <div className="inline wrap">
          {!sample && repo && run.workflowRunId && (
            <a className="control" target="_blank" rel="noreferrer"
              href={'https://github.com/' + repo.fullName + '/actions/runs/' + run.workflowRunId +
                (run.jobId ? '/job/' + run.jobId : '/attempts/' + run.workflowRunAttempt)}>
              GitHub Actions <ExternalLink />
            </a>
          )}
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
          {run.status === 'flaky' && (
            <button className="control action" onClick={() => go('/investigations/' + run.id)}>
              Open investigation <ChevronRight />
            </button>
          )}
        </div>
      </div>
      {run.errorMessage && <p>{run.errorMessage}</p>}
      {run.attempts.length ? (
        <div className="attempt-list">
          {run.attempts.map((a, i) => (
            <div key={a.number}>
              <button className="attempt-toggle" aria-expanded={index === i}
                onClick={() => choose(index === i ? null : i)}>
                <ChevronRight className={index === i ? 'rotate' : ''} />
                <strong>{run.status === 'passed' ? 'Initial test' : 'Attempt ' + a.number}</strong>
                <span className={a.passed ? 'success' : 'error'}>
                  {a.passed ? <Check /> : <X />} {a.passed ? 'Passed' : 'Failed'}
                </span>
                <small>{a.durationMs} ms</small>
              </button>
              {index === i && <pre>{a.log || 'No output captured.'}</pre>}
            </div>
          ))}
        </div>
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
                      {r.sha.slice(0, 7)} {r.branch && ' · ' + r.branch}{r.workflowRunId && ' · Run ' + r.workflowRunId}
                      {r.workflowRunAttempt > 1 && ' · Attempt ' + r.workflowRunAttempt}
                    </small>
                  </td>
                  <td>
                    <Badge status={r.status} />
                    {inFlight(r) && <small className="history-step">{retryStep(r)}</small>}
                  </td>
                  <td>
                    <div className="marks">
                      {r.attempts.map((a) => (
                        <i className={a.passed ? 'green' : 'red'} key={a.number} />
                      ))}
                    </div>
                    <small>
                      {r.status === 'passed' ? 'No retries' : inFlight(r) ? r.attempts.length + '/5 complete' : r.attempts.length
                        ? r.attempts.filter(a => a.passed).length + '/' + r.attempts.length + ' passed'
                        : 'No attempts'}
                    </small>
                  </td>
                  <td>{r.attempts.length ? (duration / 1000).toFixed(2) + 's' : '—'}</td>
                  <td>{dateTime(r.createdAt)}</td>
                </tr>
                {open && <tr className="detail">
                  <td colSpan="5">
                    <Attempts run={r} go={go} />
                  </td>
                </tr>}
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
  const [filter, setFilter] = useState(params.get('status') === 'not_reproduced' ? 'not_reproduced' : '');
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
          {['', ...(runs.some(r => r.status === 'passed') ? ['passed'] : []), 'flaky', 'consistently_failing', 'not_reproduced'].map((key) => (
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
          : 'Rates show the share of retry reports classified as flaky. First-pass results are excluded.'}{' '}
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

function Patch({ diff }) {
  const [open, setOpen] = useState(false);
  const lines = diff.trimEnd().split('\n');
  const tone = line => /^\+(?!\+\+)/.test(line) ? 'add' : /^-(?!--)/.test(line) ? 'del' : '';
  return (
    <div className="patch-box">
      <button className="patch-toggle" aria-expanded={open} onClick={() => setOpen(!open)}>
        <ChevronRight className={open ? 'rotate' : ''} />
        <FileDiff /> Proposed patch
        <span className="mono"><b className="success">+{lines.filter(l => tone(l) === 'add').length}</b>
          {'  '}<b className="error">−{lines.filter(l => tone(l) === 'del').length}</b></span>
      </button>
      {open && <div className="patch-content">
        <pre className="diff">{lines.map((line, i) => (
          <span key={i} className={tone(line)}>{line}{'\n'}</span>
        ))}</pre>
        <CopyButton text={diff}>Copy patch</CopyButton>
      </div>}
    </div>
  );
}

function SampleReport({ item, run, go }) {
  const { feedback, setFeedback, projects, activity, simulate } = useWorkspace();
  const { report, review, verdict } = feedback[run.id] || {};
  const job = activity.local.find(entry => entry.runId === run.id);
  const validating = !!job;
  const passed = review?.passed === 30;
  const status = validating ? 'running' : review?.decision || (passed ? 'Validated' :
    report ? (report.diff ? 'Ready to validate' : 'Needs Review') : 'Flaky');
  const repo = projects.find(p => p.id === run.projectId);
  function save(changes) {
    setFeedback(prev => ({ ...prev, [run.id]: { ...prev[run.id], ...changes } }));
  }
  function start() {
    save({ report: item || {
      category: 'Cause undetermined', cause: 'No sample diagnosis is available for this file.',
    } });
  }
  function validate() {
    save({ review: null });
    simulate(run);
  }
  function decide(decision) {
    save({ review: { ...review, decision } });
  }

  return (
    <article className="panel pad stack investigation">
      <div className="row wrap">
        <div className="case-title">
          <small className="inline wrap">{repo?.fullName}
            <span className="mono"><GitCommitHorizontal size={15} /> {run.sha.slice(0, 7)}</span>
            Sample data
          </small>
          <h2 className="mono">{run.testFile}</h2>
        </div>
        <Badge status={status} />
      </div>
      <div className="row wrap">
        <button className="link" onClick={() => go('/runs/' + run.id)}>
          View {run.attempts.length} attempts <ChevronRight size={15} />
        </button>
        {!report && <button className="control action" onClick={start}>
          <ScanSearch /> Start investigation
        </button>}
      </div>
      {report && <>
        <section className="rule cause">
          <div className="row wrap">
            <div><small>Root cause</small><h2>{report.category}</h2></div>
            {report.confidence != null && <div className="confidence">
              <div className="row"><small>Confidence</small><strong>{report.confidence}%</strong></div>
              <progress aria-label="Confidence" max={100} value={report.confidence} />
            </div>}
          </div>
          <p>{report.cause}</p>
          <small>{report.evidence}</small>
        </section>
        {report.diff ? <>
          <Patch diff={report.diff} />
          <div className="row wrap">
            <div>
              <h3>Patch validation</h3>
              <small>Simulation · 30 reruns in 5 containers</small>
            </div>
            <button className="control action" disabled={validating} onClick={validate}>
              {validating ? <LoaderCircle className="spin" /> : <Play />}
              {validating ? 'Validating…' : review ? 'Validate again' : 'Validate patch'}
            </button>
          </div>
          {(validating || review) && <div className="validation-state" role="status">
            <div className="row wrap">
              <span className="inline"><Boxes size={18} />
                Simulated containers <strong>{job?.count ?? 0}</strong>
              </span>
              {validating ? <span>Simulating reruns · {job.total}/30</span>
                : review && <strong className={passed ? 'success' : 'error'}>
                  {review.error || (review.passed + '/' + review.total + ' reruns passed')}
                </strong>}
            </div>
            {validating && <progress aria-label="Reruns completed" value={job.total} max={30} />}
          </div>}
          {passed && !validating && <div className="row wrap">
            <small>{review.decision ? 'Patch ' + review.decision.toLowerCase() + '. ' : ''}
              Sample decision only.</small>
            <div className="inline">
              {review.decision !== 'Rejected' && <button className="control" onClick={() => decide('Rejected')}><X /> Reject</button>}
              {review.decision !== 'Accepted' && <button className="control action" onClick={() => decide('Accepted')}><Check /> Accept patch</button>}
            </div>
          </div>}
        </> : <div className="validation-state">
          <h3>Manual review needed</h3>
          <p>{report.validation || 'No verified patch is available for this failure.'}</p>
        </div>}
        <div className="row wrap rule">
          <small>Was the verdict accurate?</small>
          <div className="inline">
            {['accurate', 'incorrect'].map((v, i) => (
              <button className="control" key={v} aria-pressed={verdict === v}
                onClick={() => save({ verdict: v })}>
                {i ? <ThumbsDown /> : <ThumbsUp />}{i ? 'Incorrect' : 'Accurate'}
              </button>
            ))}
          </div>
        </div>
      </>}
    </article>
  );
}

function PlannedInvestigation({ go, id }) {
  const { runs, changeMode } = useWorkspace();
  const run = runs.find(r => r.id === id);
  return (
    <div className="stack">
      <div className="page-head"><h1>Investigations</h1></div>
      <section className="panel phase-notice">
        <span className="phase-icon"><CalendarClock size={25} /></span>
        <div className="stack">
          <div>
            <h2>Planned in Phase 2</h2>
            <p>Live API currently reproduces failures and classifies the results.
              Switch to Sample Data to explore root cause analysis, proposed patches and simulated validation.</p>
          </div>
          <div className="inline wrap">
            <button className="control action" onClick={() => {
              changeMode('sample');
              go('/investigations');
            }}>
              <Database /> Preview with sample data
            </button>
            <button className="control" onClick={() => go(run ? '/runs/' + run.id : '/runs')}>
              {run ? 'Back to build' : 'Build history'}
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}

export function Investigations(props) {
  const { sample } = useWorkspace();
  return sample ? <SampleInvestigations {...props} /> : <PlannedInvestigation {...props} />;
}

function SampleInvestigations({ go, id, params }) {
  const { reports, runs } = useWorkspace();
  const [repo, choose] = useState(params.get('repo') || '');
  const matches = runs.filter(r => r.status === 'flaky' && (!repo || r.projectId === repo));
  const byRun = matches.find(r => r.id === id);
  const items = byRun
    ? [{ run: byRun, item: reports.find(item => item.file === byRun.testFile) }]
    : reports.filter(item => !id || item.id === id).map(item => ({
        item, run: matches.find(r => r.testFile === item.file),
      })).filter(entry => entry.run);
  return (
    <div className="stack">
      <div className="page-head">
        <h1>Investigations</h1>
        {id ? <button className="control" onClick={() => go('/investigations')}>All investigations</button>
          : <ProjectFilter value={repo} onChange={choose} />}
      </div>
      <div className="preview-note inline wrap">
        <span className="planned"><CalendarClock size={15} /> Phase 2 preview</span>
        <p>All diagnoses, confidence scores, patches and validation results use sample data.
          No containers run and no repository changes are made.</p>
      </div>
      {items.map(({ run, item }) => <SampleReport key={run.id} item={item} run={run} go={go} />)}
      {!items.length && <div className="panel"><Empty>No sample builds for this selection.</Empty></div>}
    </div>
  );
}
