import { useRef, useState, type FormEvent } from 'react';
import { Navigate, useSearchParams } from 'react-router-dom';
import { api, ApiError } from '../lib/api';
import { useAction } from '../lib/hooks';
import { useSession } from '../lib/session';
import { ErrorNote, Field, Page } from '../ui';
import { DEMO_HOME, DemoCard } from '../ui/demo';

type Mode = 'in' | 'up' | 'forgot' | 'reset';
const TITLE: Record<Mode, string> = { in: 'Sign in', up: 'Create account', forgot: 'Forgot password', reset: 'Set a new password' };
const BUTTON: Record<Mode, string> = { in: 'Sign in', up: 'Create account', forgot: 'Email me a code', reset: 'Change password' };

// Only a path on this site: "next" comes from the address bar.
const safeNext = (next: string | null) => (next && /^\/(?![/\\])/.test(next) ? next : '/garages');

export default function SignIn() {
  const { user, signIn } = useSession();
  const [params] = useSearchParams();
  const [mode, setMode] = useState<Mode>(() => (params.get('mode') === 'up' ? 'up' : 'in'));
  const [form, setForm] = useState({ name: '', email: '', phone: '', password: '', code: '' });
  const [note, setNote] = useState('');
  // What the server answered last: 404 is no such account, 409 is an email already in use.
  const [status, setStatus] = useState(0);
  const { busy, error, run, clear } = useAction();
  // Set when a demo button is used, so each role lands on its own screen.
  const demoHome = useRef('');

  if (user) return <Navigate to={demoHome.current || safeNext(params.get('next'))} replace />;

  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [key]: e.target.value }));
  const go = (to: Mode) => { setMode(to); setNote(''); setStatus(0); clear(); if (to === 'forgot') setForm((f) => ({ ...f, password: '', code: '' })); };

  const sendCode = async () => {
    const sent = await api<{ message: string }>('/auth/forgot', { body: { email: form.email } });
    setMode('reset');
    setNote(sent.message);
  };
  const attempt = (action: () => Promise<void>) => {
    setStatus(0);
    setNote('');
    void run(() => action().catch((err: unknown) => {
      if (err instanceof ApiError) setStatus(err.status);
      throw err;
    }));
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const { name, email, phone, password, code } = form;
    attempt(async () => {
      if (mode === 'forgot') {
        await sendCode();
      } else if (mode === 'reset') {
        const done = await api<{ message: string }>('/auth/reset', { body: { email, code, password } });
        setMode('in');
        setNote(done.message);
        setForm((f) => ({ ...f, password: '', code: '' }));
      } else {
        const result = await api<{ token: string }>(mode === 'up' ? '/auth/register' : '/auth/login', { body: mode === 'up' ? { name, email, phone, password } : { email, password } });
        await signIn(result.token);
      }
    });
  };

  return (
    <Page title={TITLE[mode]} narrow>
      {note && <p role="status" className="card px-4 py-3 text-[15px]">{note}</p>}
      <form onSubmit={submit} className="card flex flex-col gap-4 p-5">
        {mode === 'up' && <Field label="Name" required maxLength={60} autoComplete="name" value={form.name} onChange={set('name')} />}
        <Field label="Email" required type="email" autoComplete="email" value={form.email} onChange={set('email')} />
        {mode === 'up' && <Field label="Phone, so the garage can call you" required type="tel" inputMode="tel" autoComplete="tel" maxLength={16} value={form.phone} onChange={set('phone')} />}
        {mode === 'reset' && <Field label="6-digit code from the email" required inputMode="numeric" autoComplete="one-time-code" pattern="\d{6}" maxLength={6} value={form.code} onChange={set('code')} />}
        {mode !== 'forgot' && (
          <Field label={mode === 'in' ? 'Password' : 'Password, at least 8 characters'} required type="password" minLength={mode === 'in' ? undefined : 8} maxLength={72}
            autoComplete={mode === 'in' ? 'current-password' : 'new-password'} value={form.password} onChange={set('password')} />
        )}
        <ErrorNote>{error}</ErrorNote>
        {error && status === 404 && mode !== 'up' && <button type="button" className="btn-quiet" onClick={() => go('up')}>Create an account with this email</button>}
        {error && status === 409 && <button type="button" className="btn-quiet" onClick={() => go('in')}>Sign in with this email</button>}
        <button className="btn-primary" disabled={busy}>{busy ? 'Please wait' : BUTTON[mode]}</button>
      </form>
      <div className="flex flex-wrap justify-center gap-2">
        {mode === 'in' && <><button type="button" className="btn-text" onClick={() => go('up')}>Create account</button><button type="button" className="btn-text" onClick={() => go('forgot')}>Forgot password</button></>}
        {mode === 'reset' && <button type="button" className="btn-text" disabled={busy || !form.email} onClick={() => attempt(sendCode)}>Send a new code</button>}
        {mode !== 'in' && <button type="button" className="btn-text" onClick={() => go('in')}>Back to sign in</button>}
      </div>
      {mode === 'in' && <DemoCard before={(role) => { demoHome.current = role === 'customer' && params.get('next') ? safeNext(params.get('next')) : DEMO_HOME[role]; }} />}
    </Page>
  );
}
