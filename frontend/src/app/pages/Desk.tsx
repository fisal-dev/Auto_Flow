import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api';
import { rupees, STATUS, when } from '../lib/format';
import { useAction, useLoad } from '../lib/hooks';
import { useSession } from '../lib/session';
import type { Garage, GarageJob, JobAction, JobStatus, Membership, VehicleType } from '../lib/types';
import { Dialog, Empty, ErrorNote, Field, Loading, Page, Plate, Segmented } from '../ui';
import { ExtraForm } from '../ui/extra-form';
import { ServicePicker } from '../ui/services';
import { TYPE_OPTIONS } from './BookingSheet';

const COLUMNS = ['requested', 'accepted', 'in_progress', 'done'] as const;
const NEXT: Partial<Record<JobStatus, { action: JobAction; label: string }>> = {
  requested: { action: 'accept', label: 'Accept request' },
  accepted: { action: 'start', label: 'Start work' },
  in_progress: { action: 'finish', label: 'Mark as done' },
  done: { action: 'cash-paid', label: 'Record cash payment' },
};
const EMPTY: Record<(typeof COLUMNS)[number], string> = { requested: 'No new requests', accepted: 'Nobody booked in', in_progress: 'Nothing being worked on', done: 'Nothing finished today' };
const REASONS = ['Fully booked that day', 'We don’t do this service right now', 'Closed that day'];
const isToday = (iso: string) => new Date(iso).toDateString() === new Date().toDateString();

