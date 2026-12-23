import { useEffect, useRef, type InputHTMLAttributes, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { plate as formatPlate } from '../lib/format';

export function Page({ title, over, action, narrow, children }: { title: string; over?: string; action?: ReactNode; narrow?: boolean; children: ReactNode }) {
  useEffect(() => { document.title = `${title} | AutoFlow`; }, [title]);
  return (
    <main id="main" className={`rise mx-auto flex w-full flex-col gap-5 px-4 pb-32 pt-5 md:px-8 lg:pb-12 lg:pt-8 ${narrow ? 'max-w-lg' : 'max-w-[1264px]'}`}>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          {over && <p className="text-[15px] font-semibold text-tint">{over}</p>}
          <h1>{title}</h1>
        </div>
        {action}
      </div>
      {children}
    </main>
  );
}

interface Option<T> { value: T; label: string; disabled?: boolean }
export function Segmented<T extends string | number>({ label, options, value, onChange }: { label: string; options: Option<T>[]; value: T; onChange: (v: T) => void }) {
  return (
    <div role="group" aria-label={label} className="flex rounded-[14px] bg-track p-[3px]">
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={o.value === value} disabled={o.disabled} onClick={() => onChange(o.value)}
          className="h-11 min-w-0 flex-1 rounded-[11px] px-2 text-[15px] font-semibold leading-tight transition-[background-color,box-shadow] duration-200 disabled:opacity-40 aria-pressed:bg-seg aria-pressed:shadow-[0_2px_8px_rgba(0,0,0,.12)]">
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Field({ label, ...input }: { label: string } & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="label">
      {label}
      <input className="input" {...input} />
    </label>
  );
}

export function ErrorNote({ children, retry }: { children?: string; retry?: () => void }) {
  if (!children) return null;
  return (
    <div role="alert" className="pop flex flex-wrap items-center justify-between gap-2 rounded-[16px] bg-card px-4 py-3 text-[15px] font-semibold text-tint">
      {children}
      {retry && <button type="button" className="btn-quiet h-10" onClick={retry}>Try again</button>}
    </div>
  );
}

export function Empty({ title, note, children }: { title: string; note?: string; children?: ReactNode }) {
  return (
    <div className="card flex flex-col items-center gap-3 px-6 py-12 text-center">
      <p className="text-[19px] font-semibold">{title}</p>
      {note && <p className="max-w-sm text-[15px] text-ink2">{note}</p>}
      {children}
    </div>
  );
}

export const Loading = () => (
  <div role="status" aria-label="Loading" className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
    {[0, 1, 2].map((i) => <div key={i} className="h-48 animate-pulse rounded-[28px] bg-track" />)}
  </div>
);

export function Dialog({ open, onClose, title, kind = 'box', children }: { open: boolean; onClose: () => void; title: string; kind?: 'box' | 'sheet'; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);
  return (
    // A click on the dialog element itself is a click on the backdrop.
    <dialog ref={ref} className={kind} aria-label={title} onClose={onClose} onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="flex min-h-full flex-col gap-4 p-5 pb-[max(20px,env(safe-area-inset-bottom))] lg:p-6">
        <div className="flex items-center justify-between gap-3">
          <h2>{title}</h2>
          <button type="button" className="btn-quiet h-11" onClick={onClose}>Close</button>
        </div>
        {children}
      </div>
    </dialog>
  );
}

export function Confirm({ open, title, note, action, onConfirm, onClose }: { open: boolean; title: string; note: string; action: string; onConfirm: () => void; onClose: () => void }) {
  return (
    <Dialog open={open} onClose={onClose} title={title}>
      <p className="text-[15px] text-ink2">{note}</p>
      <button type="button" className="btn-primary" onClick={() => { onConfirm(); onClose(); }}>{action}</button>
    </Dialog>
  );
}

export function Plate({ value, big }: { value: string; big?: boolean }) {
  return (
    <span className={big ? 'plate plate-big' : 'plate'}>
      <span aria-hidden="true" className="plate-mark"><i />IND</span>
      <span className="plate-number">{formatPlate(value)}</span>
    </span>
  );
}

export function SignInPrompt({ note, title = 'Sign in to continue' }: { note: string; title?: string }) {
  const { pathname, search } = useLocation();
  const next = encodeURIComponent(pathname + search);
  return (
    <Empty title={title} note={note}>
      <span className="flex flex-wrap justify-center gap-2">
        <Link className="btn-primary" to={`/sign-in?mode=up&next=${next}`}>Create account</Link>
        <Link className="btn-quiet" to={`/sign-in?next=${next}`}>Sign in</Link>
      </span>
    </Empty>
  );
}
