import { useState } from 'react';
import {
  Users,
  BrainCircuit,
  ScanSearch,
  ArrowRight,
  Check,
  BookMarked,
  History,
  GitMerge,
  CalendarClock,
  RotateCcw,
  GitPullRequest,
} from 'lucide-react';
import { Select, Avatar } from '../components/ui.jsx';
import { catalog, reports, sampleUser } from '../data/mockReproTraceData.js';

function Preview({ name, phase, description, children }) {
  return (
    <div className="stack">
      <div className="page-head">
        <h1>{name}</h1>
        <span className="planned">
          <CalendarClock size={15} />
          Future plan · FYP-2 · Phase {phase}
        </span>
      </div>
      <p>{description || 'Interactive preview with example data. Changes stay on this page.'}</p>
      {children}
    </div>
  );
}

const developers = ['Sara Iqbal', 'Omar Ahmed', 'Ayesha Khan'];
const stages = ['Assign', 'Fix', 'Review', 'Merged'];
const scenarios = [
  { title: 'Duplicate session after token refresh', fix: 'Give each test its own user and remove it after each run.' },
  { title: 'Checkout rejects a payment callback', fix: 'Wait for the order transaction to commit before handling the payment callback.' },
].map((scenario, i) => ({
  ...scenario, project: catalog[i], report: reports[i], pr: 84 + i,
}));

function newCase(index) {
  return {
    members: [developers[index]], owner: developers[index], stage: 0,
    summary: scenarios[index].fix, checked: false, note: '', feedback: '', previousFix: '', history: [],
  };
}

function Person({ name, role }) {
  return (
    <span className="inline">
      <Avatar user={{ name }} />
      <span><strong>{name}</strong><small>{role}</small></span>
    </span>
  );
}

