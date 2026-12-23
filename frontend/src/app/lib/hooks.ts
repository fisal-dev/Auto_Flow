import { useCallback, useEffect, useRef, useState } from 'react';

export const message = (error: unknown) => (error instanceof Error ? error.message : 'Something broke on our side. Wait a minute and try again.');

/** Loads data, and reloads every `every` ms while the tab is visible. */
export function useLoad<T>(load: () => Promise<T>, key: string, every?: number) {
  const [data, setData] = useState<T>();
  const [error, setError] = useState('');
  const loader = useRef(load);
  loader.current = load;
  const latest = useRef(0);

  const reload = useCallback(async () => {
    const run = ++latest.current;
    try {
      const next = await loader.current();
      if (run !== latest.current) return; // an older, slower answer
      setData(next);
      setError('');
    } catch (err) {
      if (run === latest.current) setError(message(err));
    }
  }, []);

  useEffect(() => {
    setData(undefined);
    setError('');
    void reload();
    if (!every) return;
    const timer = setInterval(() => { if (!document.hidden) void reload(); }, every);
    return () => { clearInterval(timer); latest.current++; };
  }, [key, every, reload]);

  return { data, error, reload };
}

/** Runs one action at a time and keeps its error for the screen. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const running = useRef(false);
  const run = useCallback(async (action: () => Promise<unknown>) => {
    if (running.current) return false;
    running.current = true;
    setBusy(true);
    setError('');
    try {
      await action();
      return true;
    } catch (err) {
      setError(message(err));
      return false;
    } finally {
      running.current = false;
      setBusy(false);
    }
  }, []);
  const clear = useCallback(() => setError(''), []);
  return { busy, error, run, clear };
}
