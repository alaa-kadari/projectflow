import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { DragDropContext, Draggable, Droppable } from '@hello-pangea/dnd';
import { api } from '../api';
import { useAuth } from '../context/AuthContext';
import { Avatar, Button, ErrorBox, PageHeader, PriorityBadge, ProgressBar, Spinner, useToast } from '../components/ui';
import TaskModal from '../components/TaskModal';
import ProjectModal from '../components/ProjectModal';
import { PRIORITIES, STATUSES, canChangeStatus, formatDate, isManager, isOverdue, pct } from '../utils';

const sortTasks = (list) => [...list].sort((a, b) => a.position - b.position || a.id - b.id);

function TaskCard({ task, index, dragDisabled, onOpen }) {
  const overdue = isOverdue(task);
  return (
    <Draggable draggableId={String(task.id)} index={index} isDragDisabled={dragDisabled}>
      {(prov, snap) => (
        <div
          ref={prov.innerRef}
          {...prov.draggableProps}
          {...prov.dragHandleProps}
          onClick={() => onOpen(task)}
          className={`mb-2 cursor-pointer rounded-lg border bg-white p-3 text-left shadow-sm transition hover:border-brand-500 ${snap.isDragging ? 'border-brand-500 shadow-lg' : 'border-slate-200'}`}
        >
          <p className="text-sm font-medium leading-snug text-slate-800">{task.title}</p>
          <div className="mt-2.5 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <PriorityBadge priority={task.priority} />
              {task.due_date && <span className={`text-xs ${overdue ? 'font-semibold text-rose-600' : 'text-slate-500'}`}>{formatDate(task.due_date)}</span>}
              {Number(task.comment_count) > 0 && <span className="text-xs text-slate-400" title="Comments">💬 {task.comment_count}</span>}
            </div>
            {task.assignee_name && <Avatar name={task.assignee_name} size="sm" />}
          </div>
        </div>
      )}
    </Draggable>
  );
}

