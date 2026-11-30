import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../api';
import { useAuth } from '../context/AuthContext';
import { Spinner } from '../components/ui';
import { AuthShell } from './Login';

export default function VerifyEmail() {
  const [params] = useSearchParams();
  const token = params.get('token') || '';
  const { user, refreshUser } = useAuth();
  const [state, setState] = useState({ status: 'working', message: '' });
  const ran = useRef(false); // tokens are single-use, so make sure we only submit once (StrictMode runs effects twice in dev)

  useEffect(() => {
    if (ran.current) return;
    ran.current = true;
    if (!token) { setState({ status: 'error', message: 'This confirmation link is incomplete.' }); return; }
    api.verifyEmail(token)
      .then(async (r) => { setState({ status: 'ok', message: r.message }); await refreshUser(); })
      .catch((e) => setState({ status: 'error', message: e.message }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  return (
    <AuthShell title="Email confirmation" subtitle="One moment while we check your link.">
      {state.status === 'working' && <Spinner className="my-6" />}
      {state.status === 'ok' && (
        <div className="space-y-4 text-sm" role="status">
          <div className="rounded-lg bg-emerald-50 px-3 py-3 text-emerald-800">✓ {state.message}</div>
          <Link to={user ? '/' : '/login'} className="inline-block rounded-lg bg-brand-600 px-4 py-2 font-medium text-white hover:bg-brand-700">{user ? 'Go to ProjectFlow' : 'Sign in'}</Link>
        </div>
      )}
      {state.status === 'error' && (
        <div className="space-y-4 text-sm">
          <div className="rounded-lg bg-rose-50 px-3 py-3 text-rose-700" role="alert">{state.message}</div>
          <Link to={user ? '/' : '/login'} className="inline-block font-semibold text-brand-600">{user ? 'Back to the app, then use "Resend email" →' : 'Sign in to request a new link →'}</Link>
        </div>
      )}
    </AuthShell>
  );
}
