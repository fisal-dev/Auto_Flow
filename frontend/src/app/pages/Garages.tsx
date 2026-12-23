import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { garageLook, showroom } from '../art';
import { api } from '../lib/api';
import { rupees } from '../lib/format';
import { useLoad } from '../lib/hooks';
import { findPart } from '../lib/parts';
import type { Garage } from '../lib/types';
import { Empty, ErrorNote, Loading, Page, Segmented } from '../ui';
import BookingSheet from './BookingSheet';

function GarageCard({ garage, part, index, onPick }: { garage: Garage; part: string | undefined; index: number; onPick: () => void }) {
  const bikeOnly = !garage.vehicleKinds.includes('car');
  const look = garageLook(garage, index);
  const priced = part ? garage.services.filter((s) => s.category === part) : garage.services;
  const from = priced.length ? Math.min(...priced.map((s) => s.pricePaise)) : null;
  const kinds = garage.vehicleKinds.length === 2 ? 'Cars and bikes' : bikeOnly ? 'Bikes' : 'Cars';
  return (
    <button type="button" onClick={onPick} className="lift rise card flex flex-col overflow-hidden !rounded-[28px] text-left shadow-lift" style={{ animationDelay: `${Math.min(index, 6) * 60}ms` }}>
      <span className="relative block h-56 overflow-hidden bg-[#0d0f14] lg:h-64">
        <img src={showroom(look.type)} alt={look.words} width={960} height={640} loading={index < 3 ? 'eager' : 'lazy'} decoding="async" className="h-full w-full object-cover object-top" />
        {from !== null && <span className="absolute left-4 top-4 rounded-full bg-black/60 px-3 py-1.5 text-[13px] font-semibold text-white">From {rupees(from)}</span>}
      </span>
      <span className="flex items-center gap-3 py-4 pl-5 pr-4">
        <span className="min-w-0 flex-1">
          <span className="block text-xl font-bold leading-tight tracking-tight [overflow-wrap:anywhere]">{garage.name}</span>
          <span className="block truncate text-sm text-ink2">{kinds}{garage.area && `, ${garage.area}`}</span>
          {garage.rating && (
            <span className="block text-sm font-semibold"><span aria-hidden="true" className="text-tint">★ </span>{garage.rating.average} out of 5<span className="font-normal text-ink2"> from {garage.rating.count} {garage.rating.count === 1 ? 'visit' : 'visits'}</span></span>
          )}
        </span>
        <span className="rounded-full bg-pill px-5 py-2 text-[15px] font-bold text-tint">Book</span>
      </span>
    </button>
  );
}

export default function Garages() {
  const [params, setParams] = useSearchParams();
  // The tappable model is a car, so arriving from it starts on car garages.
  const [filter, setFilter] = useState<'all' | 'car' | 'bike'>(() => (params.get('part') ? 'car' : 'all'));
  const { data, error, reload } = useLoad(() => api<{ garages: Garage[] }>('/garages'), 'garages');
  // The chosen garage lives in the address, so a shared link or walk-in code opens it.
  const picked = data?.garages.find((g) => g.id === params.get('garage'));
  // Set when someone arrives from a part of the 3D car.
  const part = findPart(params.get('part'));
  const shown = data?.garages.filter((g) => (filter === 'all' || g.vehicleKinds.includes(filter)) && (!part || g.services.some((s) => s.category === part.id)));
  const change = (edit: (next: URLSearchParams) => void, replace = false) => {
    const next = new URLSearchParams(params);
    edit(next);
    setParams(next, { replace });
  };

  return (
    <Page title="Garages" action={
      <div className="w-full sm:w-80">
        <Segmented label="Vehicle" value={filter} onChange={setFilter} options={[{ value: 'all', label: 'All' }, { value: 'car', label: 'Cars' }, { value: 'bike', label: 'Bikes' }]} />
      </div>
    }>
      <ErrorNote retry={() => void reload()}>{error}</ErrorNote>
      {!data && !error && <Loading />}
      <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-1">
        {part ? (
          <>
            <p className="font-semibold">Showing garages for {part.chip.toLowerCase()}</p>
            <button type="button" className="btn-text" onClick={() => change((n) => { n.delete('part'); n.delete('service'); }, true)}>Show all garages</button>
          </>
        ) : <Link className="btn-text -ml-4" to="/services">Book by tapping a car part</Link>}
      </div>
      {shown?.length === 0 && part && <Empty title="No garage lists this yet" note="Show all garages and call one to ask." />}
      {shown?.length === 0 && !part && (
        <Empty title="No garages yet" note="Run a garage? Add it and it appears here once approved.">
          <Link className="btn-primary" to="/garage/new">Add your garage</Link>
        </Empty>
      )}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3 lg:gap-6">
        {shown?.map((g, i) => <GarageCard key={g.id} garage={g} part={part?.id} index={i} onPick={() => change((n) => n.set('garage', g.id))} />)}
      </div>
      <BookingSheet garage={picked} prefer={{ part: part?.id ?? null, service: params.get('service') }} onClose={() => change((n) => n.delete('garage'), true)} />
    </Page>
  );
}
