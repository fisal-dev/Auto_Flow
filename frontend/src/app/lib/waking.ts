import { useSyncExternalStore } from 'react';

// The free server sleeps after 15 quiet minutes and takes up to a minute to start again.
const SLEEPS_AFTER = 14 * 60 * 1000;
const SHOW_AFTER = 4000;

let waiting = 0, lastAnswer = -Infinity, waking = false;
let timer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();
const set = (next: boolean) => {
  if (waking === next) return;
  waking = next;
  listeners.forEach((tell) => tell());
};

/** Follows one request. A slow one only counts as waking up if the server has not answered lately. */
export async function watch<T>(request: Promise<T>): Promise<T> {
  waiting += 1;
  if (Date.now() - lastAnswer > SLEEPS_AFTER) timer ??= setTimeout(() => set(true), SHOW_AFTER);
  try {
    const answer = await request;
    lastAnswer = Date.now();
    return answer;
  } finally {
    waiting -= 1;
    if (!waiting || Date.now() - lastAnswer < SLEEPS_AFTER) {
      clearTimeout(timer);
      timer = undefined;
      set(false);
    }
  }
}

export const useWaking = () => useSyncExternalStore((tell) => { listeners.add(tell); return () => listeners.delete(tell); }, () => waking);
