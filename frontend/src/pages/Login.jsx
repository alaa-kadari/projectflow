import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { Button, Field } from '../components/ui';

export function AuthShell({ title, subtitle, children, footer }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-brand-50 via-white to-slate-100 p-4">
      <div className="w-full max-w-md">
        <div className="mb-6 flex items-center justify-center gap-2.5">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-600 font-bold text-white">PF</span>
          <span className="text-2xl font-bold tracking-tight">ProjectFlow</span>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-7 shadow-lg">
          <h1 className="text-xl font-bold">{title}</h1>
          <p className="mb-5 mt-1 text-sm text-slate-500">{subtitle}</p>
          {children}
        </div>
        <p className="mt-4 text-center text-sm text-slate-500">{footer}</p>
      </div>
    </div>
  );
}

export default function Login() {
  const { login } = useAuth();
  const [params] = useSearchParams();
  const invite = params.get('invite');
  const [form, setForm] = useState({ email: params.get('email') || '', password: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await login(form);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <AuthShell title="Welcome back" subtitle={invite ? 'Sign in to accept your invitation.' : 'Sign in to your workspace.'} footer={<>New here? <Link to={invite ? `/register?${params.toString()}` : '/register'} className="font-semibold text-brand-600">Create an account</Link></>}>
      <form onSubmit={submit} className="space-y-4">
        {error && <div className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700" role="alert">{error}</div>}
        <Field label="Email"><input type="email" required autoFocus autoComplete="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></Field>
        <Field label="Password"><input type="password" required autoComplete="current-password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} /></Field>
        <div className="-mt-2 text-right"><Link to="/forgot-password" className="text-xs font-semibold text-brand-600 hover:underline">Forgot password?</Link></div>
        <Button type="submit" disabled={busy} className="w-full">{busy ? 'Signing in…' : 'Sign in'}</Button>
      </form>
      <p className="mt-4 rounded-lg bg-slate-50 p-3 text-xs text-slate-500">Demo: <b>alex@projectflow.test</b> / <b>password123</b> (after running the seed script)</p>
    </AuthShell>
  );
}
