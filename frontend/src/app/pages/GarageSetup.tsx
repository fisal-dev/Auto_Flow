import { useState, type FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api } from '../lib/api';
import { useAction, useLoad } from '../lib/hooks';
import { useSession } from '../lib/session';
import { PARTS } from '../lib/parts';
import type { Category, Garage, StaffMember, VehicleKind } from '../lib/types';
import { Confirm, ErrorNote, Field, Loading, Page } from '../ui';

export default function GarageSetup() {
  const { garageId } = useParams();
  return garageId ? <Edit garageId={garageId} /> : <Page title="Add your garage"><GarageForm /></Page>;
}

function Edit({ garageId }: { garageId: string }) {
  const { data, error, reload } = useLoad(() => api<{ garage: Garage }>(`/garages/${garageId}/manage`), garageId);
  return (
    <Page title={data?.garage.name ?? 'Garage details'} over={data ? 'Garage details' : undefined}>
      <ErrorNote retry={() => void reload()}>{error}</ErrorNote>
      {!data && !error && <Loading />}
      {data && <><GarageForm key={data.garage.nextName} garage={data.garage} onSaved={reload} /><Staff garageId={garageId} /></>}
    </Page>
  );
}

interface Row { key: string; name: string; price: string; category: Category }
const emptyRow = (): Row => ({ key: crypto.randomUUID(), name: '', price: '', category: 'other' });

function GarageForm({ garage, onSaved }: { garage?: Garage; onSaved?: () => Promise<void> }) {
  const navigate = useNavigate();
  const { refresh, user } = useSession();
  const locked = !!user?.demo;
  const [form, setForm] = useState({ name: garage?.nextName || (garage?.name ?? ''), area: garage?.area ?? '', address: garage?.address ?? '', phone: garage?.phone ?? '' });
  const [kinds, setKinds] = useState<VehicleKind[]>(garage?.vehicleKinds ?? ['car']);
  const [rows, setRows] = useState<Row[]>(() => garage?.services.map((s) => ({ key: s.id, name: s.name, price: String(s.pricePaise / 100), category: s.category ?? 'other' })) ?? [emptyRow()]);
  const [saved, setSaved] = useState(false);
  const { busy, error, run } = useAction();

  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => { setForm((f) => ({ ...f, [key]: e.target.value })); setSaved(false); };
  const edit = (key: string, patch: Partial<Row>) => { setRows((r) => r.map((row) => (row.key === key ? { ...row, ...patch } : row))); setSaved(false); };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const services = rows.filter((r) => r.name.trim()).map((r) => ({ name: r.name.trim(), pricePaise: Math.round(Number(r.price) * 100), category: r.category }));
    void run(async () => {
      if (!kinds.length) throw new Error('Choose cars, bikes or both');
      const body = { ...form, vehicleKinds: kinds, services };
      await api(garage ? `/garages/${garage.id}` : '/garages', { method: garage ? 'PATCH' : 'POST', body });
      await refresh();
      if (garage) {
        await onSaved?.();
        setSaved(true);
      }
      else navigate('/desk');
    });
  };

  return (
    <form onSubmit={submit}>
      <fieldset disabled={locked} className="grid min-w-0 grid-cols-1 items-start gap-4 lg:grid-cols-[400px_minmax(0,1fr)] lg:gap-6">
      <div className="card flex flex-col gap-4 p-5">
      <h2>About the garage</h2>
      <Field label="Garage name" required maxLength={60} value={form.name} onChange={set('name')} />
      {garage?.nextName && <p className="-mt-2 text-sm text-warn">“{garage.nextName}” is waiting for approval. Customers see “{garage.name}” until then.</p>}
      {/* The demo garages name no place, so there is nothing to show here. */}
      {!locked && <>
        <Field label="Area" required maxLength={60} value={form.area} onChange={set('area')} />
        <Field label="Address" required maxLength={200} value={form.address} onChange={set('address')} />
        <Field label="Phone" required type="tel" inputMode="tel" maxLength={16} value={form.phone} onChange={set('phone')} />
      </>}
      <fieldset className="flex gap-6">
        <legend className="mb-2 text-sm text-ink2">Works on</legend>
        {(['car', 'bike'] as const).map((k) => (
          <label key={k} className="flex min-h-11 items-center gap-2">
            <input type="checkbox" className="size-5 accent-[var(--hot)]" checked={kinds.includes(k)} onChange={(e) => { setKinds(e.target.checked ? [...kinds, k] : kinds.filter((x) => x !== k)); setSaved(false); }} />
            {k === 'car' ? 'Cars' : 'Bikes'}
          </label>
        ))}
      </fieldset>
      </div>
      <div className="card flex min-w-0 flex-col gap-3 p-5">
        <h2>Services and prices</h2>
        <p className="text-[15px] text-ink2">The part decides where a service shows up on the car people tap.</p>
        {rows.map((r) => (
          <div key={r.key} className="grid grid-cols-[minmax(0,1fr)_7rem] items-center gap-2 border-b border-line pb-3 sm:grid-cols-[minmax(0,1fr)_9rem_7rem_auto]">
            <select className="input sm:order-2" aria-label="Part of the vehicle" value={r.category} onChange={(e) => edit(r.key, { category: e.target.value as Category })}>
              {PARTS.map((p) => <option key={p.id} value={p.id}>{p.chip}</option>)}
              <option value="other">Other</option>
            </select>
            <input className="input order-first col-span-2 sm:order-1 sm:col-span-1" aria-label="Service name" placeholder="Oil change" maxLength={60} value={r.name} onChange={(e) => edit(r.key, { name: e.target.value })} />
            <input className="input sm:order-3" aria-label="Price in rupees" placeholder="₹" type="number" inputMode="numeric" min={1} max={100000} required={!!r.name.trim()} value={r.price} onChange={(e) => edit(r.key, { price: e.target.value })} />
            <button type="button" className="btn-text col-span-2 -my-1 justify-self-end px-2 sm:order-4 sm:col-span-1" aria-label={`Remove ${r.name || 'this service'}`} onClick={() => { setRows(rows.filter((x) => x.key !== r.key)); setSaved(false); }}>Remove</button>
          </div>
        ))}
        {rows.length < 30 && <button type="button" className="btn-text self-start" onClick={() => setRows([...rows, emptyRow()])}>Add a service</button>}
        <ErrorNote>{error}</ErrorNote>
        {locked ? <p className="text-[15px] text-ink2">The demo garages stay as they are. Create an account to add your own.</p>
          : <button className="btn-primary sm:self-start sm:px-10" disabled={busy}>{saved ? 'Saved' : garage?.status === 'rejected' ? 'Save and send again' : garage ? 'Save changes' : 'Send for approval'}</button>}
      </div>
      </fieldset>
    </form>
  );
}

