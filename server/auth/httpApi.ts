import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  AuthFailure,
  createGuestSession,
  login,
  logout,
  registerAccount,
  renamePlayer,
  resolveToken,
} from './authService';

const MAX_BODY_BYTES = 8 * 1024;

interface ApiResult {
  status: number;
  body: unknown;
}

function readJson(req: IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(new AuthFailure(413, 'payload_too_large', 'Request body is too large.'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      if (!raw.trim()) return resolve({});
      try {
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          return reject(new AuthFailure(400, 'invalid_json', 'Expected a JSON object.'));
        }
        resolve(parsed as Record<string, unknown>);
      } catch {
        reject(new AuthFailure(400, 'invalid_json', 'Malformed JSON body.'));
      }
    });
    req.on('error', reject);
  });
}

function bearerToken(req: IncomingMessage): string | null {
  const auth = req.headers.authorization;
  if (auth && auth.toLowerCase().startsWith('bearer ')) return auth.slice(7).trim() || null;
  return null;
}

async function route(req: IncomingMessage): Promise<ApiResult> {
  const url = new URL(req.url ?? '/', 'http://localhost');
  const path = url.pathname.replace(/^\/api\/auth/, '') || '/';
  const method = req.method ?? 'GET';

  if (method === 'POST' && path === '/guest') {
    const session = createGuestSession();
    return { status: 201, body: session };
  }

  if (method === 'POST' && path === '/register') {
    const body = await readJson(req);
    return { status: 201, body: await registerAccount(body) };
  }

  if (method === 'POST' && path === '/login') {
    const body = await readJson(req);
    return { status: 200, body: await login(body) };
  }

  if (method === 'POST' && path === '/logout') {
    const token = bearerToken(req);
    if (token) await logout(token);
    return { status: 204, body: null };
  }

  if (method === 'GET' && path === '/me') {
    const identity = await resolveToken(bearerToken(req));
    if (!identity) throw new AuthFailure(401, 'unauthenticated', 'Not signed in.');
    return { status: 200, body: { identity } };
  }

  if (method === 'PATCH' && path === '/me') {
    const body = await readJson(req);
    return { status: 200, body: await renamePlayer(bearerToken(req), body) };
  }

  throw new AuthFailure(404, 'not_found', 'Unknown auth endpoint.');
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  if (status === 204) {
    res.statusCode = 204;
    res.end();
    return;
  }
  const payload = JSON.stringify(body);
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(payload);
}

export async function handleAuthRequest(req: IncomingMessage, res: ServerResponse): Promise<void> {
  try {
    const { status, body } = await route(req);
    sendJson(res, status, body);
  } catch (err) {
    if (err instanceof AuthFailure) {
      sendJson(res, err.status, { error: { code: err.code, message: err.message } });
      return;
    }
    console.error('[auth] unexpected error:', err);
    sendJson(res, 500, { error: { code: 'server_error', message: 'Something went wrong. Try again.' } });
  }
}

export function isAuthRequest(req: IncomingMessage): boolean {
  return (req.url ?? '').startsWith('/api/auth/');
}
