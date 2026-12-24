import { useSyncExternalStore } from 'react';

// The free server sleeps after 15 quiet minutes and takes up to a minute to start again.
// Until it is up, requests are either refused at once or left waiting.
const SLEEPS_AFTER = 14 * 60 * 1000;
const SHOW_AFTER = 4000;
const GIVE_UP_AFTER = 90 * 1000;

let waiting = 0, lastAnswer = -Infinity, waking = false;
let timer: ReturnType<typeof setTimeout> | undefined;
let starting: Promise<void> | null = null;
const listeners = new Set<() => void>();
const set = (next: boolean) => {
  if (waking === next) return;
  waking = next;
  listeners.forEach((tell) => tell());
};
const awake = () => Date.now() - lastAnswer < SLEEPS_AFTER;
const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));

/** Asks the server's health page until it answers. Everyone who needs the server shares one wait. */
function wake(health: string): Promise<void> {
  starting ??= (async () => {
    const until = Date.now() + GIVE_UP_AFTER;
    while (Date.now() < until && navigator.onLine) {
      try {
        const res = await fetch(health, { cache: 'no-store', signal: AbortSignal.timeout(20_000) });
        if (res.ok) { lastAnswer = Date.now(); return; }
      } catch { /* still starting */ }
      set(true);
      await pause(2000);
    }
  })().finally(() => { starting = null; });
  return starting;
}

const refused = (res: Response) => res.status >= 502 && res.status <= 504;

/** Sends one request, waiting for the server first if it is asleep. */
export async function send(url: string, init: RequestInit, health: string): Promise<Response> {
  waiting += 1;
  if (!awake()) timer ??= setTimeout(() => set(true), SHOW_AFTER);
  try {
    // Only reading is safe to repeat, so anything that changes data waits until the server is up.
    const reads = init.method === 'GET';
    if (!reads && !awake()) await wake(health);
    let res = await fetch(url, init).catch((err: unknown) => {
      if (!reads || awake() || !navigator.onLine) throw err;
      return null;
    });
    if (!res || (reads && refused(res))) {
      lastAnswer = -Infinity;
      await wake(health);
      res = await fetch(url, init);
    }
    lastAnswer = Date.now();
    return res;
  } finally {
    waiting -= 1;
    if (!waiting || awake()) {
      clearTimeout(timer);
      timer = undefined;
      set(false);
    }
  }
}

export const useWaking = () => useSyncExternalStore((tell) => { listeners.add(tell); return () => listeners.delete(tell); }, () => waking);
