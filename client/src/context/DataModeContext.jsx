import { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { loadWorkspace, api, registry } from '../services/reprotraceApi.js';

const Workspace = createContext(null);
export const useWorkspace = () => useContext(Workspace);
const modeKey = 'reprotrace-data-mode';

// Only an explicit demo choice should open sample data. OAuth always restores live builds.
export function selectWorkspace(search, storage = sessionStorage) {
  const params = new URLSearchParams(search);
  if (params.get('signin') === 'github') storage.removeItem(modeKey);
  else if (params.get('demo') === '1') storage.setItem(modeKey, 'sample');
  return storage.getItem(modeKey) === 'sample' ? 'sample' : 'live';
}

export function DataModeProvider({ children }) {
  const [mode, setMode] = useState(() => selectWorkspace(location.search));
  const [connected, setConnected] = useState(['auth-api', 'orders-service', 'search-indexer']);
  const [version, setVersion] = useState(0);
  const [notice, notify] = useState('');
  const [feedback, setFeedback] = useState({});
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const sample = mode === 'sample';

  const authChannel = useRef(null);
  const [activity, setActivity] = useState(null);
  const [simulation, setSimulation] = useState({});
  const account = data?.user?.username;
  const running = data?.runs.some(r => r.status === 'running' || r.status === 'received');
  const runRevision = useRef(0);
  useEffect(() => {
    if (sample || !account || !window.EventSource) return;
    const events = new EventSource('/api/run-events');
    const pending = new Map();
    let closed = false;
    events.onmessage = ({ data: id }) => {
      // Coalesce bursts of steps such as image checks. Never let an earlier
      // response overwrite a newer attempt or a final verdict.
      ++runRevision.current;
      clearTimeout(pending.get(id));
      const timer = setTimeout(async () => {
        try {
          const changed = await api.runs(id);
          if (closed || pending.get(id) !== timer) return;
          ++runRevision.current;
          setData(prev => {
            if (!prev?.projects.some(p => p.id === id)) return prev;
            const runs = [...changed, ...prev.runs.filter(r => r.projectId !== id)]
              .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
            return { ...prev, runs, registry: registry(runs, false) };
          });
        } catch { /* The periodic workspace refresh retries missed updates. */ }
        finally { if (pending.get(id) === timer) pending.delete(id); }
      }, 70);
      pending.set(id, timer);
    };
    return () => {
      closed = true;
      events.close();
      pending.forEach(clearTimeout);
    };
  }, [sample, account]);

  useEffect(() => {
    if (sample || !account) return;
    let timer;
    const controller = new AbortController();
    async function poll() {
      let delay = 8500;
      try {
        const snapshot = await api.activity(AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]));
        if (controller.signal.aborted) return;
        setActivity(snapshot);
        if (snapshot.local?.length || running) delay = 1200;
      } catch {
        if (!controller.signal.aborted) setActivity({ local: null, hosted: null });
      }
      if (!controller.signal.aborted) timer = setTimeout(poll, delay);
    }
    poll();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [sample, account, version, running]);

  useEffect(() => {
    if (sample) return;
    const channel = new BroadcastChannel('reprotrace-auth');
    authChannel.current = channel;
    if (new URLSearchParams(location.search).get('signin') === 'github') channel.postMessage('signed-in');
    channel.onmessage = () => location.reload();
    const restore = event => { if (event.persisted) location.reload(); };
    window.addEventListener('pageshow', restore);
    return () => {
      authChannel.current = null;
      channel.close();
      window.removeEventListener('pageshow', restore);
    };
  }, [sample]);

  const simulating = Object.keys(simulation).length > 0;
  useEffect(() => {
    if (!simulating) return;
    const timer = setInterval(() => {
      setSimulation(prev => Object.fromEntries(Object.entries(prev).map(([id, job]) =>
        [id, { ...job, total: Math.min(30, job.total + 5) }])));
    }, 1000);
    return () => clearInterval(timer);
  }, [simulating]);
  useEffect(() => {
    for (const [id, job] of Object.entries(simulation)) {
      if (job.total < 30) continue;
      setFeedback(prev => ({ ...prev, [id]: { ...prev[id], review: { passed: 30, total: 30 } } }));
      setSimulation(prev => { const next = { ...prev }; delete next[id]; return next; });
    }
  }, [simulation]);

  const simulatedJobs = Object.values(simulation);
  const monitor = sample ? {
    hosted: [],
    local: simulatedJobs.map(job => ({ ...job, kind: 'validation', count: 5 })),
  } : activity;
  const changeMode = useCallback((next) => {
    setActivity(null);
    setSimulation({});
    setData(null);
    setMode(next);
    sessionStorage.setItem(modeKey, next);
  }, []);
  useEffect(() => {
    localStorage.removeItem(modeKey);
    const params = new URLSearchParams(location.search);
    if (params.has('signin') || params.has('demo')) {
      params.delete('signin');
      params.delete('demo');
      history.replaceState({}, '', location.pathname + (params.size ? '?' + params : ''));
    }
  }, []);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => notify(''), 5000);
    return () => clearTimeout(timer);
  }, [notice]);
  useEffect(() => {
    let expired = false;
    async function refresh(background) {
      const revision = runRevision.current;
      if (!background) setLoading(true);
      let timer;
      try {
        const timeout = new Promise((_, reject) => {
          timer = setTimeout(() => reject(new Error('The API timed out.')), 12000);
        });
        const result = await Promise.race([loadWorkspace(mode, connected), timeout]);
        if (!expired && (!background || revision === runRevision.current)) {
          setData({ ...result, registry: registry(result.runs, sample) });
        }
      } catch (error) {
        if (expired) return;
        if (error.status === 'reauth_required') {
          setData({ user: null, projects: [], runs: [], reports: [], registry: [] });
          notify(error.message);
        } else {
          if (!background) setData({ unavailable: true, projects: [], runs: [], reports: [], registry: [] });
          notify('Live API unavailable. Retrying automatically.');
        }
      } finally {
        clearTimeout(timer);
        if (!expired) setLoading(false);
      }
    }
    refresh(false);
    const timer = !sample && setInterval(() => refresh(true), 15000);
    return () => {
      expired = true;
      clearInterval(timer);
    };
  }, [mode, connected, version, sample]);

  async function connect(repo) {
    if (sample) setConnected((ids) => [...ids, repo.id]);
    const project = sample ? repo : await api.connect(repo);
    if (!sample) setVersion((v) => v + 1);
    return project.id;
  }
  async function disconnect(repo) {
    if (sample) setConnected((ids) => ids.filter((id) => id !== repo.id));
    else {
      await api.disconnect(repo.id);
      setVersion((v) => v + 1);
    }
  }
  const value = {
    ...data,
    loading,
    ready: !!data,
    mode,
    sample,
    changeMode,
    notice,
    notify,
    connect,
    disconnect,
    async signOut() {
      await api.logout();
      sessionStorage.removeItem(modeKey);
      // Broadcast on the listening channel so only other tabs reload.
      authChannel.current?.postMessage('signed-out');
      location.replace('/');
    },
    activity: monitor,
    simulate: (run) => setSimulation(prev => ({
      ...prev, [run.id]: { runId: run.id, sha: run.sha, projectId: run.projectId, total: 0 },
    })),
    feedback,
    setFeedback,
    refresh: () => setVersion((v) => v + 1),
  };
  return <Workspace.Provider value={value}>{children}</Workspace.Provider>;
}
