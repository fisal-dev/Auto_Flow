import { useEffect, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { side } from '../art';
import { api } from '../lib/api';
import { day, daysUntil, plate, PROGRESS, rupees, STATUS, when } from '../lib/format';
import { useAction, useLoad } from '../lib/hooks';
import { pay } from '../lib/pay';
import type { CustomerJob, Extra, Vehicle } from '../lib/types';
import { Confirm, Empty, ErrorNote, Loading, Page, Plate } from '../ui';
import { ExtraPhoto } from '../ui/extras';
import { Timeline } from '../ui/timeline';
import { Rating } from '../ui/stars';

const DAY = 86_400_000;
/** A job stays on show for a day after it is paid, so the finish is seen and can be rated. */
const justPaid = (j: CustomerJob) => j.status === 'paid' && Date.now() - new Date(j.timeline.find((t) => t.kind === 'paid')?.at ?? 0).getTime() < DAY;
const outcome = (j: CustomerJob) => (j.status !== 'cancelled' ? STATUS[j.status].name : j.cancelledBy === 'garage' ? 'Declined by the garage' : 'Cancelled');

function Question({ job, extra, reload }: { job: CustomerJob; extra: Extra; reload: () => Promise<void> }) {
  const { busy, error, run } = useAction();
  const answer = (how: 'approve' | 'decline') => void run(async () => {
    try {
      await api(`/jobs/${job.id}/extras/${extra.id}/${how}`, { method: 'POST' });
    } finally {
      await reload(); // also after "already moved on", so the screen shows the truth
    }
  });
  return (
    <div role="group" aria-label={`Extra work: ${extra.title}`} className="rise card flex flex-col gap-4 border-2 border-tint p-4 sm:flex-row sm:items-center lg:col-span-2 lg:p-5">
      {extra.hasPhoto && <ExtraPhoto path={`/jobs/${job.id}/extras/${extra.id}/photo`} title={extra.title} className="aspect-[2/1] w-full shrink-0 sm:aspect-[4/3] sm:w-52" />}
      <div className="flex min-w-0 flex-1 flex-col gap-3">
        <div>
          <p className="text-[15px] font-semibold text-tint">{job.garage?.name ?? 'The garage'} needs your answer</p>
          <p className="text-[22px] font-bold leading-snug">{extra.title}</p>
          <p className="text-[17px]">{rupees(extra.pricePaise)} extra. New total {rupees(job.totalPaise + extra.pricePaise)}.</p>
        </div>
        <ErrorNote>{error}</ErrorNote>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn-primary h-12 flex-[1_1_180px] whitespace-nowrap sm:flex-none sm:px-8" disabled={busy} onClick={() => answer('approve')}>Approve {rupees(extra.pricePaise)}</button>
          <button type="button" className="btn-quiet h-12 flex-[1_1_120px] whitespace-nowrap sm:flex-none sm:px-8" disabled={busy} onClick={() => answer('decline')}>No, skip it</button>
        </div>
      </div>
    </div>
  );
}

function LiveJob({ job, reload }: { job: CustomerJob; reload: () => Promise<void> }) {
  const { busy, error, run } = useAction();
  const [cancelling, setCancelling] = useState(false);
  const progress = PROGRESS[job.status];
  const status = STATUS[job.status];
  const type = job.vehicle?.type ?? 'sedan';
  return (
    <section aria-label={`${job.service} at ${job.garage?.name ?? 'garage'}`} className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_384px] lg:gap-6">
      {job.status === 'in_progress' && job.extras.filter((e) => e.status === 'pending').map((extra) => <Question key={extra.id} job={job} extra={extra} reload={reload} />)}
      <div className="flex flex-col gap-6 stage-glow rounded-[32px] border border-[color:var(--edge)] bg-hero p-6 text-white shadow-lift lg:gap-10 lg:px-10 lg:py-9">
        <div className="flex justify-between gap-3 text-[15px] text-[#AEAEB2]"><span>{job.garage?.name}</span><span className="text-right">{when(job.scheduledFor)}</span></div>
        <div key={job.status} aria-live="polite" className="pop">
          <p className="text-[34px] font-extrabold leading-tight tracking-tight [font-stretch:125%] lg:text-[48px]" style={{ color: status.onDark }}>{status.name}</p>
          <p className="text-[17px] text-[#D1D1D6]">{status.note}</p>
        </div>
        <div aria-hidden="true" className="[overflow-x:clip]">
          {/* The car drives along the track as the job moves on. */}
          <div className="transition-transform duration-[1100ms] ease-in-out" style={{ transform: `translateX(${progress * 100}%)` }}>
            <div className="aspect-[5/2] w-[56%] max-w-80 bg-contain bg-bottom bg-no-repeat transition-transform duration-[1100ms] ease-in-out" style={{ backgroundImage: `url(${side(type)})`, transform: `translateX(${progress * -100}%)` }} />
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-[#3A3A3C]">
            <div className="h-full origin-left transition-transform duration-[1100ms] ease-in-out" style={{ background: status.onDark, transform: `scaleX(${progress})` }} />
          </div>
        </div>
        {job.vehicle && <div className="self-center"><Plate value={job.vehicle.plate} big /></div>}
      </div>
      <div className="flex flex-col gap-3">
        <Timeline status={job.status} events={job.timeline} />
        <dl className="card flex flex-col gap-2 px-5 py-4 text-[17px]">
          {job.services.map((x) => <div key={x.name} className="flex justify-between gap-3"><dt className="min-w-0">{x.name}</dt><dd>{rupees(x.pricePaise)}</dd></div>)}
          {job.extras.filter((e) => e.status === 'approved').map((e) => (
            <div key={e.id} className="flex justify-between gap-3 text-ink2"><dt className="min-w-0">{e.title}</dt><dd>{rupees(e.pricePaise)}</dd></div>
          ))}
          <div className="flex justify-between gap-3 border-t border-line pt-2 font-semibold"><dt>Total</dt><dd>{rupees(job.totalPaise)}</dd></div>
        </dl>
        <ErrorNote>{error}</ErrorNote>
        {job.status === 'done' && (
          <button type="button" className="btn-primary h-14 text-[17px]" disabled={busy} onClick={() => void run(async () => { await pay(job.id, job.garage?.name ?? ''); await reload(); })}>
            {busy ? 'Opening payment' : `Pay ${rupees(job.totalPaise)}`}
          </button>
        )}
        {job.status === 'paid' && <div className="card px-5 py-3"><Rating job={job} reload={reload} /></div>}
        {job.garage?.phone && <a className="btn-quiet" href={`tel:${job.garage.phone}`}>Call {job.garage.name}</a>}
        {job.status === 'requested' && <button type="button" className="btn-text" disabled={busy} onClick={() => setCancelling(true)}>Cancel request</button>}
      </div>
      <Confirm open={cancelling} title="Cancel this request?" note="The garage will no longer expect your vehicle." action="Cancel request" onClose={() => setCancelling(false)}
        onConfirm={() => void run(async () => { await api(`/jobs/${job.id}/cancel`, { method: 'POST' }); await reload(); })} />
    </section>
  );
}

/** Shown from a month before the next full service is due, but not for a vehicle that is already booked in. */
function Reminders({ booked }: { booked: string[] }) {
  const { data } = useLoad(() => api<{ vehicles: Vehicle[] }>('/vehicles'), 'vehicle-reminders');
  const due = data?.vehicles.filter((v) => !booked.includes(v.plate) && v.nextServiceDue && daysUntil(v.nextServiceDue) <= 30) ?? [];
  return due.map((v) => (
    <div key={v.id} className="rise card flex flex-wrap items-center justify-between gap-3 p-4 lg:px-5">
      <p className="min-w-0 flex-1 basis-56">
        <span className="block font-semibold">{v.model || v.make || plate(v.plate)} is {daysUntil(v.nextServiceDue!) < 0 ? 'overdue for' : 'due for'} a service</span>
        <span className="block text-sm text-ink2">Six months from the last one: {day(v.nextServiceDue!)}</span>
      </p>
      <Link className="btn-quiet" to="/garages">Book a service</Link>
    </div>
  ));
}

const toHistory = (behavior: ScrollBehavior) => document.getElementById('history')?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : behavior });

