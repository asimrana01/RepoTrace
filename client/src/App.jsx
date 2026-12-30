import { useState, useEffect } from 'react';
import {
  Activity,
  LayoutDashboard,
  BookMarked,
  History,
  FlaskConical,
  ScanSearch,
  Users,
  BrainCircuit,
  Settings2,
  PanelLeft,
  ChevronRight,
  Sun,
  Moon,
  Bell,
  Search,
  ChevronsUpDown,
  Clock3,
  CircleHelp,
  ArrowUpRight,
  Radio,
  Database,
  Layers3,
  LogOut,
  Menu,
} from 'lucide-react';
import { useWorkspace } from './context/DataModeContext.jsx';
import { api } from './services/reprotraceApi.js';
import { Dialog, Avatar, Empty, ago } from './components/ui.jsx';
import Overview from './pages/Overview.jsx';
import { Repositories, Project } from './pages/Repositories.jsx';
import { HistoryPage, Registry, Investigations } from './pages/Quality.jsx';
import { Team, Model, Roadmap } from './pages/Future.jsx';

const monitor = [
  ['/', 'Overview', LayoutDashboard],
  ['/runs', 'Build history', History],
  ['/registry', 'Flaky tests', FlaskConical],
];
const manage = [
  ['/repositories', 'Repositories', BookMarked],
  ['/account', 'Settings', Settings2],
];
const plans = [
  ['/investigations', 'Investigations', ScanSearch],
  ['/team', 'Team management', Users],
  ['/ml-model', 'ML model', BrainCircuit],
];
const pages = {
  '/': Overview,
  '/runs': HistoryPage,
  '/registry': Registry,
  '/investigations': Investigations,
  '/repositories': Repositories,
  '/projects': Project,
  '/account': Account,
  '/team': Team,
  '/ml-model': Model,
  '/roadmap': Roadmap,
};
function Account() {
  const { user, sample, notify, refresh } = useWorkspace();
  const [email, toggle] = useState(localStorage.getItem('rt-email') === 'true');
  async function logout() {
    try {
      await api.logout();
      refresh();
    } catch (error) {
      notify(error.message);
    }
  }
  return (
    <div className="stack">
      <h1>Account settings</h1>
      <section className="panel pad stack">
        <div className="inline">
          <Avatar user={user} />
          <div>
            <h2>{user.name || user.username}</h2>@{user.username}
          </div>
        </div>
        <div className="row rule">
          <div>
            <h3>GitHub account</h3>
            <p>{sample ? 'Sample account for this workspace' : 'Signed in with GitHub'}</p>
          </div>
          {!sample && (
            <button className="control" onClick={logout}>
              <LogOut />
              Sign out
            </button>
          )}
        </div>
        <div className="row rule">
          <div>
            <h3>Email notifications</h3>
            <p>
              {sample
                ? 'Sample preference saved in this browser. No email is sent.'
                : 'Email delivery is planned for a future release.'}
            </p>
          </div>
          {sample && (
            <input
              aria-label="Email notifications"
              role="switch"
              type="checkbox"
              checked={email}
              onChange={() => {
                localStorage.setItem('rt-email', String(!email));
                toggle(!email);
              }}
            />
          )}
        </div>
      </section>
    </div>
  );
}

function Finder({ type, go, close }) {
  const { projects = [], runs = [], reports = [], registry = [] } = useWorkspace();
  const [query, setQuery] = useState('');
  const search = type === 'Search workspace';
  const items = search
    ? [
        ...[...monitor, ...manage, ...plans].map(([url, label]) => [label, 'Page', url]),
        ...projects.map((p) => [p.fullName, 'Repository', '/projects/' + p.id]),
        ...runs.map((r) => [r.testFile, r.sha.slice(0, 7), '/runs/' + r.id]),
      ]
    : [
        ...reports.map((r) => ['Investigate flaky test', r.file, '/investigations/' + r.id]),
        ...registry
          .slice(0, 3)
          .map(({ run, last }) => [run.testFile, 'Flaky · ' + ago(last), '/runs/' + run.id]),
      ];
  const matches = items.filter(([label, detail]) =>
    (label + ' ' + detail).toLowerCase().includes(query.toLowerCase()),
  );
  return (
    <Dialog title={type} close={close}>
      {search && (
        <input
          autoFocus
          type="search"
          placeholder="Search pages, repositories, files or commits"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && matches.length) go(matches[0][2]);
          }}
        />
      )}
      <div className="results">
        {matches.map(([name, sub, url]) => (
          <button key={url} onClick={() => go(url)}>
            <span>
              {name}
              <small>{sub}</small>
            </span>
            <ChevronRight size={16} />
          </button>
        ))}
        {!matches.length && (
          <Empty>{search ? 'No matching results' : 'No alerts in this workspace.'}</Empty>
        )}
      </div>
    </Dialog>
  );
}

