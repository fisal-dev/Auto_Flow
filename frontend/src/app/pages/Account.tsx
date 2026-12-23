import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api';
import { day, daysUntil } from '../lib/format';
import { useAction, useLoad } from '../lib/hooks';
import { useSession } from '../lib/session';
import type { User, Vehicle } from '../lib/types';
import { side } from '../art';
import { Confirm, ErrorNote, Field, Page, Plate } from '../ui';

function Details({ user }: { user: User }) {
  const { refresh } = useSession();
  const [name, setName] = useState(user.name);
  const [phone, setPhone] = useState(user.phone);
  const [saved, setSaved] = useState(false);
  const { busy, error, run } = useAction();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      await api('/auth/me', { method: 'PATCH', body: { name, ...(phone && { phone }) } });
      await refresh();
      setSaved(true);
    });
  };
  return (
    <form onSubmit={submit} className="card flex flex-col gap-4 p-5">
      <h2>Your details</h2>
      <Field label="Name" required maxLength={60} value={name} onChange={(e) => { setName(e.target.value); setSaved(false); }} />
      <Field label="Phone" type="tel" inputMode="tel" maxLength={16} value={phone} onChange={(e) => { setPhone(e.target.value); setSaved(false); }} />
      <p className="text-sm text-ink2">{user.email}</p>
      <ErrorNote>{error}</ErrorNote>
      <button className="btn-quiet" disabled={busy}>{saved ? 'Saved' : 'Save details'}</button>
    </form>
  );
}

function Password() {
  const [current, setCurrent] = useState('');
  const [password, setPassword] = useState('');
  const [saved, setSaved] = useState(false);
  const [open, setOpen] = useState(false);
  const { busy, error, run } = useAction();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      await api('/auth/password', { method: 'PUT', body: { current, password } });
      setCurrent('');
      setPassword('');
      setSaved(true);
      setOpen(false);
    });
  };
  if (!open) {
    return (
      <div className="card flex flex-wrap items-center justify-between gap-3 p-5">
        <div><h2>Password</h2>{saved && <p role="status" className="text-[15px] text-ok">Changed. Other devices are signed out.</p>}</div>
        <button type="button" className="btn-quiet" onClick={() => { setOpen(true); setSaved(false); }}>Change</button>
      </div>
    );
  }
  return (
    <form onSubmit={submit} className="card flex flex-col gap-4 p-5">
      <h2>Password</h2>
      <Field label="Current password" required type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} />
      <Field label="New password, at least 8 characters" required type="password" minLength={8} maxLength={72} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
      <ErrorNote>{error}</ErrorNote>
      <div className="flex flex-wrap gap-2">
        <button className="btn-primary" disabled={busy}>Change password</button>
        <button type="button" className="btn-text" onClick={() => setOpen(false)}>Cancel</button>
      </div>
    </form>
  );
}

function Vehicles() {
  const { data, error, reload } = useLoad(() => api<{ vehicles: Vehicle[] }>('/vehicles'), 'vehicles');
  const [removing, setRemoving] = useState<Vehicle | null>(null);
  const action = useAction();
  return (
    <section aria-label="Vehicles" className="flex flex-col gap-4">
      <div className="flex min-h-11 items-center justify-between gap-3"><h2>Vehicles</h2><Link className="btn-text" to="/garages">Book a service</Link></div>
      <ErrorNote retry={() => void reload()}>{error}</ErrorNote>
      <ErrorNote>{action.error}</ErrorNote>
      {data?.vehicles.length === 0 && <p className="card p-5 text-[15px] text-ink2">No vehicles yet. You add one when you book.</p>}
      {data?.vehicles.map((v) => (
        <div key={v.id} className="card flex flex-col gap-2 p-5">
          <div className="stage-glow -mx-5 -mt-5 mb-2 flex h-36 items-end justify-center rounded-t-[22px] bg-hero px-6 pb-4"><span aria-hidden="true" className="h-full w-64 bg-contain bg-bottom bg-no-repeat" style={{ backgroundImage: `url(${side(v.type)})` }} /></div>
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
            <Plate value={v.plate} />
            <button type="button" className="btn-text -mr-4" disabled={action.busy} onClick={() => setRemoving(v)}>Remove</button>
          </div>
          {v.nextServiceDue && (
            <p className={`text-sm ${daysUntil(v.nextServiceDue) <= 30 ? 'font-semibold text-warn' : 'text-ink2'}`}>Next service due {day(v.nextServiceDue)}</p>
          )}
          {!!v.history?.length && <Link className="btn-quiet mt-1 self-start" to={`/bookings?vehicle=${v.plate}#history`}>See service history</Link>}
        </div>
      ))}
      <Confirm open={!!removing} title="Remove this vehicle?" note="Garages keep their record of past jobs." action="Remove vehicle" onClose={() => setRemoving(null)}
        onConfirm={() => { const id = removing?.id; void action.run(async () => { await api(`/vehicles/${id}`, { method: 'DELETE' }); await reload(); }); }} />
    </section>
  );
}

export default function Account() {
  const { user, garages, signOut } = useSession();
  if (!user) return null;
  return (
    <Page title="Account">
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_400px]">
        <Vehicles />
        <div className="flex flex-col gap-4">
          {user.demo ? (
            <div className="card flex flex-col gap-3 p-5">
              <h2>{user.name}</h2>
              <p className="text-[15px] text-ink2">Everyone trying the demo shares this account, so its details and password stay as they are.</p>
            </div>
          ) : <><Details user={user} /><Password /></>}
          <div className="card flex flex-col gap-3 p-5">
            <h2>Garages</h2>
            {garages.filter((g) => g.role === 'owner').map((g) => <Link key={g.id} className="btn-quiet justify-between" to={`/garage/${g.id}`}>{g.name}<span className="text-sm font-normal text-ink2">Details</span></Link>)}
            {!user.demo && <Link className="btn-quiet" to="/garage/new">Add a garage</Link>}
            {user.isAdmin && <Link className="btn-quiet" to="/admin">Approve garages</Link>}
            {user.demo && !garages.length && <p className="text-[15px] text-ink2">Switch to garage owner to see the other side.</p>}
          </div>
          <button type="button" className="btn-text self-start" onClick={() => void signOut()}>Sign out</button>
        </div>
      </div>
    </Page>
  );
}
