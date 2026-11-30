import { useState } from 'react';
import { api } from '../api';
import { useAuth } from '../context/AuthContext';
import { Avatar, Card, EmptyState, ErrorBox, PageHeader, PriorityBadge, Spinner, useLoad, useToast } from '../components/ui';
import TaskModal from '../components/TaskModal';
import { PRIORITIES, STATUSES, canChangeStatus, formatDate, isOverdue, statusLabel } from '../utils';

export default function MyTasks() {
  const { wid, role, user } = useAuth();
  const toast = useToast();
  const [scope, setScope] = useState('mine');
  const [filters, setFilters] = useState({ q: '', status: '', priority: '' });
  const [open, setOpen] = useState(null);
  const params = { mine: scope === 'mine', ...filters };
  const { data, setData, error, loading, reload } = useLoad(() => api.workspaceTasks(wid, params), [wid, scope, filters.q, filters.status, filters.priority]);

  const quickStatus = async (task, status) => {
    try {
      const { task: saved } = await api.updateTask(task.id, { status });
      setData((d) => ({ tasks: d.tasks.map((t) => (t.id === saved.id ? saved : t)) }));
    } catch (e) { toast(e.message, 'error'); }
  };

  return (
    <>
      <PageHeader title="Tasks" subtitle="Everything assigned to you, or everything in the workspace." />
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <div className="inline-flex rounded-lg bg-slate-200/60 p-1 text-sm">
          {[['mine', 'Assigned to me'], ['all', 'All tasks']].map(([k, l]) => (
            <button key={k} onClick={() => setScope(k)} className={`rounded-md px-4 py-1.5 font-medium ${scope === k ? 'bg-white shadow-sm' : 'text-slate-500'}`}>{l}</button>
          ))}
        </div>
        <div className="min-w-[10rem] flex-1 sm:max-w-xs"><input placeholder="Search tasks…" value={filters.q} onChange={(e) => setFilters({ ...filters, q: e.target.value })} /></div>
        <select className="!w-auto" value={filters.status} onChange={(e) => setFilters({ ...filters, status: e.target.value })} aria-label="Status">
          <option value="">Any status</option>{STATUSES.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
        </select>
        <select className="!w-auto" value={filters.priority} onChange={(e) => setFilters({ ...filters, priority: e.target.value })} aria-label="Priority">
          <option value="">Any priority</option>{PRIORITIES.map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}
        </select>
      </div>

      {loading && !data && <Spinner />}
      <ErrorBox error={error} retry={reload} />
      {data && data.tasks.length === 0 && <EmptyState title="No tasks found" text={scope === 'mine' ? 'Nothing is assigned to you with these filters.' : 'Try changing the filters.'} />}
      {data && data.tasks.length > 0 && (
        <Card className="divide-y divide-slate-100 overflow-hidden">
          {data.tasks.map((t) => (
            <div key={t.id} className="flex flex-wrap items-center gap-3 px-4 py-3 hover:bg-slate-50">
              <button onClick={() => setOpen(t)} className="min-w-0 flex-1 text-left">
                <p className={`truncate text-sm font-medium ${t.status === 'done' ? 'text-slate-400 line-through' : ''}`}>{t.title}</p>
                <p className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-500"><span className="h-2 w-2 rounded-full" style={{ background: t.project_color }} />{t.project_title}</p>
              </button>
              <PriorityBadge priority={t.priority} />
              <span className={`w-24 text-xs ${isOverdue(t) ? 'font-semibold text-rose-600' : 'text-slate-500'}`}>{t.due_date ? formatDate(t.due_date) : '—'}</span>
              {t.assignee_name ? <Avatar name={t.assignee_name} size="sm" /> : <span className="w-6" />}
              <select className="!w-auto !py-1 text-xs" value={t.status} disabled={!canChangeStatus(role, t, user.id)} onChange={(e) => quickStatus(t, e.target.value)} aria-label={`Status of ${t.title}: ${statusLabel(t.status)}`}>
                {STATUSES.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
              </select>
            </div>
          ))}
        </Card>
      )}

      <TaskModal open={!!open} task={open} onClose={() => setOpen(null)} onSaved={reload} onDeleted={reload} />
    </>
  );
}
