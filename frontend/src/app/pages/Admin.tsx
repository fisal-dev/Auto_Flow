import { useState } from 'react';
import { api } from '../lib/api';
import { day, rupees } from '../lib/format';
import { useAction, useLoad } from '../lib/hooks';
import { useSession } from '../lib/session';
import type { GarageStatus, ReviewGarage } from '../lib/types';
import { Empty, ErrorNote, Loading, Page, Segmented } from '../ui';

export default function Admin() {
  const { user } = useSession();
  const [status, setStatus] = useState<GarageStatus>('pending');
  const { data, error, reload } = useLoad(() => api<{ garages: ReviewGarage[] }>(`/admin/garages?status=${status}`), status);
  const { busy, error: actionError, run } = useAction();
  if (!user?.isAdmin) return <Page title="Page not found" narrow><Empty title="Nothing here" /></Page>;

  const decide = (id: string, to: 'approved' | 'rejected') => void run(async () => {
    await api(`/admin/garages/${id}`, { method: 'PATCH', body: { status: to } });
    await reload();
  });

  return (
    <Page title="Approve garages" action={
      <div className="w-full sm:w-96">
        <Segmented label="Status" value={status} onChange={setStatus} options={[{ value: 'pending', label: 'Waiting' }, { value: 'approved', label: 'Approved' }, { value: 'rejected', label: 'Rejected' }]} />
      </div>
    }>
      <ErrorNote retry={() => void reload()}>{error}</ErrorNote>
      <ErrorNote>{actionError}</ErrorNote>
      {!data && !error && <Loading />}
      {data?.garages.length === 0 && <Empty title={status === 'pending' ? 'Nothing waiting' : `No ${status} garages`} note={status === 'pending' ? 'New garages and name changes appear here.' : undefined} />}
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
        {data?.garages.map((g) => <Card key={g.id} garage={g} tab={status} busy={busy} decide={(to) => decide(g.id, to)} />)}
      </div>
    </Page>
  );
}

function Card({ garage: g, tab, busy, decide }: { garage: ReviewGarage; tab: GarageStatus; busy: boolean; decide: (to: 'approved' | 'rejected') => void }) {
  const rename = g.status === 'approved' && !!g.nextName;
  return (
    <article className="card flex flex-col gap-4 p-5">
      <div>
        <h2 className="[overflow-wrap:anywhere]">{rename ? g.nextName : g.name}</h2>
        {rename && <p className="text-[15px] font-semibold text-warn">New name. Customers still see “{g.name}”.</p>}
        <p className="text-[15px] text-ink2">{g.address}, {g.area}</p>
      </div>
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 text-[15px] [&_dd]:[overflow-wrap:anywhere] [&_dt]:text-ink2">
        <dt>Phone</dt><dd><a className="font-semibold text-tint" href={`tel:${g.phone}`}>{g.phone}</a></dd>
        <dt>Owner</dt><dd>{g.owner ? `${g.owner.name}, ${g.owner.email}` : 'Account removed'}</dd>
        <dt>Works on</dt><dd>{g.vehicleKinds.map((k) => (k === 'car' ? 'cars' : 'bikes')).join(' and ')}</dd>
        <dt>Added</dt><dd>{day(g.createdAt)}</dd>
      </dl>
      {g.services.length ? (
        <ul className="divide-y divide-line border-y border-line text-[15px]">
          {g.services.map((s) => <li key={s.id} className="flex justify-between gap-3 py-2"><span className="min-w-0">{s.name}</span><span className="font-semibold">{rupees(s.pricePaise)}</span></li>)}
        </ul>
      ) : <p className="text-[15px] font-semibold text-warn">No services listed</p>}
      <div className="flex flex-wrap gap-3">
        {(tab !== 'approved' || rename) && <button type="button" className="btn-primary" disabled={busy} onClick={() => decide('approved')}>{rename ? 'Allow new name' : 'Approve'}</button>}
        {tab !== 'rejected' && <button type="button" className="btn-quiet" disabled={busy} onClick={() => decide('rejected')}>{rename ? 'Keep old name' : 'Reject'}</button>}
      </div>
    </article>
  );
}
