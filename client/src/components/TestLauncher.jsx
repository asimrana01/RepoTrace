import { useEffect, useState } from 'react';
import { ArrowRight, CheckCircle2, ExternalLink, GitBranch, LoaderCircle, Play, X } from 'lucide-react';
import { demoTestStatus, runDemoTest } from '../api/projects.js';
import { useWorkspace } from '../context/DataModeContext.jsx';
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
      const runId = await runDemoTest(project.id, fixture);
      started({ projectId: project.id, fixture, runId, requested: Date.now() });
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
        <p>GitHub Actions runs the selected test. Only failures trigger five Docker retries
          and appear in Build history.</p>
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

function RunProgress({ job, project, dismiss, go }) {
  const { runs } = useWorkspace();
  const [info, setInfo] = useState({ status: 'queued' });
  const [offline, setOffline] = useState(false);
  const [waiting, setWaiting] = useState(true);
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

  // Only an exact Actions run ID can identify a specific retry report. The webhook
  // integration deduplicates by commit, so link to the project's history instead.
  const reports = runs.filter(r => runId && r.projectId === project.id && r.workflowRunId === runId);
  const report = reports.length === 1 ? reports[0] : null;
  const passed = info.conclusion === 'success';
  const failed = info.conclusion === 'failure';
  const done = info.status === 'completed';
  const url = 'https://github.com/' + project.fullName + '/actions/' + (runId ? 'runs/' + runId : 'workflows/ci.yml');
  let status = info.status === 'in_progress' ? 'Running on GitHub' : 'Queued on GitHub';
  if (!runId) status = 'Request accepted. Follow the workflow on GitHub.';
  else if (offline) status = 'Live status unavailable. Check GitHub Actions.';
  else if (passed) status = 'Passed on the first run. No retries needed.';
  else if (failed) status = waiting ? 'CI failed. Waiting for the retry report…' : 'CI failed. Check the job logs for report delivery.';
  else if (done) status = 'GitHub Actions · ' + (info.conclusion || 'completed').replaceAll('_', ' ');
  if (failed && project.testFixtures.includes('orders')) status = 'CI failed. Check Build history for local retries.';
  if (reports.length) status = report
    ? labels[report.status] + ' · ' + report.attempts.filter(a => a.passed).length + '/5 retries passed'
    : reports.length + ' failure reports imported';
  return (
    <section className="panel demo-run row wrap" aria-label="Latest test run">
      <div className="inline">
        {passed ? <CheckCircle2 className="success" /> : !done && !offline && runId && !reports.length
          ? <LoaderCircle className="spin" /> : <GitBranch />}
        <div>
          <strong>{tests[fixture][0]} · {project.fullName.split('/')[1]}</strong>
          <div role="status">{status}</div>
        </div>
      </div>
      <div className="inline wrap">
        <a className="link" target="_blank" rel="noreferrer" href={url}>GitHub Actions <ExternalLink size={14} /></a>
        {(failed || reports.length > 0) && (
          <button className="control" onClick={() => go(report ? '/runs/' + report.id : '/runs?repo=' + project.id)}>
            {report ? 'View results' : 'Build history'} <ArrowRight />
          </button>
        )}
        <button className="icon" aria-label="Dismiss test status" onClick={dismiss}><X size={16} /></button>
      </div>
    </section>
  );
}

export function useTestLauncher({ go, project, preferredId, select }) {
  const { projects, sample, user } = useWorkspace();
  const key = 'reprotrace-last-test-' + user?.githubId;
  const [open, setOpen] = useState(false);
  const [job, setJob] = useState(() => {
    try { return JSON.parse(sessionStorage.getItem(key)); } catch { return null; }
  });
  const available = (project ? [project] : projects).filter(p => p.testFixtures?.length);
  if (sample || !available.length) return {};
  const initial = available.find(p => p.id === preferredId) ||
    available.find(p => p.testFixtures.includes('users')) || available[0];
  const last = available.find(p => p.id === job?.projectId && p.testFixtures.includes(job.fixture));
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
    trigger: <button className="control action" onClick={() => setOpen(true)}><Play /> Run test</button>,
    panel: <>
      {open && <Picker projects={available} initial={initial} close={() => setOpen(false)} started={remember} />}
      {last && <RunProgress key={job.requested} job={job} project={last} go={go} dismiss={() => remember(null)} />}
    </>,
  };
}
