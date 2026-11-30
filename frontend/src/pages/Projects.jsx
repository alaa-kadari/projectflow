import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import { useAuth } from '../context/AuthContext';
import { Button, Card, ConfirmModal, EmptyState, ErrorBox, PageHeader, ProgressBar, Spinner, useLoad, useToast } from '../components/ui';
import ProjectModal from '../components/ProjectModal';
import { formatDate, isManager, pct } from '../utils';

export default function Projects() {
  const { wid, role } = useAuth();
  const toast = useToast();
  const [tab, setTab] = useState('active');
  const { data, error, loading, reload } = useLoad(() => api.projects(wid, tab), [wid, tab]);
  const [editing, setEditing] = useState(undefined); // undefined = closed, null = new, object = edit
  const [deleting, setDeleting] = useState(null);
  const manager = isManager(role);

  const toggleArchive = async (p) => {
    try {
      await api.updateProject(p.id, { status: tab === 'active' ? 'archived' : 'active' });
      toast(tab === 'active' ? 'Project archived' : 'Project restored');
      reload();
    } catch (e) { toast(e.message, 'error'); }
  };

  const remove = async () => {
    try {
      await api.deleteProject(deleting.id);
      toast('Project deleted');
      setDeleting(null);
      reload();
    } catch (e) { toast(e.message, 'error'); }
  };

  return (
    <>
      <PageHeader
        title="Projects"
        subtitle="Create, organise and archive the work your team is delivering."
        actions={manager && <Button onClick={() => setEditing(null)}>+ New project</Button>}
      />
      <div className="mb-5 inline-flex rounded-lg bg-slate-200/60 p-1 text-sm">
        {['active', 'archived'].map((t) => (
          <button key={t} onClick={() => setTab(t)} className={`rounded-md px-4 py-1.5 font-medium capitalize ${tab === t ? 'bg-white shadow-sm' : 'text-slate-500'}`}>{t}</button>
        ))}
      </div>

      {loading && !data && <Spinner />}
      <ErrorBox error={error} retry={reload} />
      {data && data.projects.length === 0 && (
        <EmptyState
          title={tab === 'active' ? 'No projects yet' : 'No archived projects'}
          text={tab === 'active' ? (manager ? 'Create your first project to start adding tasks.' : 'A manager or admin needs to create a project first.') : 'Archived projects are kept here.'}
          action={tab === 'active' && manager && <Button onClick={() => setEditing(null)}>+ New project</Button>}
        />
      )}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {data?.projects.map((p) => {
          const progress = pct(p.done_count, p.task_count);
          return (
            <Card key={p.id} className="flex flex-col overflow-hidden">
              <div className="h-1.5" style={{ background: p.color }} />
              <div className="flex flex-1 flex-col p-5">
                <Link to={`/projects/${p.id}`} className="text-lg font-semibold hover:text-brand-600">{p.title}</Link>
                <p className="mt-1 line-clamp-2 min-h-[2.5rem] text-sm text-slate-500">{p.description || 'No description.'}</p>
                <div className="mt-4">
                  <div className="mb-1.5 flex justify-between text-xs text-slate-500"><span>{p.done_count}/{p.task_count} tasks done</span><span>{progress}%</span></div>
                  <ProgressBar value={progress} color={p.color} />
                </div>
                <div className="mt-4 flex items-center justify-between text-xs text-slate-500">
                  <span>{p.due_date ? `Due ${formatDate(p.due_date)}` : 'No due date'}</span>
                  <span>{p.owner_name ? `Owner: ${p.owner_name}` : ''}</span>
                </div>
                <div className="mt-4 flex gap-2 border-t border-slate-100 pt-3">
                  <Link to={`/projects/${p.id}`} className="rounded-lg bg-brand-50 px-3 py-1.5 text-xs font-semibold text-brand-700 hover:bg-brand-100">Open board</Link>
                  {manager && (
                    <>
                      <Button size="sm" variant="ghost" onClick={() => setEditing(p)}>Edit</Button>
                      <Button size="sm" variant="ghost" onClick={() => toggleArchive(p)}>{tab === 'active' ? 'Archive' : 'Restore'}</Button>
                      <Button size="sm" variant="ghost" className="ml-auto !text-rose-600" onClick={() => setDeleting(p)}>Delete</Button>
                    </>
                  )}
                </div>
              </div>
            </Card>
          );
        })}
      </div>

      <ProjectModal open={editing !== undefined} project={editing || null} onClose={() => setEditing(undefined)} onSaved={reload} />
      <ConfirmModal open={!!deleting} onClose={() => setDeleting(null)} title="Delete project?" message={`"${deleting?.title}" and all of its tasks will be permanently deleted. Consider archiving instead.`} onConfirm={remove} />
    </>
  );
}
