import { useEffect, useState } from 'react';
import { api } from '../api';
import { useAuth } from '../context/AuthContext';
import { Avatar, Button, Card, Field, PageHeader, useToast } from '../components/ui';

export default function Settings() {
  const { user, workspace, wid, role, reloadWorkspaces, switchWorkspace, logout } = useAuth();
  const toast = useToast();
  const [name, setName] = useState(workspace?.name || '');
  const [newName, setNewName] = useState('');
  useEffect(() => setName(workspace?.name || ''), [workspace?.name]);

  const rename = async (e) => {
    e.preventDefault();
    try {
      await api.renameWorkspace(wid, name);
      await reloadWorkspaces(wid);
      toast('Workspace renamed');
    } catch (err) { toast(err.message, 'error'); }
  };

  const create = async (e) => {
    e.preventDefault();
    try {
      const { workspace: w } = await api.createWorkspace(newName);
      await reloadWorkspaces(w.id);
      switchWorkspace(w.id);
      setNewName('');
      toast('Workspace created');
    } catch (err) { toast(err.message, 'error'); }
  };

  return (
    <>
      <PageHeader title="Settings" subtitle="Manage your account and workspace." />
      <div className="grid max-w-3xl gap-6">
        <Card className="flex items-center gap-4 p-5">
          <Avatar name={user.name} size="lg" />
          <div className="flex-1"><p className="font-semibold">{user.name}</p><p className="text-sm text-slate-500">{user.email}</p></div>
          <Button variant="secondary" onClick={logout}>Sign out</Button>
        </Card>

        <Card className="p-5">
          <h2 className="mb-4 font-semibold">Workspace</h2>
          <form onSubmit={rename} className="flex items-end gap-3">
            <div className="flex-1"><Field label="Workspace name"><input value={name} onChange={(e) => setName(e.target.value)} disabled={role !== 'admin'} required /></Field></div>
            <Button type="submit" disabled={role !== 'admin' || name.trim() === workspace?.name}>Save</Button>
          </form>
          {role !== 'admin' && <p className="mt-2 text-xs text-slate-400">Only workspace admins can rename it.</p>}
        </Card>

        <Card className="p-5">
          <h2 className="mb-1 font-semibold">Create another workspace</h2>
          <p className="mb-4 text-xs text-slate-500">Useful for keeping separate teams or clubs apart. You become its admin.</p>
          <form onSubmit={create} className="flex items-end gap-3">
            <div className="flex-1"><Field label="Name"><input value={newName} onChange={(e) => setNewName(e.target.value)} required placeholder="e.g. Robotics Club" /></Field></div>
            <Button type="submit">Create</Button>
          </form>
        </Card>
      </div>
    </>
  );
}
