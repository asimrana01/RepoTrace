import { useState } from 'react';
import {
  BookMarked,
  CalendarDays,
  GitBranch,
  Layers3,
  FlaskConical,
  ShieldCheck,
  ArrowRight,
  ArrowUpRight,
  ArrowDownRight,
  ChartNoAxesCombined,
  ChartPie,
  Boxes,
  GitCommitHorizontal,
  ExternalLink,
} from 'lucide-react';
import { useWorkspace } from '../context/DataModeContext.jsx';
import { registry } from '../services/reprotraceApi.js';
import { Select, Empty, labels, colors } from '../components/ui.jsx';
import { RepoTable } from './Repositories.jsx';
import { useTestLauncher } from '../components/TestLauncher.jsx';

function curve(values, height, max) {
  const step = 600 / Math.max(1, values.length - 1);
  const y = (n) => height - ((height - 3) * n) / max;
  return values.reduce((path, value, i) => {
    if (!i) return 'M0 ' + y(value);
    const x = i * step;
    return (
      path + ` C${x - step * 0.56} ${y(values[i - 1])} ${x - step * 0.44} ${y(value)} ${x} ${y(value)}`
    );
  }, '');
}

function Metric({ icon: Icon, title, value, tone, note, change, line, go }) {
  const Direction = change > 0 ? ArrowUpRight : ArrowDownRight;
  const path = curve(line, 36, Math.max(...line, 1));
  return (
    <button onClick={go} className={`panel metric ${tone}`}>
      <div className="metric-title">
        <span>
          <Icon size={17} />
        </span>
        {title}
      </div>
      <div className="row">
        <strong>{value}</strong>
        {value !== '—' && (
          <svg className="spark" viewBox="0 0 600 40" preserveAspectRatio="none" aria-hidden="true">
            <path
              d={path}
              stroke="currentColor"
              vectorEffect="non-scaling-stroke"
              strokeWidth="1.75"
              fill="none"
            />
          </svg>
        )}
      </div>
      <small>
        {!!change && (
          <b className={change > 0 === (tone === 'amber') ? 'red' : 'green'}>
            <Direction size={14} />
            {Math.abs(change)}
          </b>
        )}
        {change === 0 ? 'Unchanged ' + note : note}
      </small>
    </button>
  );
}

