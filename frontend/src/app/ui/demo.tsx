import { api } from '../lib/api';
import { useAction } from '../lib/hooks';
import { useSession } from '../lib/session';
import { ErrorNote } from '.';

export type DemoRole = 'customer' | 'owner';
export const DEMO_HOME: Record<DemoRole, string> = { customer: '/bookings', owner: '/desk' };

/** Signs in to a shared demo account. `before` runs just ahead of the session changing. */
export function useDemo(before: (role: DemoRole) => void) {
  const { signIn } = useSession();
  const { busy, error, run } = useAction();
  const start = (role: DemoRole, after?: () => void) =>
    void run(async () => {
      const { token } = await api<{ token: string }>('/auth/demo', { body: { role } });
      before(role);
      await signIn(token);
      after?.();
    });
  return { busy, error, start };
}

/** For a real visitor who opened one of the demo garages. */
export function DemoOnly({ onOpen }: { onOpen: () => void }) {
  const { busy, error, start } = useDemo(onOpen);
  return (
    <div className="card flex flex-col items-center gap-3 px-6 py-10 text-center">
      <p className="text-[19px] font-semibold">This garage is part of the demo</p>
      <p className="max-w-sm text-[15px] text-ink2">It can’t take real bookings. Open the demo to try one here.</p>
      <button type="button" className="btn-primary" disabled={busy} onClick={() => start('customer')}>{busy ? 'Opening the demo' : 'Try it in the demo'}</button>
      <ErrorNote>{error}</ErrorNote>
    </div>
  );
}

export function DemoCard({ before }: { before: (role: DemoRole) => void }) {
  const { busy, error, start } = useDemo(before);
  return (
    <section aria-labelledby="demo-title" className="card flex flex-col gap-3 p-5">
      <div>
        <h2 id="demo-title">Try the demo</h2>
        <p className="mt-1 text-[15px] text-ink2">No sign-up needed. Changes reset once a day.</p>
      </div>
      <button type="button" className="btn-primary" disabled={busy} onClick={() => start('customer')}>{busy ? 'Opening the demo' : 'Try as a customer'}</button>
      <button type="button" className="btn-quiet" disabled={busy} onClick={() => start('owner')}>Try as a garage owner</button>
      <ErrorNote>{error}</ErrorNote>
    </section>
  );
}
