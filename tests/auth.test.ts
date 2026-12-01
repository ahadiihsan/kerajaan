import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import WebSocket from 'ws';
import { handleAuthRequest, isAuthRequest } from '../server/auth/httpApi.ts';
import { MultiplayerServer } from '../server/multiplayerServer.ts';
import { HOUSE_BUILD_MS } from '../src/world/HouseConstruction.ts';
import { closePool, getPool } from '../server/db.ts';
import { runMigrations } from '../server/migrations.ts';
import { hashPassword, verifyPassword } from '../server/auth/password.ts';

const PORT = 32011;

let http: Server;
let game: MultiplayerServer;
let gameTime = 1_000;

function api(path: string, init: { method?: string; body?: unknown; token?: string } = {}) {
  return fetch(`http://127.0.0.1:${PORT}/api/auth${path}`, {
    method: init.method ?? 'GET',
    headers: {
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      ...(init.token ? { Authorization: `Bearer ${init.token}` } : {}),
    },
    body: init.body ? JSON.stringify(init.body) : undefined,
  });
}

function openSocket(token?: string): Promise<{ ws: WebSocket; messages: any[] }> {
  const url = token ? `ws://127.0.0.1:${PORT}/ws?token=${encodeURIComponent(token)}` : `ws://127.0.0.1:${PORT}/ws`;
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    const messages: any[] = [];
    ws.on('message', (raw) => messages.push(JSON.parse(raw.toString())));
    ws.on('open', () => resolve({ ws, messages }));
    ws.on('error', reject);
  });
}

async function waitFor(messages: any[], predicate: (m: any) => boolean, timeoutMs = 3000): Promise<any> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const found = messages.find(predicate);
    if (found) return found;
    await new Promise((r) => setTimeout(r, 15));
  }
  throw new Error('Timed out waiting for message');
}

before(async () => {
  await runMigrations();
  game = new MultiplayerServer({ noServer: true }, () => gameTime);
  http = createServer((req, res) => {
    if (isAuthRequest(req)) {
      void handleAuthRequest(req, res);
      return;
    }
    res.statusCode = 404;
    res.end();
  });
  http.on('upgrade', (req, socket, head) => {
    if (req.url?.startsWith('/ws')) {
      game.wss.handleUpgrade(req, socket, head, (ws) => game.wss.emit('connection', ws, req));
    }
  });
  await new Promise<void>((resolve) => http.listen(PORT, resolve));
});

after(async () => {
  game.stop();
  await new Promise<void>((resolve) => http.close(() => resolve()));
  await closePool();
});

describe('password hashing', () => {
  it('round-trips and rejects wrong passwords', async () => {
    const hash = await hashPassword('correct horse battery');
    assert.ok(await verifyPassword('correct horse battery', hash));
    assert.equal(await verifyPassword('wrong', hash), false);
    assert.notEqual(hash, await hashPassword('correct horse battery'));
  });
});

describe('auth flow', () => {
  it('creates a guest with a random Traveler name', async () => {
    const res = await api('/guest', { method: 'POST' });
    assert.equal(res.status, 201);
    const body = await res.json();
    assert.equal(body.identity.kind, 'guest');
    assert.equal(body.identity.role, 'player');
    assert.match(body.identity.name, /^Traveler \d{4}$/);
    assert.ok(body.token.startsWith('g1.'));
  });

  it('registers, blocks duplicates, rejects mismatched passwords, then logs in', async () => {
    const username = `knight_${Date.now()}`;
    const payload = {
      username,
      password: 'swordfish123',
      passwordConfirmation: 'swordfish123',
      role: 'admin',
    };
    const res = await api('/register', { method: 'POST', body: payload });
    assert.equal(res.status, 201);
    const body = await res.json();
    assert.equal(body.identity.kind, 'account');
    assert.equal(body.identity.role, 'player');
    assert.equal(body.identity.name, username);
    assert.equal('gender' in body.identity, false);
    assert.equal('look' in body.identity, false);
    assert.ok(body.token.startsWith('s1.'));

    const dup = await api('/register', { method: 'POST', body: payload });
    assert.equal(dup.status, 409);
    assert.equal((await dup.json()).error.code, 'username_taken');

    const mismatch = await api('/register', {
      method: 'POST',
      body: { ...payload, username: `${username}x`, passwordConfirmation: 'different1' },
    });
    assert.equal(mismatch.status, 400);
    assert.equal((await mismatch.json()).error.code, 'password_mismatch');

    const badLogin = await api('/login', { method: 'POST', body: { username, password: 'nope12345' } });
    assert.equal(badLogin.status, 401);

    const goodLogin = await api('/login', { method: 'POST', body: { username, password: 'swordfish123' } });
    assert.equal(goodLogin.status, 200);
    const session = await goodLogin.json();
    assert.equal(session.identity.name, username);

    const me = await api('/me', { token: session.token });
    assert.equal(me.status, 200);
    const meBody = await me.json();
    assert.equal(meBody.identity.name, username);
    assert.equal(meBody.identity.kind, 'account');

    const renamed = await api('/me', { method: 'PATCH', token: session.token, body: { name: 'Sir Rowan II' } });
    assert.equal(renamed.status, 200);
    const renamedBody = await renamed.json();
    assert.equal(renamedBody.identity.name, 'Sir Rowan II');
    const relogin = await api('/login', { method: 'POST', body: { username, password: 'swordfish123' } });
    assert.equal((await relogin.json()).identity.name, 'Sir Rowan II');

    const badRename = await api('/me', { method: 'PATCH', token: session.token, body: { name: 'x' } });
    assert.equal(badRename.status, 400);

    const anon = await api('/me');
    assert.equal(anon.status, 401);

    const out = await api('/logout', { method: 'POST', token: session.token });
    assert.equal(out.status, 204);
    const afterLogout = await api('/me', { token: session.token });
    assert.equal(afterLogout.status, 401);
  });

  it('re-signs a guest token so guests can rename without an account', async () => {
    const guest = await (await api('/guest', { method: 'POST' })).json();
    const res = await api('/me', { method: 'PATCH', token: guest.token, body: { name: 'Wandering Fox' } });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.identity.name, 'Wandering Fox');
    assert.ok(body.token.startsWith('g1.'));
    assert.notEqual(body.token, guest.token);

    const me = await api('/me', { token: body.token });
    assert.equal((await me.json()).identity.name, 'Wandering Fox');
  });

  it('rejects an anonymous rename', async () => {
    const res = await api('/me', { method: 'PATCH', body: { name: 'Nobody' } });
    assert.equal(res.status, 401);
  });

  it('validates username rules during registration', async () => {
    const short = await api('/register', {
      method: 'POST',
      body: { username: 'ab', password: 'longenough1', passwordConfirmation: 'longenough1' },
    });
    assert.equal(short.status, 400);
  });
});

