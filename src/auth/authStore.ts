import type { AuthSession, PlayerIdentity } from './types';

const STORAGE_KEY = 'kerajaan.session.v1';

interface StoredSession {
  token: string;
  identity: PlayerIdentity;
}

function readStorage(): StoredSession | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed.token === 'string' && parsed.identity) return parsed as StoredSession;
  } catch {
    // Corrupt or unavailable storage falls back to a fresh guest.
  }
  return null;
}

export class AuthError extends Error {
  constructor(
    public readonly code: string,
    message: string
  ) {
    super(message);
  }
}

async function request<T>(path: string, init: RequestInit & { token?: string } = {}): Promise<T> {
  const { token, headers, ...rest } = init;
  let res: Response;
  try {
    res = await fetch(`/api/auth${path}`, {
      ...rest,
      headers: {
        ...(rest.body ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...headers,
      },
    });
  } catch {
    throw new AuthError('network', 'Cannot reach the server. Check your connection and try again.');
  }

  if (res.status === 204) return undefined as T;

  let data: any = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }

  if (!res.ok) {
    const error = data?.error;
    throw new AuthError(error?.code ?? 'request_failed', error?.message ?? 'Something went wrong. Try again.');
  }
  return data as T;
}

class AuthStore {
  private session: StoredSession | null = readStorage();

  public get identity(): PlayerIdentity | null {
    return this.session?.identity ?? null;
  }

  public get token(): string | null {
    return this.session?.token ?? null;
  }

  public get isSignedIn(): boolean {
    return this.session !== null;
  }

  private persist(session: AuthSession): AuthSession {
    this.session = { token: session.token, identity: session.identity };
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.session));
    } catch {
      // Storage can be full or blocked; the session still lives in memory.
    }
    return session;
  }

  public clear(): void {
    this.session = null;
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore storage failures on sign-out.
    }
  }

  public async playAsGuest(): Promise<AuthSession> {
    return this.persist(await request<AuthSession>('/guest', { method: 'POST' }));
  }

  public async register(input: {
    username: string;
    password: string;
    passwordConfirmation: string;
  }): Promise<AuthSession> {
    return this.persist(await request<AuthSession>('/register', { method: 'POST', body: JSON.stringify(input) }));
  }

  public async login(input: { username: string; password: string }): Promise<AuthSession> {
    return this.persist(await request<AuthSession>('/login', { method: 'POST', body: JSON.stringify(input) }));
  }

  public async logout(): Promise<void> {
    const token = this.session?.token;
    if (token) {
      await request('/logout', { method: 'POST', token });
    }
    this.clear();
  }

  public async rename(name: string): Promise<AuthSession> {
    const token = this.session?.token;
    if (!token) throw new AuthError('unauthenticated', 'Not signed in.');
    return this.persist(await request<AuthSession>('/me', { method: 'PATCH', token, body: JSON.stringify({ name }) }));
  }

  public async refresh(): Promise<PlayerIdentity | null> {
    if (!this.session) return null;
    try {
      const { identity } = await request<{ identity: PlayerIdentity }>('/me', { token: this.session.token });
      this.session.identity = identity;
      return identity;
    } catch (err) {
      if (err instanceof AuthError && err.code === 'unauthenticated') {
        this.clear();
        return null;
      }
      return this.session.identity;
    }
  }
}

export const authStore = new AuthStore();
