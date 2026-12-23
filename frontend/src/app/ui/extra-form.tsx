import { useState, type ChangeEvent, type FormEvent } from 'react';
import { api } from '../lib/api';
import { useAction } from '../lib/hooks';
import { shrinkPhoto } from '../lib/photo';
import { useSession } from '../lib/session';
import { ErrorNote, Field } from '.';

/** The garage describes what else needs doing, with a price and a photo. */
export function ExtraForm({ path, walkIn, onDone }: { path: string; walkIn: boolean; onDone: () => void }) {
  const { user } = useSession();
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [photo, setPhoto] = useState('');
  const { busy, error, run } = useAction();

  const choose = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) void run(async () => setPhoto(await shrinkPhoto(file)));
  };
  const send = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      await api(path, { body: { title, pricePaise: Math.round(Number(amount) * 100), ...(photo && { photo }) } });
      onDone();
    });
  };

  return (
    <form onSubmit={send} className="flex flex-col gap-3">
      <p className="text-[15px] text-ink2">{walkIn ? 'Ask the customer at the counter, then record the answer on the job.' : 'The customer sees this at once and says yes or no.'}</p>
      <Field label="What needs doing" required maxLength={80} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Front brake pads are worn out" />
      <Field label="Price in rupees" required type="number" inputMode="numeric" min={1} max={100000} step={1} value={amount} onChange={(e) => setAmount(e.target.value)} />
      {user?.demo ? (
        <p className="text-sm text-ink2">Photos are turned off in the demo.</p>
      ) : (
        <>
          {photo && <img src={photo} alt="Chosen photo" className="pop h-44 w-full rounded-[16px] object-cover" />}
          <label className="btn-quiet cursor-pointer focus-within:outline focus-within:outline-2 focus-within:outline-tint">
            {photo ? 'Change photo' : 'Add a photo'}
            <input type="file" accept="image/*" onChange={choose} className="sr-only" />
          </label>
        </>
      )}
      <ErrorNote>{error}</ErrorNote>
      <button className="btn-primary" disabled={busy}>{busy ? 'Working' : walkIn ? 'Add to job' : 'Send to customer'}</button>
    </form>
  );
}
