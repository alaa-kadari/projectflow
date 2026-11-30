import { api } from '../api';
import { useAuth } from '../context/AuthContext';
import { Card, ErrorBox, PageHeader, ProgressBar, Spinner, useLoad } from '../components/ui';
import { STATUSES, PRIORITIES, pct } from '../utils';

const PRIORITY_COLORS = { low: '#94a3b8', medium: '#f59e0b', high: '#ef4444' };
const STATUS_COLORS = { todo: '#94a3b8', in_progress: '#3b82f6', review: '#f59e0b', done: '#10b981' };

function Bars({ rows, colors }) {
  const total = rows.reduce((a, r) => a + r.value, 0) || 1;
  return (
    <div className="space-y-3">
      {rows.map((r) => (
        <div key={r.key}>
          <div className="mb-1 flex justify-between text-sm"><span>{r.label}</span><span className="text-slate-500">{r.value} · {Math.round((r.value / total) * 100)}%</span></div>
          <ProgressBar value={Math.round((r.value / total) * 100)} color={colors[r.key]} />
        </div>
      ))}
    </div>
  );
}

function DailyChart({ days }) {
  const max = Math.max(1, ...days.map((d) => d.count));
  const W = 560, H = 160, pad = 24, bw = (W - pad * 2) / days.length;
  return (
    <svg viewBox={`0 0 ${W} ${H + 24}`} className="w-full" role="img" aria-label="Tasks completed per day over the last 14 days">
      {[0, 0.5, 1].map((f) => <line key={f} x1={pad} x2={W - pad} y1={H - f * (H - 16)} y2={H - f * (H - 16)} stroke="#e2e8f0" />)}
      {days.map((d, i) => {
        const h = (d.count / max) * (H - 16);
        return (
          <g key={d.day}>
            <rect x={pad + i * bw + 4} y={H - h} width={bw - 8} height={h} rx="3" fill="#6366f1"><title>{d.day}: {d.count} completed</title></rect>
            {d.count > 0 && <text x={pad + i * bw + bw / 2} y={H - h - 4} textAnchor="middle" fontSize="10" fill="#475569">{d.count}</text>}
            {i % 2 === 0 && <text x={pad + i * bw + bw / 2} y={H + 16} textAnchor="middle" fontSize="9" fill="#94a3b8">{d.day.slice(5)}</text>}
          </g>
        );
      })}
    </svg>
  );
}

export default function Analytics() {
  const { wid } = useAuth();
  const { data, error, loading, reload } = useLoad(() => api.analytics(wid), [wid]);
  if (loading && !data) return <Spinner />;
  if (error) return <ErrorBox error={error} retry={reload} />;

  const count = (list, key, k) => Number(list.find((x) => x[key] === k)?.count || 0);
  const total = data.by_status.reduce((a, r) => a + Number(r.count), 0);
  const completedTotal = data.completed_daily.reduce((a, d) => a + d.count, 0);

  return (
    <>
      <PageHeader title="Analytics" subtitle="Progress across all active projects in this workspace." />
      {total === 0 ? (
        <Card className="p-10 text-center text-sm text-slate-500">No tasks yet. Charts appear once your team starts adding work.</Card>
      ) : (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card className="p-5">
            <h2 className="mb-4 font-semibold">Tasks by status</h2>
            <Bars colors={STATUS_COLORS} rows={STATUSES.map((s) => ({ key: s.key, label: s.label, value: count(data.by_status, 'status', s.key) }))} />
          </Card>
          <Card className="p-5">
            <h2 className="mb-4 font-semibold">Tasks by priority</h2>
            <Bars colors={PRIORITY_COLORS} rows={PRIORITIES.map((p) => ({ key: p.key, label: p.label, value: count(data.by_priority, 'priority', p.key) }))} />
          </Card>
          <Card className="p-5 lg:col-span-2">
            <div className="mb-3 flex items-baseline justify-between"><h2 className="font-semibold">Completed in the last 14 days</h2><span className="text-sm text-slate-500">{completedTotal} total</span></div>
            <DailyChart days={data.completed_daily} />
          </Card>
          <Card className="p-5">
            <h2 className="mb-4 font-semibold">Workload by person</h2>
            <div className="space-y-3">
              {data.by_assignee.map((a) => {
                const done = Number(a.done), open = Number(a.open), t = done + open;
                return (
                  <div key={a.name}>
                    <div className="mb-1 flex justify-between text-sm"><span>{a.name}</span><span className="text-slate-500">{open} open · {done} done</span></div>
                    <div className="flex h-2 overflow-hidden rounded-full bg-slate-100">
                      <div className="bg-emerald-500" style={{ width: `${(done / t) * 100}%` }} />
                      <div className="bg-brand-500" style={{ width: `${(open / t) * 100}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
            <p className="mt-3 flex gap-4 text-xs text-slate-500"><span><i className="mr-1 inline-block h-2 w-2 rounded-full bg-emerald-500" />Done</span><span><i className="mr-1 inline-block h-2 w-2 rounded-full bg-brand-500" />Open</span></p>
          </Card>
          <Card className="p-5">
            <h2 className="mb-4 font-semibold">Project report</h2>
            <table className="w-full text-sm">
              <thead><tr className="text-left text-xs uppercase text-slate-400"><th className="pb-2 font-semibold">Project</th><th className="pb-2 text-right font-semibold">Done</th><th className="pb-2 text-right font-semibold">Overdue</th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {data.projects.map((p) => (
                  <tr key={p.id}>
                    <td className="py-2"><span className="mr-2 inline-block h-2 w-2 rounded-full" style={{ background: p.color }} />{p.title}</td>
                    <td className="py-2 text-right">{pct(p.done_count, p.task_count)}%</td>
                    <td className={`py-2 text-right ${Number(p.overdue) ? 'font-semibold text-rose-600' : 'text-slate-400'}`}>{Number(p.overdue)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        </div>
      )}
    </>
  );
}
