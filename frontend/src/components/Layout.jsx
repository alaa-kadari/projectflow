import { useEffect, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { api } from '../api';
import { Avatar, Spinner, useToast } from './ui';
import { timeAgo } from '../utils';

const NAV = [
  { to: '/', label: 'Overview', icon: '▦', end: true },
  { to: '/projects', label: 'Projects', icon: '❖' },
  { to: '/tasks', label: 'My tasks', icon: '✓' },
  { to: '/team', label: 'Team', icon: '☻' },
  { to: '/analytics', label: 'Analytics', icon: '▥' },
  { to: '/settings', label: 'Settings', icon: '⚙' },
];

function Notifications() {
  const nav = useNavigate();
  const [open, setOpen] = useState(false);
  const [data, setData] = useState({ notifications: [], unread: 0 });
  const ref = useRef(null);

  const load = () => api.notifications().then(setData).catch(() => {});
  useEffect(() => {
    load();
    const t = setInterval(load, 60000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    const close = (e) => ref.current && !ref.current.contains(e.target) && setOpen(false);
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  const toggle = async () => {
    const next = !open;
    setOpen(next);
    if (next) {
      await load();
      if (data.unread) {
        await api.readNotifications().catch(() => {});
        setData((d) => ({ ...d, unread: 0 }));
      }
    }
  };

  return (
    <div className="relative" ref={ref}>
      <button onClick={toggle} aria-label="Notifications" className="relative rounded-lg p-2 text-slate-500 hover:bg-slate-100">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" /><path d="M13.7 21a2 2 0 0 1-3.4 0" /></svg>
        {data.unread > 0 && <span className="absolute right-0.5 top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-bold text-white">{data.unread}</span>}
      </button>
      {open && (
        <div className="absolute right-0 z-40 mt-2 w-80 max-w-[90vw] overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl">
          <div className="border-b border-slate-100 px-4 py-3 text-sm font-semibold">Notifications</div>
          <div className="max-h-80 overflow-y-auto">
            {data.notifications.length === 0 && <p className="px-4 py-8 text-center text-sm text-slate-400">You are all caught up.</p>}
            {data.notifications.map((n) => (
              <button
                key={n.id}
                onClick={() => { setOpen(false); n.project_id && nav(`/projects/${n.project_id}`); }}
                className={`block w-full border-b border-slate-50 px-4 py-3 text-left text-sm hover:bg-slate-50 ${n.is_read ? 'text-slate-500' : 'font-medium text-slate-800'}`}
              >
                {n.message}
                <span className="mt-0.5 block text-xs font-normal text-slate-400">{timeAgo(n.created_at)}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function VerifyBanner() {
  const { user } = useAuth();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  if (user.email_verified) return null;
  const resend = async () => {
    setBusy(true);
    try {
      const r = await api.resendVerification();
      toast(r.message);
      setSent(true);
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 bg-amber-50 px-4 py-2 text-center text-sm text-amber-900" role="status">
      <span>Please confirm your email address (<b>{user.email}</b>). Check your inbox for the link.</span>
      <button onClick={resend} disabled={busy || sent} className="font-semibold underline disabled:no-underline disabled:opacity-60">
        {sent ? 'Email sent' : busy ? 'Sending…' : 'Resend email'}
      </button>
    </div>
  );
}

export default function Layout() {
  const { user, workspace, workspaces, switchWorkspace, wid } = useAuth();
  const [menu, setMenu] = useState(false);
  const loc = useLocation();
  useEffect(() => setMenu(false), [loc.pathname]);

  const sidebar = (
    <nav className="flex h-full flex-col gap-1 p-4">
      <div className="mb-6 flex items-center gap-2.5 px-2">
        <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-600 text-sm font-bold text-white">PF</span>
        <span className="text-lg font-bold tracking-tight text-slate-900">ProjectFlow</span>
      </div>
      {NAV.map((n) => (
        <NavLink
          key={n.to}
          to={n.to}
          end={n.end}
          className={({ isActive }) => `flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition ${isActive ? 'bg-brand-50 text-brand-700' : 'text-slate-600 hover:bg-slate-100'}`}
        >
          <span className="w-5 text-center text-base">{n.icon}</span>
          {n.label}
        </NavLink>
      ))}
    </nav>
  );

  return (
    <div className="min-h-screen lg:pl-60">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 border-r border-slate-200 bg-white lg:block">{sidebar}</aside>
      {menu && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-slate-900/40" onClick={() => setMenu(false)} />
          <aside className="absolute inset-y-0 left-0 w-64 bg-white shadow-xl">{sidebar}</aside>
        </div>
      )}

      <VerifyBanner />
      <header className="sticky top-0 z-20 flex items-center gap-3 border-b border-slate-200 bg-white/90 px-4 py-3 backdrop-blur sm:px-6">
        <button className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden" onClick={() => setMenu(true)} aria-label="Open menu">☰</button>
        <div className="min-w-0 flex-1">
          {workspaces.length > 1 ? (
            <select value={wid ?? ''} onChange={(e) => switchWorkspace(Number(e.target.value))} className="!w-auto max-w-full !py-1.5 font-medium" aria-label="Workspace">
              {workspaces.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
            </select>
          ) : (
            <span className="truncate text-sm font-semibold text-slate-700">{workspace?.name}</span>
          )}
        </div>
        <Notifications />
        <div className="flex items-center gap-2">
          <Avatar name={user.name} />
          <span className="hidden text-sm font-medium sm:block">{user.name}</span>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
        {wid ? <Outlet key={wid} /> : <Spinner />}
      </main>
    </div>
  );
}