function Sidebar({ current, go }) {
  const { user, registry = [] } = useWorkspace();
  const open = registry.filter((t) => t.status !== 'Fixed').length;
  return (
    <aside>
      <button className="brand" onClick={() => go('/')}>
        <span>
          <Activity size={23} strokeWidth={2.6} />
        </span>
        ReproTrace
      </button>
      <nav>
        {[
          ['Monitor', monitor],
          ['Workspace', manage],
          ['Future plans', plans],
        ].map(([title, links]) => (
          <section key={title}>
            <h4>{title}</h4>
            {links.map(([url, name, Icon]) => (
              <a
                href={url}
                key={url}
                onClick={(e) => {
                  if (!e.ctrlKey && !e.metaKey && !e.shiftKey) {
                    e.preventDefault();
                    go(url);
                  }
                }}
                aria-current={url === current ? 'page' : undefined}
                title={name}
              >
                <Icon />
                <span>{name}</span>
                {url === '/registry' && open > 0 && <b>{open}</b>}
                {links === plans && <Clock3 className="later" aria-label="Planned" />}
              </a>
            ))}
          </section>
        ))}
      </nav>
      <button className="help" title="Workspace guide" onClick={() => go('guide')}>
        <CircleHelp />
        <span>Help & resources</span>
        <ArrowUpRight />
      </button>
      <button className="profile" onClick={() => go('/account')} title="Account settings">
        <Avatar user={user} />
        <span>
          {user?.name || user?.username || 'Guest'}
          <small>{user ? '@' + user.username : 'Signed out'}</small>
        </span>
        <ChevronsUpDown />
      </button>
    </aside>
  );
}

function Header({ title, toggle, theme, setTheme, show, go }) {
  const { sample, changeMode, registry } = useWorkspace();
  const [read, setRead] = useState(false);
  function switchSource(next) {
    changeMode(next);
    if (location.pathname.startsWith('/investigations')) go('/investigations');
    else if (location.pathname.startsWith('/runs')) go('/runs');
    else if (location.pathname.startsWith('/projects/')) go('/repositories');
  }
  return (
    <header>
      <button className="icon desktop" aria-label="Toggle sidebar" onClick={toggle}>
        <PanelLeft />
      </button>
      <button className="icon mobile" aria-label="Navigation menu" onClick={toggle}>
        <Menu />
      </button>
      <span className="mobile-brand">
        <Activity size={19} />
        ReproTrace
      </span>
      <div className="crumb">
        <span /> Workspace <ChevronRight size={14} />
        <strong>{title}</strong>
      </div>
      <div className="tools">
        <button
          className="icon"
          title="Search workspace (/)"
          aria-label="Search workspace"
          onClick={() => show('Search workspace')}
        >
          <Search />
        </button>
        <div className={'source ' + (sample ? 'demo' : '')} role="group" aria-label="Data source">
          <button
            aria-pressed={!sample}
            onClick={() => {
              if (sample) switchSource('live');
            }}
          >
            <Radio />
            Live API{!sample && <i />}
          </button>
          <button
            aria-pressed={sample}
            onClick={() => {
              if (!sample) switchSource('sample');
            }}
          >
            <Database />
            Sample Data
          </button>
        </div>
        <button
          className="icon"
          aria-label="Toggle color theme"
          title="Toggle color theme"
          onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
        >
          {theme === 'dark' ? <Sun /> : <Moon />}
        </button>
        <button
          className="icon bell"
          aria-label="Notifications"
          title="Notifications"
          onClick={() => {
            show('Notifications');
            setRead(true);
          }}
        >
          <Bell />
          {!read && !!registry?.length && <i />}
        </button>
      </div>
    </header>
  );
}

