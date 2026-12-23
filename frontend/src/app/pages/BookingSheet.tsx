import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { side } from '../art';
import { api } from '../lib/api';
import { useAction, useLoad } from '../lib/hooks';
import { useSession } from '../lib/session';
import type { Garage, Vehicle, VehicleType } from '../lib/types';
import { DemoOnly } from '../ui/demo';
import { ServicePicker } from '../ui/services';
import { Dialog, ErrorNote, Field, Plate, Segmented, SignInPrompt } from '../ui';

const TIMES = [{ value: 10, label: 'Morning, 10 am' }, { value: 15, label: 'Afternoon, 3 pm' }];
const slot = (dayOffset: number, hour: number) => {
  const date = new Date();
  date.setDate(date.getDate() + dayOffset);
  date.setHours(hour, 0, 0, 0);
  return date;
};
export const TYPE_OPTIONS: { value: VehicleType; label: string }[] = [
  { value: 'hatch', label: 'Hatch' }, { value: 'sedan', label: 'Sedan' }, { value: 'suv', label: 'SUV' }, { value: 'bike', label: 'Bike' },
];

/** What the person tapped on the car, so the matching service starts off chosen. */
export interface Preferred { part: string | null; service: string | null }

export default function BookingSheet({ garage, prefer, onClose }: { garage: Garage | undefined; prefer: Preferred; onClose: () => void }) {
  // Keep the last garage while the sheet slides away.
  const [shown, setShown] = useState(garage);
  useEffect(() => { if (garage) setShown(garage); }, [garage]);
  const { user } = useSession();
  return (
    <Dialog open={!!garage} onClose={onClose} title={shown?.name ?? 'Book a service'} kind="sheet">
      {shown && (
        <>
          {(shown.address || shown.phone) && <p className="-mt-2 text-sm text-ink2">{shown.address && `${shown.address}. `}{shown.phone && <a className="font-semibold text-tint" href={`tel:${shown.phone}`}>Call {shown.phone}</a>}</p>}
          {shown.demo && !user?.demo ? <DemoOnly onOpen={() => {}} /> : user ? garage && <Form key={shown.id} garage={shown} prefer={prefer} /> : <SignInPrompt title="Almost there" note="Create an account to book. It takes a minute." />}
        </>
      )}
    </Dialog>
  );
}

