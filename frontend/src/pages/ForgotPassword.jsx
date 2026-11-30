import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import { Button, Field } from '../components/ui';
import { AuthShell } from './Login';

export default function ForgotPassword() {
  const [email, setEmail] = useState('');
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await api.forgotPassword(email);
      setDone(true);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell
      title="Forgot your password?"
      subtitle="Enter your email and we will send you a link to choose a new one."
      footer={<Link to="/login" className="font-semibold text-brand-600">← Back to sign in</Link>}
    >
      {done ? (
        <div className="space-y-3 text-sm text-slate-600" role="status">
          <div className="rounded-lg bg-emerald-50 px-3 py-3 text-emerald-800">
            If an account exists for <b>{email}</b>, a reset link is on its way. It expires in 1 hour.
          </div>
          <p>Nothing arrived? Check your spam folder, or wait a minute and <button className="font-semibold text-brand-600 underline" onClick={() => setDone(false)}>try again</button>.</p>
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          {error && <div className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700" role="alert">{error}</div>}
          <Field label="Email"><input type="email" required autoFocus autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
          <Button type="submit" disabled={busy} className="w-full">{busy ? 'Sending…' : 'Send reset link'}</Button>
        </form>
      )}
    </AuthShell>
  );
}
