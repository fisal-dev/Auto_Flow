import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { api, token, whenSignedOut, ApiError } from './api';
import type { Membership, User } from './types';

interface Session {
  ready: boolean;
  user: User | null;
  garages: Membership[];
  offline: string;
  refresh: () => Promise<void>;
  signIn: (newToken: string) => Promise<void>;
  signOut: () => Promise<void>;
}

const Context = createContext<Session | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<Pick<Session, 'ready' | 'user' | 'garages' | 'offline'>>({
    ready: !token.get(), user: null, garages: [], offline: '',
  });
  const clear = useCallback(() => setState({ ready: true, user: null, garages: [], offline: '' }), []);

  const refresh = useCallback(async () => {
    if (!token.get()) return clear();
    try {
      const me = await api<{ user: User; garages: Membership[] }>('/auth/me');
      setState({ ready: true, ...me, offline: '' });
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) clear();
      else setState((s) => ({ ...s, ready: true, offline: err instanceof Error ? err.message : 'Something broke on our side. Wait a minute and try again.' }));
    }
  }, [clear]);

  const signIn = useCallback(async (newToken: string) => {
    token.set(newToken);
    await refresh();
  }, [refresh]);

  const signOut = useCallback(async () => {
    await api('/auth/logout', { method: 'POST' }).catch(() => {});
    token.set(null);
    clear();
  }, [clear]);

  useEffect(() => {
    whenSignedOut(clear);
    void refresh();
  }, [clear, refresh]);

  return <Context.Provider value={{ ...state, refresh, signIn, signOut }}>{children}</Context.Provider>;
}

export function useSession() {
  const session = useContext(Context);
  if (!session) throw new Error('SessionProvider is missing');
  return session;
}
