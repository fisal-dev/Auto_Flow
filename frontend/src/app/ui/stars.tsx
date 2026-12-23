import { api } from '../lib/api';
import { useAction } from '../lib/hooks';
import type { CustomerJob } from '../lib/types';
import { ErrorNote } from '.';

const Star = ({ on }: { on: boolean }) => (
  <svg viewBox="0 0 24 24" className={`size-6 ${on ? 'fill-tint stroke-tint' : 'fill-none stroke-ink2'}`} strokeWidth="1.6" strokeLinejoin="round" aria-hidden="true">
    <path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z" />
  </svg>
);

/** Stars for one paid visit: tap to give them, then they stay. */
export function Rating({ job, reload }: { job: CustomerJob; reload: () => Promise<void> }) {
  const { busy, error, run } = useAction();
  const give = (stars: number) => void run(async () => {
    try {
      await api(`/jobs/${job.id}/rate`, { method: 'POST', body: { stars } });
    } finally {
      await reload();
    }
  });
  const stars = [1, 2, 3, 4, 5];
  return (
    <div className="flex flex-wrap items-center gap-x-3">
      <span className="text-sm text-ink2">{job.rating ? 'Your rating' : 'Rate this visit'}</span>
      {job.rating ? (
        <span role="img" aria-label={`${job.rating} out of 5`} className="flex h-11 items-center">{stars.map((n) => <Star key={n} on={n <= (job.rating ?? 0)} />)}</span>
      ) : (
        <span className="flex">
          {stars.map((n) => (
            <button key={n} type="button" disabled={busy} aria-label={`${n} out of 5`} onClick={() => give(n)}
              className="flex size-11 items-center justify-center transition-transform duration-150 ease-out active:scale-90 disabled:opacity-50">
              <Star on={false} />
            </button>
          ))}
        </span>
      )}
      <ErrorNote>{error}</ErrorNote>
    </div>
  );
}