export function Team() {
  const [projectId, setProjectId] = useState(scenarios[0].project.id);
  const [cases, setCases] = useState(() => scenarios.map((_, i) => newCase(i)));
  const index = scenarios.findIndex(s => s.project.id === projectId);
  const { project, title, report, pr } = scenarios[index];
  const { members, owner, stage, summary, checked, note, feedback, history } = cases[index];
  const manager = sampleUser.name;
  const needsRevision = feedback && cases[index].previousFix === summary.trim();
  const status = ['Open', feedback ? 'Changes requested' : 'In progress', 'Awaiting review', 'Merged'][stage];
  function update(fields, event) {
    setCases(prev => prev.map((item, i) => i !== index ? item : {
      ...item, ...fields, ...(event && { history: [...item.history, event] }),
    }));
  }
  function toggleMember(name) {
    const added = !members.includes(name);
    const next = added ? [...members, name] : members.filter(member => member !== name);
    update({ members: next, owner: next.includes(owner) ? owner : next[0] || '' },
      manager + (added ? ' added ' : ' removed ') + name + (added ? ' to the project.' : ' from the project.'));
  }
  return (
    <Preview name="Team collaboration" phase="2B"
      description="Try both roles with sample data. Assignments, CI checks and merges are simulated and reset when you leave this page.">
      <div className="collab stack">
        <div className="row wrap">
          <div className="inline wrap">
            <strong>Project</strong>
            <Select icon={BookMarked} label="Project" value={projectId} onChange={setProjectId}
              options={scenarios.map(({ project: p }) => [p.id, p.fullName])} />
          </div>
          <button className="link" onClick={() => update(newCase(index))}>
            <RotateCcw size={14} /> Reset preview
          </button>
        </div>
        <div className="collab-grid">
          <section className="panel">
            <div className="panel-head"><h2><Users /> Project team</h2><small>{members.length + 1} members</small></div>
            <div className="team-roster">
              <Person name={manager} role="Project manager" />
              <div className="rule">
                <h3>Assign developers</h3>
                <small>Choose who can work on {project.id}.</small>
              </div>
              {developers.map(name => {
                const assigned = stage > 0 && owner === name;
                return (
                  <label key={name} className="row" data-member={members.includes(name)}>
                    <Person name={name} role={assigned ? (stage === 3 ? 'Fix author' : 'Failure owner') : 'Developer'} />
                    <input type="checkbox" checked={members.includes(name)} disabled={assigned}
                      aria-label={'Assign ' + name + ' to ' + project.id} onChange={() => toggleMember(name)} />
                  </label>
                );
              })}
            </div>
          </section>
          <section className="panel pad stack failure-flow">
            <div className="row wrap">
              <h2><GitPullRequest />{stage < 2 ? 'CI failure' : 'Pull request #' + pr}</h2>
              <span role="status" className={'badge ' + (stage === 3 ? 'green' : stage === 0 ? 'red' : 'blue')}>
                <i />{status}
              </span>
            </div>
            <div>
              <h3>{title}</h3>
              <code>{report.file}</code>
              <p>{report.cause}</p>
            </div>
            <ol className="review-steps">
              {stages.map((label, i) => (
                <li key={label} aria-current={i === stage ? 'step' : undefined} data-done={stage > i || stage === 3}>
                  <span>{stage > i || stage === 3 ? <Check size={13} /> : i + 1}</span>
                  {label}
                </li>
              ))}
            </ol>
            {stage < 3 && <Person name={stage === 1 ? owner : manager}
              role={['Project manager · Assign this failure', 'Developer · Prepare the fix', 'Project manager · Review the fix'][stage]} />}
            {stage === 0 && (members.length ? (
              <div className="row wrap">
                <Select label="Failure owner" options={members.map(name => [name, name])}
                  value={owner} onChange={name => update({ owner: name })} />
                <button className="control action" onClick={() => update({ stage: 1 }, manager + ' assigned the failure to ' + owner + '.')}>
                  Assign failure <ArrowRight />
                </button>
              </div>
            ) : <p>Select at least one developer in Project team to assign this failure.</p>)}
            {stage === 1 && <>
              {feedback && <div className="review-message"><strong>Changes requested by {manager}</strong>
                <p>{feedback}</p><small>Update the fix summary and rerun the checks before resubmitting.</small></div>}
              <label>Fix summary
                <textarea value={summary} rows={2} maxLength={600}
                  onChange={e => update({ summary: e.target.value, checked: false })} />
              </label>
              <div className="row wrap">
                {checked ? <strong className="success"><Check size={16} /> 5/5 checks passed · Simulated</strong>
                  : <button className="control" disabled={!summary.trim() || !!needsRevision}
                      onClick={() => update({ checked: true })}>Simulate CI checks</button>}
                <button className="control action" disabled={!checked}
                  onClick={() => update({ stage: 2, feedback: '' }, owner + ' requested review from ' + manager + ' on #' + pr + '.')}>
                  <GitPullRequest /> Request review
                </button>
              </div>
            </>}
            {stage >= 2 && <>
              <div className="review-message">
                <strong>{owner} · Pull request #{pr} → {project.defaultBranch}</strong>
                <p>{summary}</p>
                <small className="success">5/5 checks passed · Simulated</small>
              </div>
              {stage === 2 ? <>
                <label>Review comment
                  <textarea rows={2} value={note} maxLength={500} placeholder="Describe what needs to change before merging."
                    onChange={e => update({ note: e.target.value })} />
                </label>
                <div className="row wrap">
                  <button className="control" disabled={!note.trim()}
                    onClick={() => update({ stage: 1, feedback: note.trim(), previousFix: summary.trim(), note: '', checked: false },
                      manager + ' requested changes. ' + note.trim())}>Request changes</button>
                  <button className="control action" onClick={() => update({ stage: 3 },
                    manager + ' approved and merged #' + pr + ' into ' + project.defaultBranch + '. ' + note.trim())}>
                    <GitMerge /> Approve and merge
                  </button>
                </div>
              </> : <p className="success"><Check size={16} /> {manager} merged the sample fix. This CI failure is resolved.</p>}
            </>}
          </section>
        </div>
        <section className="panel pad stack team-activity">
          <h2><History /> Project activity</h2>
          <ol>
            {[...history].reverse().map((entry, i) => <li key={history.length - i}>{entry}</li>)}
            <li>ReproTrace flagged a flaky test in <code>{project.fullName}</code>.</li>
          </ol>
        </section>
      </div>
    </Preview>
  );
}

