import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { Button, Field } from '../components/ui';
import { AuthShell } from './Login';

export default function Register() {
  const { register } = useAuth();
  const [params] = useSearchParams();
  const invite = params.get('invite');
  const [form, setForm] = useState({ name: '', email: params.get('email') || '', password: '' });
  const [error, setError] = useState('');
  const [fields, setFields] = useState({});
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    setFields({});
    setBusy(true);
    try {
      await register(invite ? { ...form, invite_token: invite } : form);
    } catch (err) {
      setError(err.message);
      setFields(err.fields || {});
      setBusy(false);
    }
  };
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  return (
    <AuthShell title="Create your account" subtitle={invite ? 'Create your account to join the workspace you were invited to.' : 'You will get your own workspace to start with.'} footer={<>Already registered? <Link to={invite ? `/login?${params.toString()}` : '/login'} className="font-semibold text-brand-600">Sign in</Link></>}>
      <form onSubmit={submit} className="space-y-4">
        {error && <div className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700" role="alert">{error}</div>}
        <Field label="Full name" error={fields.name}><input required autoFocus autoComplete="name" value={form.name} onChange={set('name')} /></Field>
        <Field label="Email" error={fields.email}><input type="email" required autoComplete="email" value={form.email} onChange={set('email')} readOnly={!!(invite && params.get('email'))} /></Field>
        <Field label="Password" error={fields.password} hint="At least 8 characters"><input type="password" required minLength={8} autoComplete="new-password" value={form.password} onChange={set('password')} /></Field>
        <Button type="submit" disabled={busy} className="w-full">{busy ? 'Creating…' : 'Create account'}</Button>
      </form>
    </AuthShell>
  );
}
