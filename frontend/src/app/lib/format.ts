import type { JobStatus } from './types';

export const rupees = (paise: number) => `₹${(paise / 100).toLocaleString('en-IN')}`;

export const when = (iso: string) =>
  new Date(iso).toLocaleString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

/** For a list of steps: the day matters, the weekday and year do not. */
export const moment = (iso: string) => new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

export const day = (iso: string) => new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });

/** Whole days from now until the date; negative once it has passed. */
export const daysUntil = (iso: string) => Math.ceil((new Date(iso).getTime() - Date.now()) / 86_400_000);

export const plate = (value: string) => value.replace(/^([A-Z]{2})(\d{1,2})([A-Z]{0,3})(\d{4})$/, '$1 $2 $3 $4').replace('  ', ' ');

/** How much of the way a job is, for the progress line. The work is over at "done", so the line is full there. */
export const PROGRESS: Record<JobStatus, number> = { requested: 0.08, accepted: 0.36, in_progress: 0.68, done: 1, paid: 1, cancelled: 0 };

export const STATUS: Record<JobStatus, { name: string; note: string; color: string; onDark: string }> = {
  requested: { name: 'Requested', note: 'Waiting for the garage to accept', color: 'text-ink', onDark: '#FFFFFF' },
  accepted: { name: 'Accepted', note: 'Bring your vehicle in at the booked time', color: 'text-info', onDark: '#7CC0FF' },
  in_progress: { name: 'In progress', note: 'A mechanic is working on it', color: 'text-warn', onDark: '#FFB340' },
  done: { name: 'Done', note: 'Ready to collect, payment pending', color: 'text-ok', onDark: '#63D471' },
  paid: { name: 'Paid', note: 'All settled. Thank you', color: 'text-ok', onDark: '#63D471' },
  cancelled: { name: 'Cancelled', note: 'This booking was cancelled', color: 'text-ink2', onDark: '#AEAEB2' },
};