function Form({ garage, prefer }: { garage: Garage; prefer: Preferred }) {
  const navigate = useNavigate();
  const { user, refresh } = useSession();
  const [phone, setPhone] = useState('');
  const needsPhone = !user?.demo && !user?.phone;
  const { data, error: loadError, reload } = useLoad(() => api<{ vehicles: Vehicle[] }>('/vehicles'), 'vehicles');
  const vehicles = data?.vehicles.filter((v) => garage.vehicleKinds.includes(v.type === 'bike' ? 'bike' : 'car'));
  const types = TYPE_OPTIONS.filter((t) => garage.vehicleKinds.includes(t.value === 'bike' ? 'bike' : 'car'));

  const [vehicleId, setVehicleId] = useState('');
  const [adding, setAdding] = useState(false);
  const [chosen, setChosen] = useState<string[]>(() => {
    const inPart = garage.services.filter((s) => s.category === prefer.part);
    const first = inPart.find((s) => s.name === prefer.service) ?? inPart[0];
    return first ? [first.id] : [];
  });
  const [day, setDay] = useState(() => (slot(0, 15) > new Date() ? 0 : 1));
  const [hour, setHour] = useState(() => (slot(0, 10) > new Date() || slot(0, 15) <= new Date() ? 10 : 15));
  const [plateText, setPlate] = useState('');
  const [type, setType] = useState<VehicleType>(types[0]?.value ?? 'hatch');
  const { busy, error, run } = useAction();

  // A part tapped on the car model means a car, so that starts off chosen over a bike.
  const usual = (prefer.part ? vehicles?.find((v) => v.type !== 'bike') : undefined) ?? vehicles?.[0];
  const vehicle = vehicles?.find((v) => v.id === vehicleId) ?? usual;
  const needsVehicle = adding || (vehicles !== undefined && vehicles.length === 0);
  const past = slot(day, hour) <= new Date();

  const addVehicle = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      const added = await api<{ vehicle: Vehicle }>('/vehicles', { body: { plate: plateText, type } });
      await reload();
      setVehicleId(added.vehicle.id);
      setAdding(false);
      setPlate('');
    });
  };

  const send = () => void run(async () => {
    if (!vehicle) return;
    if (needsPhone) {
      await api('/auth/me', { method: 'PATCH', body: { phone } });
      await refresh();
    }
    await api('/jobs', { body: { garageId: garage.id, vehicleId: vehicle.id, serviceIds: chosen, scheduledFor: slot(day, hour).toISOString() } });
    navigate('/bookings');
  });

  if (!garage.services.length) return <p className="text-[15px] text-ink2">This garage has not listed any services yet. Call to ask.</p>;
  if (!data) return <ErrorNote retry={() => void reload()}>{loadError}</ErrorNote>;

  if (needsVehicle) {
    return (
      <form onSubmit={addVehicle} className="flex flex-col gap-4">
        <Field label="Vehicle number" required value={plateText} onChange={(e) => setPlate(e.target.value.toUpperCase())} placeholder="AB 12 CD 3456" autoCapitalize="characters" maxLength={14} />
        <Segmented label="Vehicle type" value={type} onChange={setType} options={types} />
        <ErrorNote>{error}</ErrorNote>
        <button className="btn-primary" disabled={busy}>{busy ? 'Saving' : 'Save vehicle'}</button>
        {!!vehicles?.length && <button type="button" className="btn-text" onClick={() => setAdding(false)}>Back</button>}
      </form>
    );
  }

  return (
    <>
      <fieldset className="flex min-w-0 flex-col gap-2">
        <legend className="mb-2 text-[15px] text-ink2">Vehicle</legend>
        {vehicles?.map((v) => (
          <button key={v.id} type="button" aria-pressed={v.id === vehicle?.id} onClick={() => setVehicleId(v.id)} className="card flex items-center justify-between gap-3 border-2 border-transparent px-4 py-2 aria-pressed:border-tint">
            <span className="shrink-0"><Plate value={v.plate} /></span>
            <span aria-hidden="true" className="h-14 w-36 min-w-0 shrink bg-contain bg-right-bottom bg-no-repeat" style={{ backgroundImage: `url(${side(v.type)})` }} />
          </button>
        ))}
        <button type="button" className="btn-text self-start" onClick={() => setAdding(true)}>Add another vehicle</button>
      </fieldset>
      <ServicePicker services={garage.services} chosen={chosen} onChange={setChosen} />
      <div className="flex flex-col gap-2">
        <label className="label">Day
          <select className="input" value={day} onChange={(e) => setDay(Number(e.target.value))}>
            {Array.from({ length: 14 }, (_, i) => i).filter((i) => i > 0 || slot(0, 15) > new Date()).map((i) => (
              <option key={i} value={i}>{i === 0 ? 'Today' : slot(i, 12).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'short' })}</option>
            ))}
          </select>
        </label>
        <Segmented label="Time" value={hour} onChange={setHour} options={TIMES.map((t) => ({ ...t, disabled: slot(day, t.value) <= new Date() }))} />
      </div>
      {needsPhone && <Field label="Your phone, so the garage can call you" required type="tel" inputMode="tel" autoComplete="tel" maxLength={16} value={phone} onChange={(e) => setPhone(e.target.value)} />}
      <ErrorNote>{error}</ErrorNote>
      <button type="button" className="btn-primary mt-auto h-14 text-[17px]" disabled={busy || past || !vehicle || !chosen.length || (needsPhone && !phone.trim())} onClick={send}>
        {busy ? 'Sending' : 'Send request'}
      </button>
    </>
  );
}
