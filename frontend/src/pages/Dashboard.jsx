import { Link } from 'react-router-dom';
import { api } from '../api';
import { useAuth } from '../context/AuthContext';
import { Card, ErrorBox, PageHeader, PriorityBadge, ProgressBar, Spinner, useLoad } from '../components/ui';
import { formatDate, greeting, pct, timeAgo } from '../utils';

function Stat({ label, value, tone }) {
  return (
    <Card className="p-5">
      <p className="text-3xl font-bold tracking-tight" style={{ color: tone }}>{value}</p>
      <p className="mt-1 text-sm text-slate-500">{label}</p>
    </Card>
  );
}

export default function Dashboard() {
  const { user, wid } = useAuth();
  const { data, error, loading, reload } = useLoad(() => api.dashboard(wid), [wid]);

  if (loading && !data) return <Spinner />;
  if (error) return <ErrorBox error={error} retry={reload} />;
  const { stats, upcoming, progress, activity } = data;

  return (
    <>
      <PageHeader title={`${greeting()}, ${user.name.split(' ')[0]}`} subtitle={stats.my_open ? `You have ${stats.my_open} open task${stats.my_open === 1 ? '' : 's'} assigned to you.` : 'Nothing assigned to you right now.'} />

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="Active projects" value={stats.projects} tone="#4f46e5" />
        <Stat label="Completed tasks" value={stats.completed} tone="#059669" />
        <Stat label="In progress" value={stats.in_progress} tone="#2563eb" />
        <Stat label="Overdue" value={stats.overdue} tone={stats.overdue ? '#e11d48' : '#64748b'} />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-5">
        <Card className="p-5 lg:col-span-3">
          <h2 className="mb-4 font-semibold">Project progress</h2>
          {progress.length === 0 && <p className="text-sm text-slate-500">No projects yet. <Link className="font-semibold text-brand-600" to="/projects">Create one</Link> to get started.</p>}
          <div className="space-y-4">
            {progress.map((p) => (
              <Link to={`/projects/${p.id}`} key={p.id} className="block rounded-lg p-2 -mx-2 hover:bg-slate-50">
                <div className="mb-1.5 flex items-center justify-between text-sm">
                  <span className="flex items-center gap-2 font-medium"><span className="h-2.5 w-2.5 rounded-full" style={{ background: p.color }} />{p.title}</span>
                  <span className="text-slate-500">{p.done_count}/{p.task_count} · {pct(p.done_count, p.task_count)}%</span>
                </div>
                <ProgressBar value={pct(p.done_count, p.task_count)} color={p.color} />
              </Link>
            ))}
          </div>
        </Card>

        <Card className="p-5 lg:col-span-2">
          <h2 className="mb-4 font-semibold">Upcoming deadlines</h2>
          {upcoming.length === 0 && <p className="text-sm text-slate-500">No deadlines in the next two weeks.</p>}
          <ul className="space-y-3">
            {upcoming.map((t) => {
              const overdue = t.due_date < new Date().toISOString().slice(0, 10);
              return (
                <li key={t.id}>
                  <Link to={`/projects/${t.project_id}`} className="flex items-start justify-between gap-3 rounded-lg p-2 -mx-2 hover:bg-slate-50">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">{t.title}</p>
                      <p className="truncate text-xs text-slate-500">{t.project_title}{t.assignee_name ? ` · ${t.assignee_name}` : ''}</p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className={`text-xs font-semibold ${overdue ? 'text-rose-600' : 'text-slate-600'}`}>{overdue ? 'Overdue · ' : ''}{formatDate(t.due_date)}</p>
                      <PriorityBadge priority={t.priority} />
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        </Card>
      </div>

      <Card className="mt-6 p-5">
        <h2 className="mb-4 font-semibold">Recent activity</h2>
        {activity.length === 0 && <p className="text-sm text-slate-500">Activity will show up here as your team works.</p>}
        <ul className="divide-y divide-slate-100">
          {activity.map((a) => (
            <li key={a.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
              <span><b className="font-semibold">{a.user_name || 'Someone'}</b> {a.action}</span>
              <span className="shrink-0 text-xs text-slate-400">{timeAgo(a.created_at)}</span>
            </li>
          ))}
        </ul>
      </Card>
    </>
  );
}
