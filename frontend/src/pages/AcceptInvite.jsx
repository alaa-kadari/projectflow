import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../api';
import { useAuth } from '../context/AuthContext';
import { Button, Spinner, useToast } from '../components/ui';
import { AuthShell } from './Login';

const REASONS = {
  expired: 'This invitation has expired. Ask the workspace admin to send you a new one.',
  used: 'This invitation has already been used.',
  invalid: 'This invitation link is invalid or was cancelled.',
};

export default function AcceptInvite() {
  const [params] = useSearchParams();
  const token = params.get('token') || '';
  const { user, booting, logout, reloadWorkspaces, refreshUser } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [invite, setInvite] = useState(null); // null = loading
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!token) { setInvite({ valid: false, reason: 'invalid' }); return; }
    api.invitePreview(token).then(setInvite).catch((e) => { setInvite({ valid: false, reason: 'invalid' }); setError(e.message); });
  }, [token]);

  const accept = async () => {
    setBusy(true);
    setError('');
    try {
      const { workspace } = await api.acceptInvite(token);
      await reloadWorkspaces(workspace.id);
      await refreshUser();
      toast(`You joined ${workspace.name}`);
      navigate('/', { replace: true });
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  };

  if (booting || invite === null) return <AuthShell title="Invitation" subtitle="Checking your invitation…"><Spinner /></AuthShell>;

  if (!invite.valid) {
    return (
      <AuthShell title="Invitation unavailable" subtitle="" footer={<Link to={user ? '/' : '/login'} className="font-semibold text-brand-600">{user ? 'Go to the app' : 'Go to sign in'}</Link>}>
        <div className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700" role="alert">{REASONS[invite.reason] || REASONS.invalid}</div>
      </AuthShell>
    );
  }

  const q = new URLSearchParams({ invite: token, email: invite.email }).toString();
  const mine = user && user.email.toLowerCase() === invite.email;

  return (
    <AuthShell title={`Join ${invite.workspace_name}`} subtitle={`${invite.inviter_name || 'An admin'} invited you as a ${invite.role}.`}>
      {error && <div className="mb-4 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700" role="alert">{error}</div>}
      <div className="mb-5 rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-600">Invitation for <b>{invite.email}</b></div>

      {mine && <Button className="w-full" onClick={accept} disabled={busy}>{busy ? 'Joining…' : `Join ${invite.workspace_name}`}</Button>}

      {user && !mine && (
        <div className="space-y-3">
          <p className="text-sm text-slate-600">You are signed in as <b>{user.email}</b>, but this invitation was sent to <b>{invite.email}</b>.</p>
          <Button className="w-full" variant="secondary" onClick={logout}>Sign out and continue</Button>
        </div>
      )}

      {!user && (
        <div className="space-y-3">
          {invite.account_exists ? (
            <>
              <Link to={`/login?${q}`}><Button className="w-full">Sign in to accept</Button></Link>
              <p className="text-center text-xs text-slate-500">Use the account for {invite.email}.</p>
            </>
          ) : (
            <>
              <Link to={`/register?${q}`}><Button className="w-full">Create account and join</Button></Link>
              <p className="text-center text-sm text-slate-500">Already have an account? <Link to={`/login?${q}`} className="font-semibold text-brand-600">Sign in</Link></p>
            </>
          )}
        </div>
      )}
    </AuthShell>
  );
}
