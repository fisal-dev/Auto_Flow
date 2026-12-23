/** One clock drives the words, the still pictures and the 3D car, so they never drift apart. */
export interface View { shown: number; drag: number }
type Painter = (view: View) => void;

// Each step holds still for a moment, then moves to the next one.
const settle = (raw: number) => {
  const i = Math.floor(raw);
  const t = Math.min(1, Math.max(0, (raw - i - 0.14) / 0.72));
  return i + t * t * (3 - 2 * t);
};

export function createTour(tour: HTMLElement, stage: HTMLElement) {
  const panels = [...tour.querySelectorAll<HTMLElement>('[data-panel]')];
  const stills = [...tour.querySelectorAll<HTMLElement>('[data-still]')];
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let painter: Painter | null = null;
  let progress = 0, shown = 0, drag = 0, dragV = 0, last = 0, raf = 0, down = false, x = 0;

  function paint() {
    panels.forEach((el, i) => {
      const d = shown - i;
      const vis = Math.min(1, Math.max(0, 1 - (Math.abs(d) - 0.12) / 0.3));
      el.style.opacity = String(vis);
      el.style.visibility = vis ? 'visible' : 'hidden';
      el.style.transform = still ? '' : `translate3d(0, ${-d * 90}px, 0)`;
    });
    stills.forEach((el, i) => { el.style.opacity = String(Math.max(0, 1 - Math.abs(shown - i) * 1.6)); });
  }

  function tick(now: number) {
    raf = 0;
    const dt = Math.min(0.05, (now - (last || now - 16)) / 1000);
    last = now;
    shown = still ? progress : shown + (progress - shown) * (1 - Math.exp(-dt * 6.5));
    if (Math.abs(progress - shown) < 0.0005) shown = progress;
    if (!down) { drag += dragV; dragV *= Math.exp(-dt * 4.5); }
    paint();
    painter?.({ shown, drag });
    if (shown !== progress || (painter && Math.abs(dragV) > 0.0004)) wake();
    else last = 0;
  }
  const wake = () => { if (!raf) raf = requestAnimationFrame(tick); };

  function scroll() {
    const step = (tour.offsetHeight - stage.clientHeight) / (panels.length - 1);
    if (step <= 0) return;
    const next = settle(Math.min(panels.length - 1, Math.max(0, -tour.getBoundingClientRect().top / step)));
    if (Math.abs(next - progress) > 0.02) { dragV = 0; drag *= 0.9; }
    progress = next;
    wake();
  }
  const press = (e: PointerEvent) => {
    if ((e.target as Element).closest('a,button')) return;
    down = true; x = e.clientX; dragV = 0;
  };
  const move = (e: PointerEvent) => {
    if (!down || !painter) return;
    dragV = (e.clientX - x) * 0.006; drag += dragV; x = e.clientX;
    wake();
  };
  const release = () => { down = false; wake(); };

  addEventListener('scroll', scroll, { passive: true });
  addEventListener('resize', scroll);
  tour.addEventListener('pointerdown', press);
  addEventListener('pointermove', move);
  addEventListener('pointerup', release);
  addEventListener('pointercancel', release);
  paint();
  scroll();

  return {
    wake,
    /** Hands the 3D car to the clock. */
    attach(next: Painter) { painter = next; wake(); },
    detach() { painter = null; },
    stop() {
      cancelAnimationFrame(raf);
      removeEventListener('scroll', scroll);
      removeEventListener('resize', scroll);
      tour.removeEventListener('pointerdown', press);
      removeEventListener('pointermove', move);
      removeEventListener('pointerup', release);
      removeEventListener('pointercancel', release);
    },
  };
}
export type Tour = ReturnType<typeof createTour>;
