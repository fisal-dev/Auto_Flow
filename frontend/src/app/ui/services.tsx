import { rupees } from '../lib/format';
import type { Service } from '../lib/types';

export const MAX_SERVICES = 10;

/** Pick one service or several; the total follows. */
export function ServicePicker({ services, chosen, onChange }: { services: Service[]; chosen: string[]; onChange: (ids: string[]) => void }) {
  const total = services.reduce((sum, s) => sum + (chosen.includes(s.id) ? s.pricePaise : 0), 0);
  const toggle = (id: string) => onChange(chosen.includes(id) ? chosen.filter((x) => x !== id) : [...chosen, id]);
  return (
    <fieldset className="min-w-0">
      <legend className="mb-2 text-[15px] text-ink2">Services, choose one or more</legend>
      <div className="card divide-y divide-line overflow-hidden">
        {services.map((s) => (
          <label key={s.id} className="flex min-h-14 cursor-pointer items-center gap-3 px-5 text-[17px] transition-colors duration-150 has-[:checked]:bg-track has-[:checked]:font-semibold">
            <input type="checkbox" name="service" className="tick" checked={chosen.includes(s.id)} disabled={!chosen.includes(s.id) && chosen.length >= MAX_SERVICES} onChange={() => toggle(s.id)} />
            <span className="min-w-0 flex-1 py-2">{s.name}</span>
            <span className="text-[15px] text-ink2">{rupees(s.pricePaise)}</span>
          </label>
        ))}
      </div>
      <p aria-live="polite" className="mt-3 flex items-baseline justify-between gap-3 px-1">
        <span className="text-[15px] text-ink2">{chosen.length ? `${chosen.length} ${chosen.length === 1 ? 'service' : 'services'}` : 'Choose at least one service'}</span>
        {chosen.length > 0 && <span className="text-xl font-bold">{rupees(total)}</span>}
      </p>
    </fieldset>
  );
}