export default function Desk() {
  const { garages } = useSession();
  const [chosen, setChosen] = useState('');
  const garage = garages.find((g) => g.id === chosen) ?? garages[0];
  if (!garage) {
    return (
      <Page title="Garage desk" narrow>
        <Empty title="No garage yet" note="Add your garage to start taking bookings."><Link className="btn-primary" to="/garage/new">Add your garage</Link></Empty>
      </Page>
    );
  }
  const picker = garages.length > 1 && (
    <label className="label">Garage
      <select className="input" value={garage.id} onChange={(e) => setChosen(e.target.value)}>
        {garages.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
      </select>
    </label>
  );
  return <Board key={garage.id} garage={garage} picker={picker} />;
}

function Board({ garage, picker }: { garage: Membership; picker: React.ReactNode }) {
  const { data, error, reload } = useLoad(() => api<{ jobs: GarageJob[] }>(`/garages/${garage.id}/jobs`), garage.id, 10_000);
  const { busy, error: actionError, run } = useAction();
  const [dialog, setDialog] = useState<'link' | 'walkin' | null>(null);
  const [cancelling, setCancelling] = useState<GarageJob | null>(null);
  const [extraFor, setExtraFor] = useState<GarageJob | null>(null);
  const approved = garage.status === 'approved';

  const act = (id: string, action: JobAction, reason?: string) => void run(async () => {
    try {
      await api(`/garages/${garage.id}/jobs/${id}/${action}`, { method: 'POST', body: reason ? { reason } : undefined });
    } finally {
      await reload(); // also after "already moved on", so the card shows the truth
    }
  });

  const answer = (jobId: string, extraId: string, how: 'approve' | 'decline' | 'withdraw') => void run(async () => {
    try {
      await api(`/garages/${garage.id}/jobs/${jobId}/extras/${extraId}/${how}`, { method: 'POST' });
    } finally {
      await reload();
    }
  });

  const column = (status: (typeof COLUMNS)[number]) =>
    (data?.jobs ?? [])
      .filter((j) => (status === 'done' ? j.status === 'done' || (j.status === 'paid' && isToday(j.timeline.find((t) => t.kind === 'paid')?.at ?? j.scheduledFor)) : j.status === status))
      .sort((a, b) => a.scheduledFor.localeCompare(b.scheduledFor));

  return (
    <Page title="Today" over={garage.name} action={
      <div className="flex flex-wrap items-end gap-3">
        {picker}
        {garage.role === 'owner' && <Link className="btn-quiet" to={`/garage/${garage.id}`}>Garage details</Link>}
        {approved && <button type="button" className="btn-quiet" onClick={() => setDialog('link')}>Walk-in code</button>}
        {approved && <button type="button" className="btn-primary" onClick={() => setDialog('walkin')}>Add walk-in</button>}
      </div>
    }>
      {!approved && <ErrorNote>{garage.status === 'pending' ? 'Waiting for approval. Customers cannot see this garage yet.' : 'This garage was not approved.'}</ErrorNote>}
      <ErrorNote retry={() => void reload()}>{error}</ErrorNote>
      <ErrorNote>{actionError}</ErrorNote>
      {!data && !error && <Loading />}
      {approved && data && !data.jobs.some((j) => j.status !== 'paid' && j.status !== 'cancelled') && (
        <div className="card flex flex-wrap items-center justify-between gap-3 p-5">
          <p className="min-w-0 flex-1 basis-64"><span className="block font-semibold">No open jobs</span><span className="block text-[15px] text-ink2">New requests appear here on their own. For someone at the counter, add a walk-in or let them scan your code.</span></p>
          <button type="button" className="btn-quiet" onClick={() => setDialog('link')}>Show the code</button>
        </div>
      )}
      {data && (
        <div className="grid grid-cols-1 items-stretch gap-4 md:grid-cols-2 lg:min-h-[60vh] lg:grid-cols-4">
          {COLUMNS.map((status) => {
            const jobs = column(status);
            return (
              <section key={status} aria-label={STATUS[status].name} className="flex flex-col gap-3 rounded-[28px] bg-track p-3">
                <h2 className="flex justify-between px-2 pt-1 !text-[15px] !font-semibold !tracking-normal">{STATUS[status].name}<span className="text-ink2">{jobs.length}</span></h2>
                {jobs.length === 0 && <p className="px-2 pb-2 text-sm text-ink2">{EMPTY[status]}</p>}
                {jobs.map((job) => {
                  const next = job.status === status ? NEXT[status] : undefined;
                  const waiting = job.status === 'in_progress' && job.extras.some((e) => e.status === 'pending');
                  return (
                    <article key={job.id} className="rise flex flex-col gap-2 rounded-[20px] bg-card p-4">
                      <p className="flex items-center justify-between gap-2">
                        {job.vehicle ? <Plate value={job.vehicle.plate} /> : <span className="text-lg font-bold">Vehicle</span>}
                        {job.status === 'paid' && <span className="text-[13px] font-semibold text-ok">Paid</span>}
                      </p>
                      <p className="text-sm text-ink2">{job.service}, {rupees(job.totalPaise)}<br />{when(job.scheduledFor)}</p>
                      <p className="text-sm">{job.customer.name}{job.walkIn && ', walk-in'}{job.customer.phone && <> · <a className="font-semibold text-tint" href={`tel:${job.customer.phone}`}>{job.customer.phone}</a></>}</p>
                      {job.extras.length > 0 && (
                        <ul className="flex flex-col gap-2 border-t border-line pt-2">
                          {job.extras.map((e) => (
                            <li key={e.id} className="text-sm">
                              <span className="flex justify-between gap-2"><span className="min-w-0">{e.title}</span><span className="font-semibold">{rupees(e.pricePaise)}</span></span>
                              <span className={`font-semibold ${e.status === 'approved' ? 'text-ok' : e.status === 'declined' ? 'text-ink2' : 'text-warn'}`}>{e.status === 'approved' ? 'Approved' : e.status === 'declined' ? 'Declined' : 'Waiting for an answer'}</span>
                              {e.status === 'pending' && job.status === 'in_progress' && (
                                <span className="flex flex-wrap gap-x-4">
                                  {job.walkIn && <button type="button" className="btn-text h-10" disabled={busy} onClick={() => answer(job.id, e.id, 'approve')}>They said yes</button>}
                                  {job.walkIn && <button type="button" className="btn-text h-10" disabled={busy} onClick={() => answer(job.id, e.id, 'decline')}>They said no</button>}
                                  <button type="button" className="btn-text h-10" disabled={busy} onClick={() => answer(job.id, e.id, 'withdraw')}>Withdraw</button>
                                </span>
                              )}
                            </li>
                          ))}
                        </ul>
                      )}
                      {job.status === 'in_progress' && <button type="button" className="btn-quiet h-11" disabled={busy} onClick={() => setExtraFor(job)}>Add extra work</button>}
                      {next && <button type="button" className="btn-primary h-11" disabled={busy || waiting} onClick={() => act(job.id, next.action)}>{waiting ? 'Waiting for customer' : next.label}</button>}
                      {(job.status === 'requested' || job.status === 'accepted') && (
                        <button type="button" className="btn-text h-10" disabled={busy} onClick={() => setCancelling(job)}>{job.status === 'requested' ? 'Decline' : 'Cancel job'}</button>
                      )}
                    </article>
                  );
                })}
              </section>
            );
          })}
        </div>
      )}
      <Dialog open={!!cancelling} onClose={() => setCancelling(null)} title={cancelling?.status === 'requested' ? 'Decline this request?' : 'Cancel this job?'}>
        {cancelling && <Decline job={cancelling} onSend={(reason) => { act(cancelling.id, 'cancel', reason); setCancelling(null); }} />}
      </Dialog>
      <Dialog open={!!extraFor} onClose={() => setExtraFor(null)} title="Add extra work">
        {extraFor && <ExtraForm path={`/garages/${garage.id}/jobs/${extraFor.id}/extras`} walkIn={extraFor.walkIn} onDone={() => { setExtraFor(null); void reload(); }} />}
      </Dialog>
      <WalkInLink garageId={garage.id} open={dialog === 'link'} onClose={() => setDialog(null)} />
      <Dialog open={dialog === 'walkin'} onClose={() => setDialog(null)} title="Add walk-in">
        {dialog === 'walkin' && <WalkInForm garageId={garage.id} onDone={() => { setDialog(null); void reload(); }} />}
      </Dialog>
    </Page>
  );
}

/** A customer with an account sees the reason, so they know whether to try another day or another garage. */
function Decline({ job, onSend }: { job: GarageJob; onSend: (reason: string) => void }) {
  const [reason, setReason] = useState('');
  return (
    <form className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); onSend(reason.trim()); }}>
      <p className="text-[15px] text-ink2">{job.walkIn ? 'It leaves your desk.' : `${job.customer.name ?? 'The customer'} is told, with the reason you give.`}</p>
      {!job.walkIn && (
        <>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Common reasons">
            {REASONS.map((r) => <button key={r} type="button" aria-pressed={reason === r} onClick={() => setReason(r)} className="btn-quiet h-11 px-4 text-sm aria-pressed:bg-seg aria-pressed:text-tint">{r}</button>)}
          </div>
          <Field label="Reason" maxLength={120} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Optional" />
        </>
      )}
      <button className="btn-primary">{job.status === 'requested' ? 'Decline request' : 'Cancel job'}</button>
    </form>
  );
}

