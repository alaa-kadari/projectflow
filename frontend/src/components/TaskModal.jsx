import { useEffect, useState } from 'react';
import { api } from '../api';
import { useAuth } from '../context/AuthContext';
import { Avatar, Button, ConfirmModal, Field, Modal, useToast } from './ui';
import { PRIORITIES, STATUSES, canChangeStatus, formatDate, isManager, timeAgo } from '../utils';

const blank = { title: '', description: '', status: 'todo', priority: 'medium', assignee_id: '', due_date: '' };

/**
 * Create (task = null, projectId set) or edit a task. Members only get the status control,
 * and only on tasks assigned to them or unassigned, mirroring the server-side rules.
 */
export default function TaskModal({ open, onClose, task, projectId, defaultStatus = 'todo', onSaved, onDeleted }) {
  const { wid, role, user } = useAuth();
  const toast = useToast();
  const [form, setForm] = useState(blank);
  const [members, setMembers] = useState([]);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const [comments, setComments] = useState([]);
  const [text, setText] = useState('');
  const [confirmDel, setConfirmDel] = useState(false);

  const editing = !!task;
  const manager = isManager(role);
  const statusOnly = editing && !manager;
  const canStatus = !editing || canChangeStatus(role, task, user.id);

  useEffect(() => {
    if (!open) return;
    setErrors({});
    setText('');
    setForm(task
      ? { title: task.title, description: task.description || '', status: task.status, priority: task.priority, assignee_id: task.assignee_id ?? '', due_date: task.due_date || '' }
      : { ...blank, status: defaultStatus });
    api.members(wid).then((r) => setMembers(r.members)).catch(() => {});
    setComments([]);
    if (task) api.comments(task.id).then((r) => setComments(r.comments)).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, task?.id, defaultStatus, wid]);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const save = async (e) => {
    e.preventDefault();
    setBusy(true);
    setErrors({});
    try {
      const payload = statusOnly
        ? { status: form.status }
        : { ...form, assignee_id: form.assignee_id === '' ? null : Number(form.assignee_id), due_date: form.due_date || null };
      const res = editing ? await api.updateTask(task.id, payload) : await api.createTask(projectId, payload);
      toast(editing ? 'Task updated' : 'Task created');
      onSaved?.(res.task);
      onClose();
    } catch (err) {
      setErrors(err.fields || {});
      toast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const addComment = async (e) => {
    e.preventDefault();
    if (!text.trim()) return;
    try {
      const { comment } = await api.addComment(task.id, text);
      setComments((c) => [...c, comment]);
      setText('');
      onSaved?.({ ...task, comment_count: Number(task.comment_count || 0) + 1 }, { silent: true });
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const removeComment = async (id) => {
    try {
      await api.deleteComment(id);
      setComments((c) => c.filter((x) => x.id !== id));
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const del = async () => {
    try {
      await api.deleteTask(task.id);
      toast('Task deleted');
      setConfirmDel(false);
      onDeleted?.(task);
      onClose();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  return (
    <>
      <Modal open={open} onClose={onClose} title={editing ? 'Task details' : 'New task'} wide={editing}>
        <div className={editing ? 'grid gap-6 md:grid-cols-5' : ''}>
          <form onSubmit={save} className={`space-y-4 ${editing ? 'md:col-span-3' : ''}`}>
            {statusOnly && <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-500">Members can update the status of tasks assigned to them. Other fields are managed by your project manager.</p>}
            <Field label="Title" error={errors.title}>
              <input value={form.title} onChange={set('title')} required autoFocus={!editing} disabled={statusOnly} maxLength={200} />
            </Field>
            <Field label="Description">
              <textarea rows={3} value={form.description} onChange={set('description')} disabled={statusOnly} />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Status" error={errors.status}>
                <select value={form.status} onChange={set('status')} disabled={!canStatus}>
                  {STATUSES.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
                </select>
              </Field>
              <Field label="Priority">
                <select value={form.priority} onChange={set('priority')} disabled={statusOnly}>
                  {PRIORITIES.map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}
                </select>
              </Field>
              <Field label="Assignee" error={errors.assignee_id}>
                <select value={form.assignee_id} onChange={set('assignee_id')} disabled={statusOnly}>
                  <option value="">Unassigned</option>
                  {members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
                </select>
              </Field>
              <Field label="Due date" error={errors.due_date}>
                <input type="date" value={form.due_date} onChange={set('due_date')} disabled={statusOnly} />
              </Field>
            </div>
            <div className="flex items-center justify-between pt-2">
              <div>{editing && manager && <Button type="button" variant="ghost" className="!text-rose-600" onClick={() => setConfirmDel(true)}>Delete</Button>}</div>
              <div className="flex gap-2">
                <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
                <Button type="submit" disabled={busy || (statusOnly && !canStatus)}>{busy ? 'Saving…' : editing ? 'Save changes' : 'Create task'}</Button>
              </div>
            </div>
          </form>

          {editing && (
            <section className="md:col-span-2 md:border-l md:border-slate-100 md:pl-6">
              <h3 className="mb-3 text-sm font-semibold text-slate-700">Comments ({comments.length})</h3>
              <div className="mb-3 max-h-64 space-y-3 overflow-y-auto">
                {comments.length === 0 && <p className="text-sm text-slate-400">No comments yet.</p>}
                {comments.map((c) => (
                  <div key={c.id} className="flex gap-2">
                    <Avatar name={c.author_name} size="sm" />
                    <div className="min-w-0 flex-1 rounded-lg bg-slate-50 px-3 py-2">
                      <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                        <span className="font-semibold text-slate-700">{c.author_name}</span>
                        <span>{timeAgo(c.created_at)}</span>
                      </div>
                      <p className="mt-0.5 whitespace-pre-wrap break-words text-sm">{c.content}</p>
                      {(c.author_id === user.id || role === 'admin') && (
                        <button onClick={() => removeComment(c.id)} className="mt-1 text-xs text-slate-400 hover:text-rose-600">Delete</button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
              <form onSubmit={addComment} className="space-y-2">
                <textarea rows={2} value={text} onChange={(e) => setText(e.target.value)} placeholder="Write a comment…" maxLength={2000} />
                <Button type="submit" size="sm" disabled={!text.trim()}>Comment</Button>
              </form>
              {task.due_date && <p className="mt-4 text-xs text-slate-400">Due {formatDate(task.due_date)}</p>}
            </section>
          )}
        </div>
      </Modal>
      <ConfirmModal open={confirmDel} onClose={() => setConfirmDel(false)} title="Delete task?" message={`"${task?.title}" and its comments will be permanently deleted.`} onConfirm={del} />
    </>
  );
}