function Trends({ days }) {
  const [hover, setHover] = useState(null);
  const max = Math.max(6, Math.ceil(Math.max(...days.map((d) => d.total)) / 3) * 3);
  const active = days[hover];
  const step = 100 / (days.length - 1);
  const series = [
    ['total', 'Total CI failures', 'blue'],
    ['flaky', 'Confirmed flaky', 'amber'],
  ];
  return (
    <section className="panel trend">
      <div className="panel-head">
        <h2>
          <ChartNoAxesCombined />
          Failure trends
        </h2>
        <div className="legend">
          {series.map(([key, name, tone]) => (
            <span className={tone} key={key}>
              <i />
              {name}
            </span>
          ))}
        </div>
      </div>
      <div
        className="plot"
        tabIndex="0"
        role="group"
        aria-label="Daily CI failures and confirmed flaky tests. Use arrow keys to inspect days."
        onPointerMove={(e) => {
          const box = e.currentTarget.getBoundingClientRect();
          setHover(Math.round(((e.clientX - box.left) / box.width) * (days.length - 1)));
        }}
        onPointerLeave={() => setHover(null)}
        onFocus={() => setHover(days.length - 1)}
        onBlur={() => setHover(null)}
        onKeyDown={(e) => {
          if (['ArrowLeft', 'ArrowRight'].includes(e.key)) {
            e.preventDefault();
            setHover(Math.min(days.length - 1, Math.max(0, hover + (e.key === 'ArrowRight' ? 1 : -1))));
          }
        }}
      >
        {Array.from({ length: max === 6 ? 7 : 4 }, (_, i) => {
          const value = i * (max === 6 ? 1 : max / 3);
          return (
            <div key={value} className="grid-line" style={{ bottom: (100 * value) / max + '%' }}>
              <span>{value}</span>
            </div>
          );
        })}
        <svg viewBox="0 0 600 180" preserveAspectRatio="none" aria-hidden="true">
          <defs>
            <linearGradient id="area" x1="0" y1="0" x2="0" y2="1">
              <stop stopColor="var(--blue)" stopOpacity=".23" />
              <stop offset="1" stopColor="var(--blue)" stopOpacity="0" />
            </linearGradient>
          </defs>
          {series.map(([key, , tone], i) => {
            const line = curve(
              days.map((d) => d[key]),
              180,
              max,
            );
            return (
              <g key={key}>
                {!i && <path d={line + ' L600 180 H0 Z'} fill="url(#area)" />}
                <path
                  d={line}
                  stroke={`var(--${tone})`}
                  strokeWidth="2.1"
                  vectorEffect="non-scaling-stroke"
                  fill="none"
                />
              </g>
            );
          })}
        </svg>
        {days.map((day, i) => (
          <div className="tick" key={i} style={{ left: i * step + '%' }}>
            {series.map(([key, , tone]) => (
              <i key={key} className={tone} style={{ bottom: (day[key] / max) * 98.33 + '%' }} />
            ))}
            {(days.length === 7 || i % Math.ceil(days.length / 7) === 0) && <span>{day.label}</span>}
          </div>
        ))}
        {active && (
          <div className="cursor" style={{ left: hover * step + '%' }}>
            <div role="status" className={hover * step > 55 ? 'tip left' : 'tip'}>
              <strong>{active.label}</strong>
              {series.map(([key, name, tone]) => (
                <div key={key} className={tone}>
                  <i />
                  {name}
                  <b>{active[key]}</b>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

function Verdicts({ runs }) {
  const [focus, setFocus] = useState(null);
  const verdicts = ['not_reproduced', 'flaky', 'consistently_failing'];
  if (runs.some(run => run.status === 'passed')) verdicts.unshift('passed');
  const items = verdicts.map((key) => ({
    name: labels[key],
    color: colors[key],
    count: runs.filter((r) => r.status === key).length,
  }));
  const total = items.reduce((sum, item) => sum + item.count, 0);
  let offset = 0;
  return (
    <section className="panel verdicts">
      <div className="panel-head">
        <h2>
          <ChartPie />
          Verdict distribution
        </h2>
      </div>
      <div className="ring">
        <svg viewBox="0 0 120 120" aria-label={total + ' classified builds'}>
          {!total && <circle cx="60" cy="60" r="50" stroke="var(--border)" />}
          {items.map(({ name, color, count }, i) => {
            const size = total ? (count / total) * 100 : 0;
            const start = offset;
            offset += size;
            const gap = size === 100 ? 0 : Math.min(1, size / 4);
            return (
              count > 0 && (
                <circle
                  key={name}
                  cx="60"
                  cy="60"
                  r="50"
                  pathLength="100"
                  stroke={`var(--${color})`}
                  strokeDasharray={`${size - gap} ${100 - size + gap}`}
                  strokeDashoffset={-start - gap / 2}
                  opacity={focus === null || focus === i ? 1 : 0.35}
                  onPointerEnter={() => setFocus(i)}
                  onPointerLeave={() => setFocus(null)}
                />
              )
            );
          })}
        </svg>
        <div>
          <strong>{items[focus]?.count ?? total}</strong>
          <small>{focus === null ? 'Total builds' : 'of ' + total}</small>
        </div>
      </div>
      <div className="breakdown">
        {items.map(({ name, count, color }, i) => (
          <div
            key={name}
            className={color}
            onPointerEnter={() => setFocus(i)}
            onPointerLeave={() => setFocus(null)}
          >
            <i />
            {name}
            <b>{count}</b>
            <span>{total ? Math.round((count / total) * 100) : 0}%</span>
          </div>
        ))}
      </div>
    </section>
  );
}

function ContainerActivity({ repo, go }) {
  const { projects, activity, sample } = useWorkspace();
  const visible = entry => !repo || entry.projectId === repo;
  const local = (activity?.local || []).filter(visible);
  const hosted = (activity?.hosted || []).filter(visible);
  const total = local.reduce((sum, entry) => sum + entry.count, 0);
  return (
    <section className="panel activity-panel">
      <div className="panel-head wrap">
        <h2><Boxes /> Container activity</h2>
        <div className="inline wrap">
          <small>{sample ? 'Simulation' : !activity ? 'Connecting…' :
            activity.local ? 'Live · Docker Desktop' : 'Docker unavailable'}</small>
          {activity?.local && <strong className="active-count">{total} active</strong>}
        </div>
      </div>
      {activity && !local.length && !hosted.length && activity.local && (
        <p>{sample ? 'Validate a sample patch to track its commit here.' : 'No local containers running.'}</p>
      )}
      {[...local, ...hosted].map(entry => {
        const project = projects.find(p => p.id === entry.projectId);
        if (!project) return null;
        const remote = !!entry.workflowRunId;
        const validating = sample && entry.kind === 'validation';
        const link = <><GitCommitHorizontal size={16} />{entry.sha.slice(0, 7)}</>;
        return (
          <div className="activity-line row wrap" key={entry.workflowRunId || entry.runId + entry.kind}>
            <div className="inline wrap">
              {remote ? <a className="link mono" href={'https://github.com/' + project.fullName + '/actions/runs/' + entry.workflowRunId}
                target="_blank" rel="noreferrer">{link}<ExternalLink size={13} /></a>
                : <button className="link mono" onClick={() => go((validating ? '/investigations/' : '/runs/') + entry.runId)}>{link}</button>}
              <strong>{project.fullName}</strong>
            </div>
            <div className="inline wrap">
              <small>{remote ? 'GitHub Actions · hosted count unavailable' : validating ?
                'Phase 2 preview · ' + entry.total + '/30' : 'Test rerun'}</small>
              <b>{remote ? 'In progress' : entry.count == null ? 'Unavailable' :
                entry.count + (entry.count === 1 ? ' container' : ' containers')}</b>
            </div>
          </div>
        );
      })}
      {activity && !activity.hosted && <p>GitHub activity unavailable. Check your GitHub connection.</p>}
    </section>
  );
}

export default function Overview({ go }) {
  const { projects, runs, sample } = useWorkspace();
  const [repo, choose] = useState('');
  const launcher = useTestLauncher({ go, preferredId: repo, select: choose });
  const [range, setRange] = useState('14');
  const selected = projects.filter((p) => !repo || p.id === repo);
  const now = new Date();
  const days = Array.from({ length: Number(range) }, (_, i) => {
    const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() - range + 1 + i);
    return {
      date,
      label: date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
      total: 0,
      flaky: 0,
      notReproduced: 0,
      active: new Set(),
    };
  });
  const scoped = runs.filter((r) => !repo || r.projectId === repo);
  const recent = scoped.filter((r) => Date.parse(r.createdAt) >= days[0].date);
  const previous = scoped.filter((r) => {
    const start = new Date(days[0].date);
    start.setDate(start.getDate() - Number(range));
    return Date.parse(r.createdAt) >= start && Date.parse(r.createdAt) < days[0].date.getTime();
  });
  for (const run of recent) {
    const day = days.findLast((d) => d.date <= new Date(run.createdAt));
    day.total++;
    day.active.add(run.projectId);
    if (run.status === 'flaky') day.flaky++;
    if (run.status === 'not_reproduced') day.notReproduced++;
  }
  const countOpen = (list) => registry(list, sample).filter((t) => t.status !== 'Fixed').length;
  const countNotReproduced = (list) => list.filter((r) => r.status === 'not_reproduced').length;
  const compare = Number(range) <= 14;
  const note = compare ? 'vs previous ' + range + ' days' : 'in selected period';
  const link = (path) => () => go(path + (repo ? '?repo=' + repo : ''));
  const active = new Set(recent.map((run) => run.projectId)).size;
  const review = registry(recent, sample).filter((t) => t.status === 'Needs Review').length;
  return (
    <div className="overview stack">
      <div className="page-head">
        <h1>Overview</h1>
        <div className="inline wrap">
          <Select
            icon={GitBranch}
            label="Repository"
            value={repo}
            onChange={choose}
            options={[
              ['', 'All repositories'],
              ...projects.map((p) => [p.id, p.fullName.split('/').pop()]),
            ]}
          />
          <Select
            icon={CalendarDays}
            label="Date range"
            value={range}
            onChange={setRange}
            options={['7', '14', '30'].map((n) => [n, 'Last ' + n + ' days'])}
          />
          {launcher.trigger}
        </div>
      </div>
      {launcher.panel}
      <div className="metrics">
        <Metric
          icon={BookMarked}
          title="Connected repos"
          value={selected.length}
          tone="blue"
          note={active + ' active in ' + range + ' days'}
          line={days.map((d) => d.active.size)}
          go={() => go(repo ? '/projects/' + repo : '/repositories')}
        />
        <Metric
          icon={Layers3}
          title="Builds processed"
          value={recent.length}
          tone="purple"
          note={note}
          change={compare ? recent.length - previous.length : undefined}
          line={days.map((d) => d.total)}
          go={link('/runs')}
        />
        <Metric
          icon={FlaskConical}
          title="Open flaky tests"
          value={countOpen(recent)}
          tone="amber"
          note={review ? review + ' awaiting review' : note}
          change={!review && compare ? countOpen(recent) - countOpen(previous) : undefined}
          line={days.map((d) => d.flaky)}
          go={link('/registry')}
        />
        <Metric
          icon={ShieldCheck}
          title="Not reproduced"
          value={countNotReproduced(recent)}
          tone="green"
          note={note}
          change={compare ? countNotReproduced(recent) - countNotReproduced(previous) : undefined}
          line={days.map((d) => d.notReproduced)}
          go={() => go('/runs?status=not_reproduced' + (repo ? '&repo=' + repo : ''))}
        />
      </div>
      <ContainerActivity repo={repo} go={go} />
      <div className="charts">
        <Trends days={days} />
        <Verdicts runs={recent} />
      </div>
      <section className="panel repo-panel">
        <div className="panel-head">
          <h2>
            <BookMarked />
            Connected repositories
          </h2>
          <button className="link" onClick={() => go('/repositories')}>
            Manage repositories <ArrowRight size={15} />
          </button>
        </div>
        {selected.length ? (
          <RepoTable {...{ go, projects: selected, runs: recent }} />
        ) : (
          <Empty>Connect a repository to start collecting CI failures.</Empty>
        )}
      </section>
    </div>
  );
}
