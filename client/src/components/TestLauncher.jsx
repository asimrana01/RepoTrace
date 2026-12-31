import { useEffect, useState } from 'react';
import { Boxes, CircleAlert, ArrowRight, CheckCircle2, ExternalLink, GitBranch, LoaderCircle, Play, X } from 'lucide-react';
import { demoTestStatus, runDemoTest } from '../api/projects.js';
import { useWorkspace } from '../context/DataModeContext.jsx';
import { inFlight, matchingReports, retryStep } from '../services/progress.js';
import { Dialog, labels } from './ui.jsx';

const tests = {
  users: ['Flaky users test', 'test/users.test.js', 'A timing race can pass or fail on the first run.'],
  broken: ['Intentional failure', 'test/broken.test.js', 'A deliberately failing assertion demonstrates consistent failure.'],
  orders: ['Order total', 'test/orders.test.js', 'The order calculation ignores item quantities. Expect a failure.'],
  stable: ['Stable test', 'test/stable.test.js', 'Expected to pass without starting retries.'],
  suite: ['Full suite', '', 'Run the regular test suite and retry each failing file.'],
};

function Picker({ projects, initial, close, started }) {
  const [project, setProject] = useState(initial);
  const [fixture, setFixture] = useState(initial.testFixtures[0]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  function changeRepo(id) {
    const next = projects.find(p => p.id === id);
    setProject(next);
    setFixture(next.testFixtures[0]);
    setError('');
  }
  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const requested = Date.now();
      const runId = await runDemoTest(project.id, fixture);
      started({ projectId: project.id, fixture, runId, requested });
    } catch (err) {
      setError(err.name === 'Error' ? err.message : 'Could not confirm the run. Check GitHub Actions before retrying.');
      setBusy(false);
    }
  }
  return (
    <Dialog title="Run test" close={() => { if (!busy) close(); }}>
      <form className="test-picker" onSubmit={submit}>
        <div className="row">
          <label htmlFor="demo-project">GitHub repository</label>
          <span className="branch"><GitBranch /> main</span>
        </div>
        <select id="demo-project" disabled={busy || projects.length === 1} value={project.id}
          onChange={e => changeRepo(e.target.value)}>
          {projects.map(p => <option value={p.id} key={p.id}>{p.fullName}</option>)}
        </select>
        <fieldset disabled={busy}>
          <legend>Choose a test</legend>
          {project.testFixtures.map(key => {
            const [name, file, description] = tests[key];
            return (
              <label className="test-option" key={key}>
                <input type="radio" name="fixture" checked={fixture === key} value={key}
                  onChange={() => { setFixture(key); setError(''); }} />
                <span>
                  <span className="inline wrap"><strong>{name}</strong>{file && <code>{file}</code>}</span>
                  <small>{description}</small>
                </span>
              </label>
            );
          })}
        </fieldset>
        <p>GitHub Actions runs the selected test. Only failures trigger five Docker retries.
          {project.testFixtures.includes('users') && ' Build history also records first-pass results.'}</p>
        {error && <div role="alert">{error}</div>}
        <div className="row">
          <button className="control" type="button" disabled={busy} onClick={close}>Cancel</button>
          <button className="control action" disabled={busy} type="submit">
            {busy ? <><LoaderCircle className="spin" /> Starting…</> : <><Play /> Run on GitHub</>}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

function RetryProgress({ run, repo, go }) {
  const { activity } = useWorkspace();
  const completed = run.attempts.length;
  const containers = activity?.local?.find(item => item.runId === run.id)?.count;
  return (
    <section className="panel retry-progress" aria-label={'Live retries for ' + run.testFile}>
      <div className="row wrap">
        <div className="retry-title inline">
          <Boxes size={20} />
          <div>
            <strong>{repo} · {run.testFile}</strong>
            <div className="inline wrap">
              <code>{run.sha.slice(0, 7)}</code>
              <span>CI failed</span>
              {containers > 0 && <span>{containers} active container{containers === 1 ? '' : 's'}</span>}
            </div>
          </div>
        </div>
        <button className="link" onClick={() => go('/runs/' + run.id)}>View attempts <ArrowRight size={15} /></button>
      </div>
      <div className="row wrap retry-status" role="status">
        <span className="inline"><LoaderCircle size={15} className="spin" />{retryStep(run)}</span>
        <span>{completed}/5 complete</span>
      </div>
      <div className="retry-meter" aria-label="Retry outcomes">
        {Array.from({ length: 5 }, (_, i) => {
          const attempt = run.attempts[i];
          const current = i === completed && ['test', 'database'].includes(run.stage);
          const state = attempt ? (attempt.passed ? 'Passed' : 'Failed') : current ? 'Running' : 'Pending';
          return <span key={i} data-state={state} title={'Retry ' + (i + 1) + ' · ' + state}>
            <span className="retry-label">{i + 1} · </span>{state}
          </span>;
        })}
      </div>
    </section>
  );
}

function RunProgress({ job, project, dismiss, go }) {
  const { runs } = useWorkspace();
  const [info, setInfo] = useState({ status: 'queued' });
  const [offline, setOffline] = useState(false);
  const [waiting, setWaiting] = useState(() => Date.now() - job.requested < 20 * 60_000);
  const { runId, fixture, requested } = job;
  useEffect(() => {
    if (!runId) return;
    const controller = new AbortController();
    let timer;
    async function poll() {
      try {
        const result = await demoTestStatus(project.id, runId,
          AbortSignal.any([controller.signal, AbortSignal.timeout(14000)]));
        if (controller.signal.aborted) return;
        setOffline(false);
        setInfo(result);
        if (result.status === 'completed') return;
      } catch {
        if (controller.signal.aborted) return;
        setOffline(true);
      }
      if (Date.now() - requested < 20 * 60_000) timer = setTimeout(poll, 6000);
      else setOffline(true);
    }
    poll();
    return () => { clearTimeout(timer); controller.abort(); };
  }, [project.id, runId, requested]);

  useEffect(() => {
    if (info.conclusion !== 'failure') return;
    const timer = setTimeout(() => setWaiting(false), 90000);
    return () => clearTimeout(timer);
  }, [info.conclusion]);

  const reports = matchingReports(runs, job, info.sha, tests[fixture][1], info.runAttempt);
  const report = reports.length === 1 ? reports[0] : null;
  const local = project.testFixtures.includes('orders');
  const reused = report && !report.workflowRunId && Date.parse(report.updatedAt) < requested;
  const passed = info.conclusion === 'success' || report?.status === 'passed';
  const failed = info.conclusion === 'failure';
  const done = info.status === 'completed';
  const url = 'https://github.com/' + project.fullName + '/actions/' + (runId ? 'runs/' + runId : 'workflows/ci.yml');
  let status = info.status === 'in_progress' ? 'Running on GitHub' : 'Queued on GitHub';
  const pending = failed && waiting && !reports.length;
  const previous = failed && local && !waiting && !reports.length && runs.find(r =>
    r.projectId === project.id && r.sha === info.sha && r.testFile === tests[fixture][1] &&
    !r.workflowRunId && !inFlight(r) && r.status !== 'error');
  const busy = runId && !offline && ((!done && !reports.length) || pending);
  if (!runId) status = 'Request accepted. Follow the workflow on GitHub.';
  else if (offline) status = 'Live status unavailable. Check GitHub Actions.';
  else if (passed) status = 'Passed on the first run. No retries needed.';
  else if (failed) status = !waiting ? 'CI failed. No retry report yet. Check the reporting step on GitHub.'
    : local ? 'CI failed. Waiting for the signed failure report…'
      : 'CI failed. Waiting for the five Docker results from GitHub Actions…';
  else if (done) status = 'GitHub Actions · ' + (info.conclusion || 'completed').replaceAll('_', ' ');
  else if (info.step) status = 'GitHub Actions · ' + info.step.replaceAll('ReproTrace', 'RepoTrace');
  if (previous) status = 'No new report. Previous result for this commit · ' + labels[previous.status];
  if (reports.some(inFlight)) status = 'CI failed. Docker retries are in progress below.';
  else if (report?.status === 'passed') status = 'Passed first try · No retries needed · Saved to Build history';
  else if (report?.status === 'error') status = 'Docker run stopped. Open the report for details.';
  else if (report) status = (reused ? 'Saved result for this commit · No new retries · ' : '') +
    labels[report.status] + ' · ' + report.attempts.filter(a => a.passed).length + '/5 retries passed';
  else if (reports.length) status = reports.length + ' test results saved to Build history';
  return (
    <section className="panel demo-run row wrap" aria-label="Latest test run">
      <div className="inline">
        {passed ? <CheckCircle2 className="success" /> : busy
          ? <LoaderCircle className="spin" /> : failed || report?.status === 'error'
            ? <CircleAlert className="error" /> : <GitBranch />}
        <div>
          <strong>{tests[fixture][0]} · {project.fullName.split('/')[1]}</strong>
          <div role="status">{status}</div>
        </div>
      </div>
      <div className="inline wrap">
        <a className="link" target="_blank" rel="noreferrer" href={url}>GitHub Actions <ExternalLink size={14} /></a>
        {!reports.some(inFlight) && (reports.length > 0 || (failed && !waiting)) && (
          <button className="control" onClick={() => go(report || previous ? '/runs/' + (report || previous).id : '/runs?repo=' + project.id)}>
            {previous ? 'Previous result' : report ? 'View results' : 'Build history'} <ArrowRight />
          </button>
        )}
        <button className="icon" aria-label="Dismiss test status" onClick={dismiss}><X size={16} /></button>
      </div>
    </section>
  );
}

export function useTestLauncher({ go, project, preferredId, select }) {
  const { projects, sample, user, runs, activity } = useWorkspace();
  const key = 'reprotrace-last-test-' + user?.githubId;
  const [open, setOpen] = useState(false);
  const [job, setJob] = useState(() => {
    try { return JSON.parse(sessionStorage.getItem(key)); } catch { return null; }
  });
  const available = (project ? [project] : projects).filter(p => p.testFixtures?.length);
  if (sample) return {};
  const scope = project?.id || preferredId;
  const active = runs.filter(r => inFlight(r) && (!scope || r.projectId === scope));
  const initial = available.find(p => p.id === preferredId) ||
    available.find(p => p.testFixtures.includes('users')) || available[0];
  const last = available.find(p => (!scope || scope === p.id) && p.id === job?.projectId && p.testFixtures.includes(job.fixture));
  const hosted = project && activity?.hosted?.filter(item =>
    item.projectId === project.id && item.workflowRunId !== job?.runId &&
    !runs.some(run => run.workflowRunId === item.workflowRunId));
  function remember(next) {
    setJob(next);
    setOpen(false);
    if (next && preferredId) select?.(next.projectId);
    try {
      if (next) sessionStorage.setItem(key, JSON.stringify(next));
      else sessionStorage.removeItem(key);
    } catch { /* The current page still tracks the run if browser storage is disabled. */ }
  }
  return {
    trigger: !!available.length && <button className="control action" onClick={() => setOpen(true)}><Play /> Run test</button>,
    panel: <>
      {open && initial && <Picker projects={available} initial={initial} close={() => setOpen(false)} started={remember} />}
      {last && <RunProgress key={job.requested} job={job} project={last} go={go} dismiss={() => remember(null)} />}
      {hosted?.map(item => (
        <section key={item.workflowRunId} className="panel demo-run row wrap" aria-label="Hosted test run">
          <div className="inline">
            <LoaderCircle className="spin" />
            <div>
              <strong>Running on GitHub Actions · {item.sha.slice(0, 7)}</strong>
              <div role="status">GitHub sends retry results when the job finishes.</div>
            </div>
          </div>
          <a className="link" target="_blank" rel="noreferrer"
            href={'https://github.com/' + project.fullName + '/actions/runs/' + item.workflowRunId}>
            GitHub Actions <ExternalLink size={14} />
          </a>
        </section>
      ))}
      {active.map(run => <RetryProgress key={run.id} run={run} go={go}
        repo={projects.find(p => p.id === run.projectId)?.fullName.split('/').pop()} />)}
    </>,
  };
}