function WalkInLink({ garageId, open, onClose }: { garageId: string; open: boolean; onClose: () => void }) {
  const link = `${window.location.origin}/garages?garage=${garageId}`;
  const [copied, setCopied] = useState(false);
  const [code, setCode] = useState('');
  // Loaded only when the box is opened, so other pages stay light. The link still works if this fails.
  useEffect(() => {
    if (!open) return;
    let current = true;
    setCode('');
    void import('qrcode')
      .then((qr) => qr.toDataURL(link, { width: 480, margin: 2 }))
      .then((url) => { if (current) setCode(url); })
      .catch(() => {});
    return () => { current = false; };
  }, [open, link]);
  return (
    <Dialog open={open} onClose={onClose} title="Walk-in code">
      <p className="text-[15px] text-ink2">A customer scans this code, or opens the link, and lands on your booking page.</p>
      <div className="mx-auto size-60 overflow-hidden rounded-[20px] bg-white">
        {code && <img src={code} alt="QR code for the booking page" width={240} height={240} className="pop size-full" />}
      </div>
      <input className="input" readOnly value={link} aria-label="Booking link" onFocus={(e) => e.target.select()} />
      <button type="button" className="btn-primary" onClick={() => void navigator.clipboard?.writeText(link).then(() => setCopied(true), () => setCopied(false))}>{copied ? 'Copied' : 'Copy link'}</button>
    </Dialog>
  );
}

function WalkInForm({ garageId, onDone }: { garageId: string; onDone: () => void }) {
  const { data, error: loadError } = useLoad(() => api<{ garage: Garage }>(`/garages/${garageId}`), garageId);
  const [form, setForm] = useState({ name: '', phone: '', plate: '' });
  const [picked, setType] = useState<VehicleType | null>(null);
  const [chosen, setChosen] = useState<string[]>([]);
  const { busy, error, run } = useAction();
  const garage = data?.garage;
  if (!garage) return <ErrorNote>{loadError}</ErrorNote>;
  if (!garage.services.length) return <p className="text-[15px] text-ink2">Add a service in Garage details first.</p>;

  const types = TYPE_OPTIONS.filter((t) => garage.vehicleKinds.includes(t.value === 'bike' ? 'bike' : 'car'));
  const type = picked ?? types[0]?.value ?? 'hatch';
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [key]: e.target.value }));
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      await api(`/garages/${garageId}/jobs`, { body: { ...form, serviceIds: chosen, type } });
      onDone();
    });
  };
  return (
    <form onSubmit={submit} className="flex flex-col gap-3">
      <Field label="Name" required maxLength={60} value={form.name} onChange={set('name')} />
      <Field label="Phone" required type="tel" inputMode="tel" maxLength={16} value={form.phone} onChange={set('phone')} />
      <Field label="Vehicle number" required maxLength={14} autoCapitalize="characters" value={form.plate} onChange={(e) => setForm((f) => ({ ...f, plate: e.target.value.toUpperCase() }))} />
      <Segmented label="Vehicle type" value={type} onChange={setType} options={types} />
      <ServicePicker services={garage.services} chosen={chosen} onChange={setChosen} />
      <ErrorNote>{error}</ErrorNote>
      <button className="btn-primary" disabled={busy || !chosen.length}>{busy ? 'Adding' : 'Add job'}</button>
    </form>
  );
}
