import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { getPool } from '../db';
import { hashPassword, verifyPassword } from './password';
import { createGuestName, signGuestToken, verifyGuestToken } from './guestToken';
import type { PlayerIdentity, PlayerRole } from '../../src/auth/types';

export type { PlayerIdentity };

export interface AuthSession {
  token: string;
  identity: PlayerIdentity;
}

export class AuthFailure extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string
  ) {
    super(message);
  }
}

const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const USERNAME_RE = /^[a-zA-Z0-9_]{3,24}$/;
const PASSWORD_MIN = 8;
const PASSWORD_MAX = 200;
const NAME_MIN = 2;
const NAME_MAX = 20;

interface AccountRow {
  id: string;
  username: string;
  display_name: string;
  password_hash: string;
  role: PlayerRole;
}

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

function normalizeUsername(value: unknown): string {
  if (typeof value !== 'string') {
    throw new AuthFailure(400, 'invalid_username', 'Enter a username.');
  }
  const username = value.trim();
  if (!USERNAME_RE.test(username)) {
    throw new AuthFailure(
      400,
      'invalid_username',
      'Usernames are 3–24 characters and use only letters, numbers, and underscores.'
    );
  }
  return username;
}

function normalizePassword(value: unknown): string {
  if (typeof value !== 'string') {
    throw new AuthFailure(400, 'invalid_password', 'Enter a password.');
  }
  if (value.length < PASSWORD_MIN || value.length > PASSWORD_MAX) {
    throw new AuthFailure(400, 'invalid_password', `Passwords must be ${PASSWORD_MIN}–${PASSWORD_MAX} characters.`);
  }
  return value;
}

function normalizePlayerName(value: unknown): string {
  if (typeof value !== 'string') {
    throw new AuthFailure(400, 'invalid_name', 'Choose the name your traveler will go by.');
  }
  const name = value.replace(/[\x00-\x1f\x7f]/g, '').trim();
  if (name.length < NAME_MIN || name.length > NAME_MAX) {
    throw new AuthFailure(400, 'invalid_name', `Traveler names are ${NAME_MIN}–${NAME_MAX} characters.`);
  }
  return name;
}

function accountIdentity(row: AccountRow): PlayerIdentity {
  return {
    kind: 'account',
    role: row.role,
    name: row.display_name,
    accountId: row.id,
    username: row.username,
  };
}

async function createSession(accountId: string): Promise<string> {
  const token = `s1.${randomBytes(32).toString('base64url')}`;
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
  const pool = getPool();
  await pool.query('DELETE FROM sessions WHERE account_id = $1 AND expires_at <= now()', [accountId]);
  await pool.query('INSERT INTO sessions (token_hash, account_id, expires_at) VALUES ($1, $2, $3)', [
    hashToken(token),
    accountId,
    expiresAt,
  ]);
  return token;
}

export function createGuestSession(): AuthSession {
  const identity: PlayerIdentity = {
    kind: 'guest',
    role: 'player',
    name: createGuestName(),
  };
  const token = `g1.${signGuestToken(identity)}`;
  return { token, identity };
}

export async function registerAccount(input: {
  username?: unknown;
  password?: unknown;
  passwordConfirmation?: unknown;
}): Promise<AuthSession> {
  const username = normalizeUsername(input.username);
  const password = normalizePassword(input.password);
  if (input.passwordConfirmation !== undefined && input.passwordConfirmation !== password) {
    throw new AuthFailure(400, 'password_mismatch', 'The passwords do not match.');
  }
  const passwordHash = await hashPassword(password);
  const id = randomUUID();

  const pool = getPool();
  const result = await pool.query<AccountRow>(
    `INSERT INTO accounts (id, username, display_name, password_hash)
     VALUES ($1, $2, $2, $3)
     RETURNING id, username, display_name, password_hash, role`,
    [id, username, passwordHash]
  ).catch((err: { code?: string }) => {
    if (err.code === '23505') {
      throw new AuthFailure(409, 'username_taken', 'That username is already taken.');
    }
    throw err;
  });

  const row = result.rows[0];
  return { token: await createSession(row.id), identity: accountIdentity(row) };
}

export async function login(input: { username?: unknown; password?: unknown }): Promise<AuthSession> {
  const username = normalizeUsername(input.username);
  const password = normalizePassword(input.password);
  const pool = getPool();
  const result = await pool.query<AccountRow>(
    `SELECT id, username, display_name, password_hash, role
     FROM accounts WHERE lower(username) = lower($1) LIMIT 1`,
    [username]
  );
  const row = result.rows[0];
  if (!row || !(await verifyPassword(password, row.password_hash))) {
    throw new AuthFailure(401, 'invalid_credentials', 'Incorrect username or password.');
  }
  return { token: await createSession(row.id), identity: accountIdentity(row) };
}

export async function logout(token: string): Promise<void> {
  if (!token.startsWith('s1.')) return;
  await getPool().query('DELETE FROM sessions WHERE token_hash = $1', [hashToken(token)]);
}

export async function renamePlayer(
  token: string | null | undefined,
  input: { name?: unknown }
): Promise<{ token: string; identity: PlayerIdentity }> {
  if (!token) throw new AuthFailure(401, 'unauthenticated', 'Not signed in.');
  const name = normalizePlayerName(input.name);

  if (token.startsWith('s1.')) {
    const pool = getPool();
    const result = await pool.query<AccountRow>(
      `UPDATE accounts a SET display_name = $2
       FROM sessions s
       WHERE s.token_hash = $1 AND s.expires_at > now() AND a.id = s.account_id
       RETURNING a.id, a.username, a.display_name, a.password_hash, a.role`,
      [hashToken(token), name]
    );
    const row = result.rows[0];
    if (!row) throw new AuthFailure(401, 'unauthenticated', 'Your session expired. Sign in again.');
    return { token, identity: accountIdentity(row) };
  }

  if (token.startsWith('g1.')) {
    const guest = verifyGuestToken(token.slice(3));
    if (!guest) throw new AuthFailure(401, 'unauthenticated', 'Your guest session expired. Reload the page.');
    const identity: PlayerIdentity = { ...guest, kind: 'guest', role: 'player', name };
    return { token: `g1.${signGuestToken(identity)}`, identity };
  }

  throw new AuthFailure(401, 'unauthenticated', 'Not signed in.');
}

async function identityFromSession(token: string): Promise<PlayerIdentity | null> {
  const pool = getPool();
  const result = await pool.query<AccountRow>(
    `SELECT a.id, a.username, a.display_name, a.password_hash, a.role
     FROM sessions s
     JOIN accounts a ON a.id = s.account_id
     WHERE s.token_hash = $1 AND s.expires_at > now()
     LIMIT 1`,
    [hashToken(token)]
  );
  const row = result.rows[0];
  return row ? accountIdentity(row) : null;
}

export async function resolveToken(token: string | null | undefined): Promise<PlayerIdentity | null> {
  if (!token) return null;
  if (token.startsWith('g1.')) {
    const guest = verifyGuestToken(token.slice(3));
    return guest ? { ...guest, kind: 'guest', role: 'player' } : null;
  }
  if (token.startsWith('s1.')) return identityFromSession(token);
  return null;
}
