import { useState } from 'react';
import { api } from '../api';
import { useAuth } from '../context/AuthContext';
import { Avatar, Button, Card, ConfirmModal, ErrorBox, Field, PageHeader, Spinner, useLoad, useToast } from '../components/ui';
import { ROLES, timeAgo } from '../utils';

export default function Team() {
  const { wid, role, user, reloadWorkspaces } = useAuth();
  const toast = useToast();
  const { data, error, loading, reload } = useLoad(() => api.members(wid), [wid]);
  const invites = useLoad(() => (role === 'admin' ? api.invitations(wid) : Promise.resolve({ invitations: [] })), [wid, role]);
  const [form, setForm] = useState({ email: '', role: 'member' });
  const [fieldErr, setFieldErr] = useState({});
  const [sending, setSending] = useState(false);
  const [devLink, setDevLink] = useState(null); // { email, url } shown when emails are only logged (development)
  const [removing, setRemoving] = useState(null);
  const admin = role === 'admin';

  const report = (res, verb) => {
    if (res.invite_url) setDevLink({ email: res.invitation.email, url: res.invite_url });
    if (res.email_sent) toast(`Invitation ${verb} to ${res.invitation.email}`);
    else toast('Invitation saved, but the email could not be sent. Check your mail settings, then use Resend.', 'error');
  };

  const invite = async (e) => {
    e.preventDefault();
    setFieldErr({});
    setSending(true);
    try {
      report(await api.invite(wid, form), 'sent');
      setForm({ email: '', role: form.role });
      invites.reload();
    } catch (err) {
      setFieldErr(err.fields || {});
      toast(err.message, 'error');
    } finally { setSending(false); }
  };

  const resend = async (inv) => {
    try { report(await api.resendInvite(wid, inv.id), 'resent'); invites.reload(); }
    catch (err) { toast(err.message, 'error'); }
  };

  const revoke = async (inv) => {
    try { await api.revokeInvite(wid, inv.id); toast('Invitation cancelled'); invites.reload(); }
    catch (err) { toast(err.message, 'error'); invites.reload(); }
  };

  const copy = async (url) => {
    try { await navigator.clipboard.writeText(url); toast('Link copied'); } catch { toast('Select the link and copy it manually', 'error'); }
  };

  const changeRole = async (m, newRole) => {
    try {
      await api.setRole(wid, m.id, newRole);
      toast('Role updated');
      if (m.id === user.id) await reloadWorkspaces(wid);
      reload();
    } catch (err) { toast(err.message, 'error'); reload(); }
  };

  const remove = async () => {
    try {
      await api.removeMember(wid, removing.id);
      toast(removing.id === user.id ? 'You left the workspace' : 'Member removed');
      const self = removing.id === user.id;
      setRemoving(null);
      if (self) await reloadWorkspaces(); else reload();
    } catch (err) { toast(err.message, 'error'); setRemoving(null); }
  };

  return (
    <>
      <PageHeader title="Team" subtitle="Who is in this workspace and what they can do." />
      {loading && !data && <Spinner />}
      <ErrorBox error={error} retry={reload} />

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
        <Card className="overflow-hidden">
          <ul className="divide-y divide-slate-100">
            {data?.members.map((m) => (
              <li key={m.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                <Avatar name={m.name} size="lg" />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{m.name}{m.id === user.id && <span className="ml-2 text-xs font-normal text-slate-400">(you)</span>}</p>
                  <p className="truncate text-xs text-slate-500">{m.email} · {m.open_tasks} open task{Number(m.open_tasks) === 1 ? '' : 's'}</p>
                </div>
                {admin ? (
                  <select className="!w-auto !py-1.5 text-sm" value={m.role} onChange={(e) => changeRole(m, e.target.value)} aria-label={`Role for ${m.name}`}>
                    {ROLES.map((r) => <option key={r.key} value={r.key}>{r.label}</option>)}
                  </select>
                ) : (
                  <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold capitalize text-slate-600">{m.role}</span>
                )}
                {(admin || m.id === user.id) && (
                  <Button size="sm" variant="ghost" className="!text-rose-600" onClick={() => setRemoving(m)}>{m.id === user.id ? 'Leave' : 'Remove'}</Button>
                )}
              </li>
            ))}
          </ul>
        </Card>

        {admin && invites.data?.invitations.length > 0 && (
          <Card className="overflow-hidden">
            <h2 className="border-b border-slate-100 px-4 py-3 font-semibold">Pending invitations</h2>
            <ul className="divide-y divide-slate-100">
              {invites.data.invitations.map((inv) => (
                <li key={inv.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{inv.email}</p>
                    <p className="text-xs text-slate-500">
                      <span className="capitalize">{inv.role}</span> · sent {timeAgo(inv.sent_at)}{inv.inviter_name ? ` by ${inv.inviter_name}` : ''} ·{' '}
                      {inv.expired ? <span className="font-semibold text-rose-600">expired</span> : <>expires {new Date(inv.expires_at.replace(' ', 'T') + 'Z').toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</>}
                    </p>
                  </div>
                  <Button size="sm" variant="secondary" onClick={() => resend(inv)}>Resend</Button>
                  <Button size="sm" variant="ghost" className="!text-rose-600" onClick={() => revoke(inv)}>Cancel</Button>
                </li>
              ))}
            </ul>
          </Card>
        )}
        </div>

        <div className="space-y-6">
          {admin && (
            <Card className="p-5">
              <h2 className="mb-1 font-semibold">Invite a teammate</h2>
              <p className="mb-4 text-xs text-slate-500">They get an email with a link to join. It works for new and existing users, and expires in 7 days.</p>
              <form onSubmit={invite} className="space-y-3">
                <Field label="Email" error={fieldErr.email}><input type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="teammate@example.com" /></Field>
                <Field label="Role"><select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>{ROLES.map((r) => <option key={r.key} value={r.key}>{r.label}</option>)}</select></Field>
                <Button type="submit" className="w-full" disabled={sending}>{sending ? 'Sending…' : 'Send invitation'}</Button>
              </form>
              {devLink && (
                <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                  <p className="font-semibold">Development mode: no email was sent</p>
                  <p className="mt-1">Share this link with {devLink.email}:</p>
                  <p className="mt-1.5 break-all rounded bg-white px-2 py-1.5 font-mono text-[11px]">{devLink.url}</p>
                  <button type="button" onClick={() => copy(devLink.url)} className="mt-2 font-semibold underline">Copy link</button>
                </div>
              )}
            </Card>
          )}
          <Card className="p-5 text-sm text-slate-600">
            <h2 className="mb-2 font-semibold text-slate-800">Roles</h2>
            <p><b>Admin</b>: workspace settings, members and roles.</p>
            <p className="mt-2"><b>Manager</b>: creates projects, assigns tasks and deadlines.</p>
            <p className="mt-2"><b>Member</b>: views work, updates status of their tasks, comments.</p>
          </Card>
        </div>
      </div>

      <ConfirmModal open={!!removing} onClose={() => setRemoving(null)} title={removing?.id === user.id ? 'Leave workspace?' : 'Remove member?'}
        message={removing?.id === user.id ? 'You will lose access to this workspace.' : `${removing?.name} will lose access and their tasks will become unassigned.`}
        confirmLabel={removing?.id === user.id ? 'Leave' : 'Remove'} onConfirm={remove} />
    </>
  );
}
