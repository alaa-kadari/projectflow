import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../api';
import { Button, Field, Spinner, useToast } from '../components/ui';
import { AuthShell } from './Login';

export default function ResetPassword() {
  const [params] = useSearchParams();
  const token = params.get('token') || '';
  const nav = useNavigate();
  const toast = useToast();
  const [state, setState] = useState('checking'); // checking | ready | invalid
  const [form, setForm] = useState({ password: '', confirm: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!token) { setState('invalid'); return; }
    api.resetCheck(token).then((r) => setState(r.valid ? 'ready' : 'invalid')).catch(() => setState('invalid'));
  }, [token]);

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    if (form.password !== form.confirm) { setError('The two passwords do not match.'); return; }
    setBusy(true);
    try {
      await api.resetPassword(token, form.password);
      toast('Password updated. Please sign in.');
      nav('/login', { replace: true });
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <AuthShell title="Choose a new password" subtitle="Pick something at least 8 characters long." footer={<Link to="/login" className="font-semibold text-brand-600">← Back to sign in</Link>}>
      {state === 'checking' && <Spinner className="my-6" />}
      {state === 'invalid' && (
        <div className="space-y-3 text-sm">
          <div className="rounded-lg bg-rose-50 px-3 py-3 text-rose-700" role="alert">This reset link is invalid or has expired. Links work once and last 1 hour.</div>
          <Link to="/forgot-password" className="inline-block font-semibold text-brand-600">Request a new link →</Link>
        </div>
      )}
      {state === 'ready' && (
        <form onSubmit={submit} className="space-y-4">
          {error && <div className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700" role="alert">{error}</div>}
          <Field label="New password"><input type="password" required minLength={8} autoFocus autoComplete="new-password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} /></Field>
          <Field label="Confirm new password"><input type="password" required minLength={8} autoComplete="new-password" value={form.confirm} onChange={(e) => setForm({ ...form, confirm: e.target.value })} /></Field>
          <Button type="submit" disabled={busy} className="w-full">{busy ? 'Saving…' : 'Update password'}</Button>
        </form>
      )}
    </AuthShell>
  );
}