export default function ProjectBoard() {
  const { id } = useParams();
  const { role, user, wid } = useAuth();
  const toast = useToast();
  const [project, setProject] = useState(null);
  const [tasks, setTasks] = useState([]);
  const [members, setMembers] = useState([]);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);
  const [filters, setFilters] = useState({ q: '', priority: '', assignee: '' });
  const [modal, setModal] = useState(null); // { task } | { status }
  const [editProject, setEditProject] = useState(false);
  const manager = isManager(role);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [p, t, m] = await Promise.all([api.project(id), api.projectTasks(id), api.members(wid)]);
      if (p.project.workspace_id !== wid) throw new Error('This project belongs to a different workspace.');
      setProject(p.project);
      setTasks(t.tasks);
      setMembers(m.members);
    } catch (e) {
      setError(e);
    } finally {
      setLoading(false);
    }
  }, [id, wid]);
  useEffect(() => { setLoading(true); load(); }, [load]);

  const filtering = !!(filters.q || filters.priority || filters.assignee);
  const columns = useMemo(() => {
    const q = filters.q.trim().toLowerCase();
    return Object.fromEntries(STATUSES.map((s) => [
      s.key,
      sortTasks(tasks.filter((t) => t.status === s.key
        && (!q || t.title.toLowerCase().includes(q))
        && (!filters.priority || t.priority === filters.priority)
        && (!filters.assignee || (filters.assignee === 'none' ? t.assignee_id == null : String(t.assignee_id) === filters.assignee)))),
    ]));
  }, [tasks, filters]);

  const onDragEnd = async ({ source, destination, draggableId }) => {
    if (!destination || (source.droppableId === destination.droppableId && source.index === destination.index)) return;
    const taskId = Number(draggableId);
    const task = tasks.find((t) => t.id === taskId);
    if (!canChangeStatus(role, task, user.id)) {
      toast('You can only move tasks assigned to you.', 'error');
      return;
    }
    const prev = tasks;
    // Optimistic update: rebuild the destination column order locally.
    const dest = sortTasks(tasks.filter((t) => t.status === destination.droppableId && t.id !== taskId));
    dest.splice(destination.index, 0, { ...task, status: destination.droppableId });
    const renumbered = new Map(dest.map((t, i) => [t.id, { ...t, position: i }]));
    setTasks(tasks.map((t) => renumbered.get(t.id) || t));
    try {
      const { task: saved } = await api.moveTask(taskId, destination.droppableId, destination.index);
      setTasks((cur) => cur.map((t) => (t.id === saved.id ? { ...t, ...saved } : t)));
    } catch (e) {
      setTasks(prev);
      toast(e.message, 'error');
      load();
    }
  };

  const onSaved = (task, opts) => {
    if (opts?.silent) { setTasks((cur) => cur.map((t) => (t.id === task.id ? { ...t, comment_count: task.comment_count } : t))); return; }
    setTasks((cur) => (cur.some((t) => t.id === task.id) ? cur.map((t) => (t.id === task.id ? task : t)) : [...cur, task]));
  };

  if (loading) return <Spinner />;
  if (error) return <><Link to="/projects" className="mb-4 inline-block text-sm text-brand-600">← Back to projects</Link><ErrorBox error={error} retry={load} /></>;

  const done = tasks.filter((t) => t.status === 'done').length;
  const progress = pct(done, tasks.length);
  const archived = project.status === 'archived';

  return (
    <>
      <Link to="/projects" className="mb-3 inline-block text-sm text-slate-500 hover:text-brand-600">← Projects</Link>
      <PageHeader
        title={<span className="flex items-center gap-3"><span className="h-4 w-4 rounded-full" style={{ background: project.color }} />{project.title}{archived && <span className="rounded-full bg-slate-200 px-2.5 py-0.5 text-xs font-semibold text-slate-600">Archived</span>}</span>}
        subtitle={project.description || undefined}
        actions={manager && !archived && (
          <>
            <Button variant="secondary" onClick={() => setEditProject(true)}>Edit project</Button>
            <Button onClick={() => setModal({ status: 'todo' })}>+ Add task</Button>
          </>
        )}
      />

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="min-w-[10rem] flex-1 sm:max-w-xs"><input placeholder="Search tasks…" value={filters.q} onChange={(e) => setFilters({ ...filters, q: e.target.value })} /></div>
        <select className="!w-auto" value={filters.priority} onChange={(e) => setFilters({ ...filters, priority: e.target.value })} aria-label="Filter by priority">
          <option value="">All priorities</option>
          {PRIORITIES.map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}
        </select>
        <select className="!w-auto" value={filters.assignee} onChange={(e) => setFilters({ ...filters, assignee: e.target.value })} aria-label="Filter by assignee">
          <option value="">Everyone</option>
          <option value="none">Unassigned</option>
          {members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
        </select>
        {filtering && <Button variant="ghost" size="sm" onClick={() => setFilters({ q: '', priority: '', assignee: '' })}>Clear filters</Button>}
        <div className="ml-auto flex w-full items-center gap-3 sm:w-56">
          <ProgressBar value={progress} color={project.color} />
          <span className="whitespace-nowrap text-xs font-medium text-slate-500">{progress}% done</span>
        </div>
      </div>
      {filtering && <p className="mb-3 text-xs text-slate-500">Drag and drop is paused while filters are on.</p>}

      <DragDropContext onDragEnd={onDragEnd}>
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          {STATUSES.map((s) => (
            <div key={s.key} className={`flex flex-col rounded-xl p-3 ${s.tint}`}>
              <div className="mb-3 flex items-center justify-between px-1">
                <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-700"><span className={`h-2.5 w-2.5 rounded-full ${s.dot}`} />{s.label}<span className="rounded-full bg-white px-2 text-xs font-medium text-slate-500">{columns[s.key].length}</span></h3>
                {manager && !archived && <button onClick={() => setModal({ status: s.key })} className="rounded p-1 text-slate-400 hover:bg-white hover:text-brand-600" aria-label={`Add task to ${s.label}`}>＋</button>}
              </div>
              <Droppable droppableId={s.key}>
                {(prov, snap) => (
                  <div ref={prov.innerRef} {...prov.droppableProps} className={`min-h-[6rem] flex-1 rounded-lg transition ${snap.isDraggingOver ? 'bg-white/60' : ''}`}>
                    {columns[s.key].map((t, i) => (
                      <TaskCard key={t.id} task={t} index={i} dragDisabled={filtering || archived} onOpen={(task) => setModal({ task })} />
                    ))}
                    {prov.placeholder}
                    {columns[s.key].length === 0 && !snap.isDraggingOver && <p className="py-6 text-center text-xs text-slate-400">No tasks</p>}
                  </div>
                )}
              </Droppable>
            </div>
          ))}
        </div>
      </DragDropContext>

      <TaskModal
        open={!!modal}
        onClose={() => setModal(null)}
        task={modal?.task || null}
        projectId={project.id}
        defaultStatus={modal?.status}
        onSaved={onSaved}
        onDeleted={(t) => setTasks((cur) => cur.filter((x) => x.id !== t.id))}
      />
      <ProjectModal open={editProject} project={project} onClose={() => setEditProject(false)} onSaved={(p) => setProject((cur) => ({ ...cur, ...p }))} />
    </>
  );
}
