import { createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';

export interface GuestIdentity {
  name: string;
}

interface GuestPayload extends GuestIdentity {
  v: 1;
  kind: 'guest';
  exp: number;
}

const TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000;
let fallbackSecret: string | null = null;

export function authSecret(): string {
  const configured = process.env.AUTH_SECRET?.trim();
  if (configured) return configured;
  if (!fallbackSecret) fallbackSecret = randomBytes(32).toString('hex');
  return fallbackSecret;
}

function sign(data: string, secret: string): string {
  return createHmac('sha256', secret).update(data).digest('base64url');
}

function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

export function signGuestToken(identity: GuestIdentity, secret = authSecret()): string {
  const payload: GuestPayload = {
    v: 1,
    kind: 'guest',
    exp: Date.now() + TOKEN_TTL_MS,
    name: identity.name,
  };
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return `${body}.${sign(body, secret)}`;
}

export function verifyGuestToken(token: string, secret = authSecret()): GuestIdentity | null {
  const dot = token.indexOf('.');
  if (dot <= 0 || dot !== token.lastIndexOf('.')) return null;
  const body = token.slice(0, dot);
  const signature = token.slice(dot + 1);
  if (!safeEqual(signature, sign(body, secret))) return null;

  let payload: unknown;
  try {
    payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
  if (!payload || typeof payload !== 'object') return null;
  const p = payload as Partial<GuestPayload>;
  if (p.v !== 1 || p.kind !== 'guest') return null;
  if (typeof p.exp !== 'number' || p.exp <= Date.now()) return null;
  if (typeof p.name !== 'string' || p.name.length === 0 || p.name.length > 40) return null;
  return { name: p.name };
}

export function createGuestName(): string {
  return `Traveler ${randomInt(1000, 10000)}`;
}