function Staff({ garageId }: { garageId: string }) {
  const { data, error, reload } = useLoad(() => api<{ staff: StaffMember[] }>(`/garages/${garageId}/staff`), garageId);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [removing, setRemoving] = useState<StaffMember | null>(null);
  const { busy, error: actionError, run } = useAction();
  const { user } = useSession();
  const add = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      await api(`/garages/${garageId}/staff`, { body: { name, email } });
      setName('');
      setEmail('');
      await reload();
    });
  };
  return (
    <div className="card flex flex-col gap-4 p-5">
      <div><h2>People at the desk</h2><p className="text-[15px] text-ink2">Managers can run the desk. Only you can change the garage.</p></div>
      <ErrorNote retry={() => void reload()}>{error}</ErrorNote>
      {data?.staff.map((s) => (
        <div key={s.id} className="flex items-center justify-between gap-3">
          <span className="min-w-0"><span className="block truncate font-semibold">{s.name}</span><span className="block truncate text-sm text-ink2">{user?.demo ? s.role === 'owner' ? 'Owner' : 'Manager' : `${s.email}, ${s.role}`}</span></span>
          {s.role === 'manager' && !user?.demo && <button type="button" className="btn-text" disabled={busy} onClick={() => setRemoving(s)}>Remove</button>}
        </div>
      ))}
      {!user?.demo && <form onSubmit={add} className="grid grid-cols-1 items-end gap-3 border-t border-line pt-4 sm:grid-cols-[1fr_1fr_auto]">
        <Field label="Manager name" required maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
        <Field label="Manager email" required type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        <button className="btn-quiet" disabled={busy}>Add manager</button>
        <div className="sm:col-span-3"><ErrorNote>{actionError}</ErrorNote></div>
      </form>}
      <Confirm open={!!removing} title="Remove this manager?" note="They will no longer see this garage's desk." action="Remove manager" onClose={() => setRemoving(null)}
        onConfirm={() => { const id = removing?.id; void run(async () => { await api(`/garages/${garageId}/staff/${id}`, { method: 'DELETE' }); await reload(); }); }} />
    </div>
  );
}