const predictions = [
  ['auth-session.test.js', 92, [82, 74, 35, 88]],
  ['order-checkout.test.js', 76, [64, 38, 95, 70]],
  ['index-refresh.test.js', 53, [53, 40, 58, 30]],
  ['user-profile.test.js', 18, [14, 25, 8, 16]],
];
export function Model() {
  const [threshold, setThreshold] = useState(70);
  const [selected, setSelected] = useState(0);
  const high = predictions.filter(([, score]) => score >= threshold).length;
  const [file, score, features] = predictions[selected];
  return (
    <Preview name="ML model" phase="2A">
      <section className="panel pad stack">
        <h2>
          <BrainCircuit />
          Predictive flakiness classifier
        </h2>
        <p>
          A proposed gradient-boosted tree model would use historical CI telemetry to rank tests before
          running five Docker attempts. Scores below are illustrative. No model has been trained.
        </p>
        <div className="row wrap rule">
          <label htmlFor="risk">
            High-risk threshold · <strong>{threshold}%</strong>
          </label>
          <input
            id="risk"
            type="range"
            min="10"
            max="95"
            step="5"
            value={threshold}
            onChange={(e) => setThreshold(+e.target.value)}
          />
          <strong>
            {high} tests prioritized · {high * 5} container runs first
          </strong>
        </div>
      </section>
      <div className="future-grid">
        <section className="panel pad stack">
          <h2>Rerun queue</h2>
          {predictions.map(([name, risk], i) => (
            <button
              className="prediction"
              aria-pressed={i === selected}
              key={name}
              onClick={() => setSelected(i)}
            >
              <span className="mono">{name}</span>
              <strong>{risk}%</strong>
              <span className={risk >= threshold ? 'warning' : ''}>
                {risk >= threshold ? 'Priority' : 'Standard'}
              </span>
            </button>
          ))}
        </section>
        <section className="panel pad stack">
          <h2>{file}</h2>
          <p>{score}% predicted risk · Input features relative to previous runs</p>
          {['Duration variance', 'Database query count', 'Async timer usage', 'File churn'].map(
            (label, i) => (
              <div key={label} className="feature">
                <div className="row">
                  {label}
                  <strong>{features[i]}%</strong>
                </div>
                <div>
                  <span style={{ width: features[i] + '%' }} />
                </div>
              </div>
            ),
          )}
        </section>
      </div>
    </Preview>
  );
}

export function Roadmap({ go }) {
  return (
    <div className="stack">
      <h1>Future plans</h1>
      <div className="future-grid">
        {[
          [
            'investigations',
            ScanSearch,
            '2',
            'Investigations',
            'Explore root causes, proposed patches and simulated validation using sample data.',
          ],
          [
            'ml-model',
            BrainCircuit,
            '2A',
            'ML model',
            'Prioritize isolated test reruns using historical failure patterns.',
          ],
          [
            'team',
            Users,
            '2B',
            'Team collaboration',
            'Assign developers to a project, resolve CI failures and review pull requests before merging.',
          ],
        ].map(([path, Icon, phase, title, detail]) => (
          <button key={path} className="panel pad stack" onClick={() => go('/' + path)}>
            <small>FYP-2 · Phase {phase}</small>
            <h2>
              <Icon />
              {title}
            </h2>
            <p>{detail}</p>
            <span className="link">
              Explore preview <ArrowRight size={16} />
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}
