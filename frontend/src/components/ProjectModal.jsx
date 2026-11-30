import { useEffect, useState } from 'react';
import { api } from '../api';
import { useAuth } from '../context/AuthContext';
import { Button, Field, Modal, useToast } from './ui';
import { PROJECT_COLORS } from '../utils';

export default function ProjectModal({ open, onClose, project, onSaved }) {
  const { wid } = useAuth();
  const toast = useToast();
  const [form, setForm] = useState({ title: '', description: '', due_date: '', color: PROJECT_COLORS[0] });
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setErrors({});
    setForm(project
      ? { title: project.title, description: project.description || '', due_date: project.due_date || '', color: project.color }
      : { title: '', description: '', due_date: '', color: PROJECT_COLORS[Math.floor(Math.random() * PROJECT_COLORS.length)] });
  }, [open, project]);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setErrors({});
    try {
      const payload = { ...form, due_date: form.due_date || null };
      const res = project ? await api.updateProject(project.id, payload) : await api.createProject(wid, payload);
      toast(project ? 'Project updated' : 'Project created');
      onSaved?.(res.project);
      onClose();
    } catch (err) {
      setErrors(err.fields || {});
      toast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title={project ? 'Edit project' : 'New project'}>
      <form onSubmit={submit} className="space-y-4">
        <Field label="Title" error={errors.title}><input value={form.title} onChange={set('title')} required autoFocus maxLength={160} /></Field>
        <Field label="Description"><textarea rows={3} value={form.description} onChange={set('description')} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Due date" error={errors.due_date}><input type="date" value={form.due_date} onChange={set('due_date')} /></Field>
          <div>
            <label>Colour</label>
            <div className="flex flex-wrap gap-2 pt-1">
              {PROJECT_COLORS.map((c) => (
                <button type="button" key={c} onClick={() => setForm((f) => ({ ...f, color: c }))} aria-label={`Colour ${c}`}
                  className={`h-7 w-7 rounded-full ring-offset-2 transition ${form.color === c ? 'ring-2 ring-slate-800' : ''}`} style={{ background: c }} />
              ))}
            </div>
          </div>
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={busy}>{busy ? 'Saving…' : project ? 'Save changes' : 'Create project'}</Button>
        </div>
      </form>
    </Modal>
  );
}
