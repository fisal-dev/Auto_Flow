import { STATUS, when } from '../lib/format';
import type { JobEvent, JobStatus } from '../lib/types';

const STEPS: JobStatus[] = ['requested', 'accepted', 'in_progress', 'done', 'paid'];
const EXTRA: Record<string, string> = {
  extra_asked: 'Garage asked about extra work',
  extra_approved: 'Extra work approved',
  extra_declined: 'Extra work declined',
  extra_withdrawn: 'Garage withdrew the request',
};
const isStep = (kind: string): kind is JobStatus => (STEPS as string[]).includes(kind);

interface Row { key: string; label: string; text?: string; at?: string; done: boolean }

/** What has happened so far, in order and with times, followed by the steps still to come. */
export function Timeline({ status, events }: { status: JobStatus; events: JobEvent[] }) {
  const reached = STEPS.indexOf(status);
  const past: Row[] = events.map((e, i) => ({
    key: `${e.kind}${i}`,
    label: isStep(e.kind) ? STATUS[e.kind].name : EXTRA[e.kind] ?? e.kind,
    text: e.text,
    at: e.at,
    done: true,
  }));
  // Jobs made before times were kept still show which steps are behind them.
  const untimed: Row[] = STEPS.slice(0, reached + 1)
    .filter((s) => !events.some((e) => e.kind === s) && !(s === 'requested' && events.some((e) => e.kind === 'accepted')))
    .map((s) => ({ key: s, label: STATUS[s].name, done: true }));
  const ahead: Row[] = STEPS.slice(reached + 1).map((s) => ({ key: s, label: STATUS[s].name, done: false }));
  const rows = [...untimed, ...past, ...ahead];
  const now = untimed.length + past.length - 1;

  return (
    <ol className="card px-5 py-3" aria-label="Progress">
      {rows.map((row, i) => (
        <li key={row.key} aria-current={i === now ? 'step' : undefined} className="rise relative flex min-h-12 gap-3 py-2">
          {i < rows.length - 1 && <span aria-hidden="true" className={`absolute left-[10px] top-8 h-[calc(100%-22px)] w-0.5 ${i < now ? 'bg-ink' : 'bg-line'}`} />}
          <span aria-hidden="true" className={`mt-0.5 flex size-[22px] shrink-0 items-center justify-center rounded-full border-2 text-xs transition-colors duration-500 ${row.done ? 'border-ink bg-ink text-card' : 'border-line'}`}>{row.done ? '✓' : ''}</span>
          <span className="min-w-0 flex-1">
            <span className={`block text-[16px] leading-snug ${i === now ? 'font-semibold' : ''} ${row.done ? '' : 'text-ink2'}`}>{row.label}</span>
            {row.text && <span className="block text-sm text-ink2">{row.text}</span>}
          </span>
          {row.at && <time dateTime={row.at} className="shrink-0 pt-0.5 text-right text-[13px] text-ink2">{new Date(row.at).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}<span className="sr-only">, {when(row.at)}</span></time>}
        </li>
      ))}
    </ol>
  );
}