export default function App() {
  const { ready, user, mode, notice, notify, unavailable } = useWorkspace();
  const [url, setUrl] = useState(location.pathname + location.search);
  const [collapsed, setCollapsed] = useState(false);
  const [mobile, setMobile] = useState(false);
  const [dialog, show] = useState('');
  const [theme, setTheme] = useState(localStorage.getItem('rt-theme') === 'light' ? 'light' : 'dark');
  const [pathname, query] = url.split('?');
  const [, base, id] = pathname.split('/');
  const path = '/' + base;
  const current = path === '/projects' ? '/repositories' : path;
  const title =
    [...monitor, ...manage, ...plans].find(([key]) => key === current)?.[1] || 'Future plans';
  const Page = pages[path];
  function go(next) {
    setMobile(false);
    if (next === 'guide') return show('Workspace guide');
    show('');
    if (next !== url) history.pushState({}, '', next);
    setUrl(next);
    window.scrollTo(0, 0);
  }
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem('rt-theme', theme);
  }, [theme]);
  useEffect(() => {
    function key(e) {
      if (e.key === 'Escape') setMobile(false);
      if (
        e.key === '/' &&
        !['SELECT', 'INPUT', 'TEXTAREA'].includes(e.target.tagName) &&
        !document.querySelector('dialog[open]')
      ) {
        e.preventDefault();
        show('Search workspace');
      }
    }
    function back() {
      setUrl(location.pathname + location.search);
      show('');
      setMobile(false);
    }
    addEventListener('keydown', key);
    addEventListener('popstate', back);
    return () => {
      removeEventListener('keydown', key);
      removeEventListener('popstate', back);
    };
  }, []);
  const toggle = () =>
    matchMedia('(max-width: 840px)').matches ? setMobile(!mobile) : setCollapsed(!collapsed);
  return (
    <div className={`shell ${collapsed ? 'compact' : ''} ${mobile ? 'drawer' : ''}`}>
      {mobile && (
        <button className="veil" onClick={() => setMobile(false)} aria-label="Close navigation" />
      )}
      <Sidebar current={current} go={go} />
      <div className="workspace">
        <Header {...{ title, toggle, theme, setTheme, show, go }} />
        <main key={mode + url}>
          {!ready ? (
            <Empty>Loading workspace…</Empty>
          ) : unavailable && Page !== Investigations ? (
            <Empty>Live API unavailable. Retrying automatically.</Empty>
          ) : !Page ? (
            <Empty>
              Page unavailable. <button onClick={() => go('/')}>Open overview</button>
            </Empty>
          ) : user || [Investigations, Team, Model, Roadmap].includes(Page) ? (
            <Page go={go} id={id} params={new URLSearchParams(query)} />
          ) : (
            <section className="panel pad login stack">
              <Activity size={36} />
              <h1>Connect to GitHub</h1>
              <p>Sign in to manage repositories and view your CI runs.</p>
              <a className="control primary" href="/auth/github">
                Sign in with GitHub <ArrowUpRight />
              </a>
            </section>
          )}
        </main>
      </div>
      {notice && (
        <button className="toast" role="status" onClick={() => notify('')}>
          {notice}
        </button>
      )}
      {dialog === 'Workspace guide' ? (
        <Dialog title={dialog} close={() => show('')}>
          <div className="stack">
            <p>
              Use Sample Data to explore the demo. Choose Live API to sign in with GitHub and connect a
              public repository you own.
            </p>
            <p>
              Open a repository for GitHub Actions setup. In Build history, select a run to inspect all
              five attempts. A mixture of passes and failures marks a flaky test.
            </p>
            <p>Live API stops at classification. Switch to Sample Data to preview Phase 2 investigations,
              root cause analysis and patch validation.</p>
            <button className="control" onClick={() => go('/roadmap')}>
              Explore future plans <Layers3 />
            </button>
          </div>
        </Dialog>
      ) : (
        dialog && <Finder type={dialog} go={go} close={() => show('')} />
      )}
    </div>
  );
}
