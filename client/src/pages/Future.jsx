import { useState } from 'react';
import {
  Users,
  BrainCircuit,
  ScanSearch,
  ArrowRight,
  Check,
  Minus,
  CalendarClock,
  Mail,
  GitPullRequest,
  Coins,
} from 'lucide-react';
import { Select, Avatar } from '../components/ui.jsx';

function Preview({ name, phase, children }) {
  return (
    <div className="stack">
      <div className="page-head">
        <h1>{name}</h1>
        <span className="planned">
          <CalendarClock size={15} />
          Future plan · FYP-2 · Phase {phase}
        </span>
      </div>
      <p>Interactive preview with example data. Changes stay on this page.</p>
      {children}
    </div>
  );
}

const people = [
  ['Muhammad Asim', 'asimsadiq', 'Owner', 'All repositories'],
  ['Sara Iqbal', 'saraiqbal', 'Maintainer', 'orders-service'],
  ['Omar Ahmed', 'omar-dev', 'Reviewer', 'auth-api'],
];
const roles = ['Owner', 'Maintainer', 'Reviewer'];
const permissions = ['Review findings', 'Assign tests', 'Manage repos', 'Manage roles & budgets'];

export function Team() {
  const [members, setMembers] = useState(people);
  const [assignment, setAssignment] = useState('PR author');
  const [digest, setDigest] = useState('Email');
  const [budget, setBudget] = useState('50000');
  return (
    <Preview name="Team management" phase="2B">
      <section className="panel">
        <div className="panel-head">
          <h2>
            <Users />
            Workspace members
          </h2>
          <span>Acme Labs</span>
        </div>
        <div className="scroll">
          <table>
            <thead>
              <tr>
                <th>Developer</th>
                <th>Repository access</th>
                <th>Role</th>
                <th>Permissions</th>
              </tr>
            </thead>
            <tbody>
              {members.map(([name, handle, role, access], i) => (
                <tr key={name}>
                  <td>
                    <div className="inline">
                      <Avatar user={{ name }} />
                      <div>
                        <strong>{name}</strong>
                        <small>@{handle}</small>
                      </div>
                    </div>
                  </td>
                  <td>{access}</td>
                  <td>
                    {i === 0 ? (
                      role
                    ) : (
                      <Select
                        label={'Role for ' + name}
                        options={roles.slice(1).map((r) => [r, r])}
                        value={role}
                        onChange={(next) =>
                          setMembers(
                            members.map((person, j) =>
                              i === j ? [name, handle, next, access] : person,
                            ),
                          )
                        }
                      />
                    )}
                  </td>
                  <td>
                    <div className="permissions">
                      {permissions.map((label, n) => {
                        const allowed = n < [4, 3, 1][roles.indexOf(role)];
                        return (
                          <span key={label} className={allowed ? '' : 'dim'}>
                            {allowed ? <Check size={13} /> : <Minus size={13} />}
                            {label}
                          </span>
                        );
                      })}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <section className="panel pad stack">
        <h2>Repository policy · auth-api</h2>
        {[
          [
            GitPullRequest,
            'Assign flaky tests to',
            assignment,
            setAssignment,
            ['PR author', 'Code owner'],
          ],
          [Mail, 'Weekly digest', digest, setDigest, ['Email', 'Slack', 'Slack and email', 'Off']],
          [Coins, 'Monthly AI token budget', budget, setBudget, ['25000', '50000', '100000']],
        ].map(([Icon, label, value, set, options]) => (
          <div className="row rule" key={label}>
            <h3 className="inline">
              <Icon size={17} />
              {label}
            </h3>
            <Select label={label} options={options.map((v) => [v, v])} value={value} onChange={set} />
          </div>
        ))}
      </section>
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
            'Team management',
            'Assign ownership, review access and route notifications.',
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