describe('websocket identity', () => {
  it('uses the account identity from a session token', async () => {
    const username = `ws_${Date.now()}`;
    const reg = await (
      await api('/register', {
        method: 'POST',
        body: {
          username,
          password: 'longenough1',
          passwordConfirmation: 'longenough1',
        },
      })
    ).json();

    const { ws, messages } = await openSocket(reg.token);
    const welcome = await waitFor(messages, (m) => m.type === 'welcome');
    assert.equal(welcome.player.name, username);
    assert.equal('gender' in welcome.player, false);
    assert.equal('look' in welcome.player, false);
    ws.close();
  });

  it('falls back to a guest identity when no token is supplied', async () => {
    const { ws, messages } = await openSocket();
    const welcome = await waitFor(messages, (m) => m.type === 'welcome');
    assert.match(welcome.player.name, /^Traveler \d{4}$/);
    ws.close();
  });

  it('allows only current admins to double the remaining construction pace', async () => {
    const username = `admin_${Date.now()}`;
    const account = await (await api('/register', {
      method: 'POST',
      body: { username, password: 'longenough1' },
    })).json();
    await getPool().query("UPDATE accounts SET role = 'admin' WHERE username = $1", [username]);
    const profile = await (await api('/me', { token: account.token })).json();
    assert.equal(profile.identity.role, 'admin');

    const admin = await openSocket(account.token);
    const guest = await openSocket();
    assert.equal((await waitFor(admin.messages, (m) => m.type === 'welcome')).role, 'admin');
    assert.equal((await waitFor(guest.messages, (m) => m.type === 'welcome')).role, 'player');

    guest.ws.send(JSON.stringify({ type: 'blueprint_place', i: 45, j: 40 }));
    const site = await waitFor(admin.messages, (m) => m.type === 'blueprint_placed');
    guest.ws.send(JSON.stringify({ type: 'wood_deposit', amount: 6, siteId: site.id }));
    const started = await waitFor(admin.messages, (m) => m.type === 'wood_deposited');
    gameTime += 40_000;
    const speedUp = { type: 'construction_speed_up', siteId: site.id, role: 'admin' };
    guest.ws.send(JSON.stringify(speedUp));
    await waitFor(guest.messages, (m) => m.action === 'construction_speed_up' && /Only admins/.test(m.message));
    assert.equal(admin.messages.some((m) => m.type === 'construction_accelerated'), false);

    admin.ws.send(JSON.stringify(speedUp));
    const accelerated = await waitFor(guest.messages, (m) => m.type === 'construction_accelerated');
    assert.equal(accelerated.completesAt, gameTime + (started.completesAt - gameTime) / 2);
    admin.ws.send(JSON.stringify(speedUp));
    await waitFor(admin.messages, (m) => m.action === 'construction_speed_up' && /already running/.test(m.message));

    const late = await openSocket();
    const snapshot = await waitFor(late.messages, (m) => m.type === 'welcome');
    assert.equal(snapshot.worldState.buildingSite.accelerated, true);
    assert.equal(snapshot.worldState.buildingSite.completesAt, accelerated.completesAt);

    await getPool().query("UPDATE accounts SET role = 'player' WHERE username = $1", [username]);
    admin.ws.send(JSON.stringify(speedUp));
    await waitFor(admin.messages, (m) => m.action === 'construction_speed_up' && /Only admins/.test(m.message));
    assert.equal((await waitFor(admin.messages, (m) => m.type === 'role_updated')).role, 'player');

    assert.equal(started.completesAt, 1_000 + HOUSE_BUILD_MS);
    gameTime = accelerated.completesAt;
    await waitFor(late.messages, (m) => m.type === 'house_completed');
    admin.ws.close();
    guest.ws.close();
    late.ws.close();
  });

});
