import { send } from './waking';

const BASE: string = import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:3000/api/v1';
const HEALTH = new URL('/health', BASE).href;
const KEY = 'autoflow.token';

export class ApiError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

// Storage can be blocked by the browser; the site still works, the sign-in just is not remembered.
let memory: string | null = null;
export const token = {
  get(): string | null {
    try { return localStorage.getItem(KEY) ?? memory; } catch { return memory; }
  },
  set(value: string | null) {
    memory = value;
    try {
      if (value) localStorage.setItem(KEY, value);
      else localStorage.removeItem(KEY);
    } catch { /* kept in memory */ }
  },
};

let onSignedOut = () => {};
export const whenSignedOut = (fn: () => void) => { onSignedOut = fn; };

export async function api<T = void>(path: string, options: { method?: string; body?: unknown } = {}): Promise<T> {
  const auth = token.get();
  let res: Response;
  try {
    res = await send(BASE + path, {
      method: options.method ?? (options.body === undefined ? 'GET' : 'POST'),
      headers: {
        ...(options.body !== undefined && { 'Content-Type': 'application/json' }),
        ...(auth && { Authorization: `Bearer ${auth}` }),
      },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    }, HEALTH);
  } catch {
    throw new ApiError(0, 'We can’t reach AutoFlow. Check your internet connection and try again.');
  }
  if (res.status === 204) return undefined as T;
  const data: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    if (res.status === 401 && auth) {
      token.set(null);
      onSignedOut();
    }
    const message = data && typeof data === 'object' && 'message' in data ? String(data.message) : 'Something broke on our side. Wait a minute and try again.';
    throw new ApiError(res.status, message);
  }
  return data as T;
}
