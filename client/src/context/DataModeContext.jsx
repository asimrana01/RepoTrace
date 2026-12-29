import { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { loadWorkspace, api, registry } from '../services/reprotraceApi.js';

const Workspace = createContext(null);
export const useWorkspace = () => useContext(Workspace);
const modeKey = 'reprotrace-data-mode';
const oauthError = new URLSearchParams(location.search).get('error');

export function DataModeProvider({ children }) {
  const [mode, setMode] = useState(
    localStorage.getItem(modeKey) === 'live' || oauthError ? 'live' : 'sample',
  );
  const [connected, setConnected] = useState(['auth-api', 'orders-service', 'search-indexer']);
  const [version, setVersion] = useState(0);
  const [notice, notify] = useState(
    oauthError ? 'GitHub sign-in did not finish. Please try again.' : '',
  );
  const [feedback, setFeedback] = useState({});
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const sample = mode === 'sample';

  const changeMode = useCallback((next) => {
    setData(null);
    setMode(next);
    localStorage.setItem(modeKey, next);
  }, []);
  useEffect(() => {
    if (oauthError) history.replaceState({}, '', location.pathname);
  }, []);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => notify(''), 5000);
    return () => clearTimeout(timer);
  }, [notice]);
  useEffect(() => {
    let expired = false;
    async function refresh(background) {
      if (!background) setLoading(true);
      let timer;
      try {
        const timeout = new Promise((_, reject) => {
          timer = setTimeout(() => reject(new Error('The API timed out.')), 12000);
        });
        const result = await Promise.race([loadWorkspace(mode, connected), timeout]);
        if (!expired) setData({ ...result, registry: registry(result.runs, sample) });
      } catch (error) {
        if (expired) return;
        if (error.status === 'reauth_required') {
          setData({ user: null, projects: [], runs: [], reports: [], registry: [] });
          notify(error.message);
        } else {
          changeMode('sample');
          notify('Live API unavailable. Showing sample data.');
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
  }, [mode, connected, version, changeMode, sample]);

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
    feedback,
    setFeedback,
    refresh: () => setVersion((v) => v + 1),
  };
  return <Workspace.Provider value={value}>{children}</Workspace.Provider>;
}
