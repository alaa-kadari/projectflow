export const STATUSES = [
  { key: 'todo', label: 'To do', dot: 'bg-slate-400', tint: 'bg-slate-100' },
  { key: 'in_progress', label: 'In progress', dot: 'bg-blue-500', tint: 'bg-blue-50' },
  { key: 'review', label: 'Review', dot: 'bg-amber-500', tint: 'bg-amber-50' },
  { key: 'done', label: 'Done', dot: 'bg-emerald-500', tint: 'bg-emerald-50' },
];
export const statusLabel = (k) => STATUSES.find((s) => s.key === k)?.label || k;

export const PRIORITIES = [
  { key: 'low', label: 'Low', cls: 'bg-slate-100 text-slate-600' },
  { key: 'medium', label: 'Medium', cls: 'bg-amber-100 text-amber-700' },
  { key: 'high', label: 'High', cls: 'bg-rose-100 text-rose-700' },
];

export const ROLES = [
  { key: 'admin', label: 'Admin' },
  { key: 'manager', label: 'Manager' },
  { key: 'member', label: 'Member' },
];

export const PROJECT_COLORS = ['#6366f1', '#0ea5e9', '#10b981', '#f59e0b', '#ef4444', '#ec4899', '#8b5cf6', '#14b8a6'];

export const isManager = (role) => role === 'admin' || role === 'manager';

/** Can this user move/change the status of the task? Managers always; members only their own or unassigned ones. */
export const canChangeStatus = (role, task, userId) =>
  isManager(role) || task.assignee_id == null || Number(task.assignee_id) === userId;

const todayStr = () => new Date().toISOString().slice(0, 10);

export const isOverdue = (task) => !!task.due_date && task.status !== 'done' && task.due_date < todayStr();

export function formatDate(d) {
  if (!d) return '';
  const [y, m, day] = d.slice(0, 10).split('-').map(Number);
  return new Date(y, m - 1, day).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: y === new Date().getFullYear() ? undefined : 'numeric' });
}

/** Server timestamps are UTC "YYYY-MM-DD HH:MM:SS". */
export function timeAgo(ts) {
  if (!ts) return '';
  const then = new Date(ts.replace(' ', 'T') + 'Z');
  const s = Math.max(0, (Date.now() - then.getTime()) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  if (s < 86400 * 7) return `${Math.floor(s / 86400)}d ago`;
  return then.toLocaleDateString();
}

export function greeting() {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
}

export const pct = (done, total) => (Number(total) ? Math.round((Number(done) / Number(total)) * 100) : 0);

export const initials = (name = '') =>
  name.split(' ').filter(Boolean).slice(0, 2).map((p) => p[0].toUpperCase()).join('') || '?';