/** Everything finished or called off, for one vehicle or all of them. */
function History({ jobs, reload }: { jobs: CustomerJob[]; reload: () => Promise<void> }) {
  const [params, setParams] = useSearchParams();
  const { hash } = useLocation();
  const { data } = useLoad(() => api<{ vehicles: Vehicle[] }>('/vehicles'), 'history-vehicles');
  const plates = [...new Set(jobs.flatMap((j) => (j.vehicle ? [j.vehicle.plate] : [])))];
  const chosen = plates.find((p) => p === params.get('vehicle')) ?? '';
  const shown = chosen ? jobs.filter((j) => j.vehicle?.plate === chosen) : jobs;
  const due = data?.vehicles.find((v) => v.plate === (chosen || (plates.length === 1 ? plates[0] : '')))?.nextServiceDue;
  // Arriving from a vehicle in Account.
  useEffect(() => { if (hash === '#history') toHistory('auto'); }, [hash]);
  const show = (p: string) => {
    const next = new URLSearchParams(params);
    if (p) next.set('vehicle', p); else next.delete('vehicle');
    setParams(next, { replace: true });
  };
  return (
    <section id="history" aria-labelledby="history-title" className="mt-4 flex scroll-mt-24 flex-col gap-4">
      <div>
        <h2 id="history-title">Service history</h2>
        {due && <p className="mt-1 text-[15px] text-ink2">Next service due {day(due)}</p>}
      </div>
      {plates.length > 1 && (
        <div role="group" aria-label="Vehicle" className="flex flex-wrap gap-2">
          {['', ...plates].map((p) => <button key={p} type="button" aria-pressed={p === chosen} onClick={() => show(p)} className="btn-quiet h-12 px-3 text-sm aria-pressed:bg-seg aria-pressed:text-tint aria-pressed:ring-2 aria-pressed:ring-[color:var(--tint)]">{p ? <Plate value={p} /> : 'All vehicles'}</button>)}
        </div>
      )}
      <ul className="card divide-y divide-line px-5">
        {shown.map((j) => (
          <li key={j.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-4">
            <span className="min-w-0 flex-1">
              <span className="block font-semibold leading-snug [overflow-wrap:anywhere]">{j.service}</span>
              <span className="block text-sm text-ink2">{j.garage?.name}, {when(j.scheduledFor)}</span>
              {j.vehicle && plates.length > 1 && !chosen && <span className="my-1.5 block"><Plate value={j.vehicle.plate} /></span>}
              {j.cancelReason && <span className="block text-sm text-ink2 [overflow-wrap:anywhere]">“{j.cancelReason}”</span>}
            </span>
            <span className="text-right">
              <span className="block font-semibold">{rupees(j.totalPaise)}</span>
              <span className={`block text-sm ${STATUS[j.status].color}`}>{outcome(j)}</span>
            </span>
            {j.status === 'paid' && <div className="w-full"><Rating job={j} reload={reload} /></div>}
          </li>
        ))}
      </ul>
    </section>
  );
}

export default function Bookings() {
  const { data, error, reload } = useLoad(() => api<{ jobs: CustomerJob[] }>('/jobs'), 'jobs', 5_000);
  // A job waiting for an answer goes to the top.
  const asking = (j: CustomerJob) => Number(j.status === 'in_progress' && j.extras.some((e) => e.status === 'pending'));
  const open = (data?.jobs.filter((j) => (j.status !== 'paid' && j.status !== 'cancelled') || justPaid(j)) ?? []).sort((a, b) => asking(b) - asking(a) || Number(justPaid(a)) - Number(justPaid(b)));
  const past = data?.jobs.filter((j) => (j.status === 'paid' && !justPaid(j)) || j.status === 'cancelled') ?? [];
  return (
    <Page title="My bookings" action={past.length > 0 && open.length > 0 && <button type="button" className="btn-quiet" onClick={() => toHistory('smooth')}>Service history</button>}>
      <ErrorNote retry={() => void reload()}>{error}</ErrorNote>
      {!data && !error && <Loading />}
      {data && open.length === 0 && (
        <Empty title="No booking open" note="Pick a garage to book your next service."><Link className="btn-primary" to="/garages">Find a garage</Link></Empty>
      )}
      {data && <Reminders booked={open.flatMap((j) => (j.vehicle ? [j.vehicle.plate] : []))} />}
      {open.map((job) => <LiveJob key={job.id} job={job} reload={reload} />)}
      {past.length > 0 && <History jobs={past} reload={reload} />}
    </Page>
  );
}
