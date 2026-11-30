import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api } from '../api';

const Ctx = createContext(null);
export const useAuth = () => useContext(Ctx);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [workspaces, setWorkspaces] = useState([]);
  const [wid, setWid] = useState(null);
  const [booting, setBooting] = useState(true);

  const loadWorkspaces = useCallback(async (preferred) => {
    const { workspaces: list } = await api.workspaces();
    setWorkspaces(list);
    const saved = Number(localStorage.getItem('pf_workspace'));
    const pick = [preferred, saved].find((id) => id && list.some((w) => w.id === id)) ?? list[0]?.id ?? null;
    setWid(pick);
    if (pick) localStorage.setItem('pf_workspace', String(pick));
    return list;
  }, []);

  // Restore session on first load.
  useEffect(() => {
    (async () => {
      try {
        const { user } = await api.me();
        setUser(user);
        await loadWorkspaces();
      } catch {
        setUser(null);
      } finally {
        setBooting(false);
      }
    })();
  }, [loadWorkspaces]);

  // Any API call that comes back 401 sends the user to the login screen.
  useEffect(() => {
    const onUnauthorized = () => {
      setUser(null);
      setWorkspaces([]);
      setWid(null);
    };
    window.addEventListener('pf:unauthorized', onUnauthorized);
    return () => window.removeEventListener('pf:unauthorized', onUnauthorized);
  }, []);

  const signIn = async (fn, body) => {
    const { user } = await fn(body);
    setUser(user);
    await loadWorkspaces();
  };

  const value = useMemo(() => {
    const workspace = workspaces.find((w) => w.id === wid) || null;
    return {
      user,
      booting,
      workspaces,
      workspace,
      wid,
      role: workspace?.role || 'member',
      login: (b) => signIn(api.login, b),
      register: (b) => signIn(api.register, b),
      logout: async () => {
        try { await api.logout(); } catch { /* ignore */ }
        setUser(null);
        setWorkspaces([]);
        setWid(null);
      },
      switchWorkspace: (id) => {
        setWid(id);
        localStorage.setItem('pf_workspace', String(id));
      },
      reloadWorkspaces: loadWorkspaces,
      refreshUser: async () => {
        try { setUser((await api.me()).user); } catch { /* not signed in */ }
      },
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, booting, workspaces, wid, loadWorkspaces]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
