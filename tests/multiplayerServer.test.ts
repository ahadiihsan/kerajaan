import { describe, it, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import WebSocket from 'ws';
import { HOUSE_BUILD_MS } from '../src/world/HouseConstruction.ts';
import { MultiplayerServer } from '../server/multiplayerServer.ts';

function connectClient(port: number): Promise<{ ws: WebSocket; messages: any[] }> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}`);
    const messages: any[] = [];
    ws.on('message', (raw) => messages.push(JSON.parse(raw.toString())));
    ws.on('open', () => resolve({ ws, messages }));
    ws.on('error', reject);
  });
}

async function waitFor(messages: any[], predicate: (m: any) => boolean, timeoutMs = 2000): Promise<any> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const found = messages.find(predicate);
    if (found) return found;
    await new Promise((r) => setTimeout(r, 15));
  }
  throw new Error('Timed out waiting for WebSocket message');
}

describe('MultiplayerServer cooperative integration', () => {
  let server: MultiplayerServer | null = null;

  afterEach(() => {
    server?.stop();
    server = null;
  });

  it('syncs chat, tree chopping, wood looting, and cooperative house building across two clients', async () => {
    const port = 31991;
    let now = 1_000;
    server = new MultiplayerServer({ port }, () => now);

    const c1 = await connectClient(port);
    const w1 = await waitFor(c1.messages, (m) => m.type === 'welcome');
    assert.match(w1.player.name, /^Traveler \d{4}$/);

    const c2 = await connectClient(port);
    const w2 = await waitFor(c2.messages, (m) => m.type === 'welcome');
    assert.equal(w2.existingPlayers.length, 1);

    // Chat broadcast
    c1.ws.send(JSON.stringify({ type: 'chat', text: 'Let us build together!' }));
    const chatOnC2 = await waitFor(c2.messages, (m) => m.type === 'player_chat');
    assert.equal(chatOnC2.text, 'Let us build together!');
    assert.equal(chatOnC2.name, w1.player.name);

    // Client 1 chops tree #12 three times -> drops 3 wood
    for (let k = 0; k < 3; k++) {
      c1.ws.send(JSON.stringify({ type: 'tree_hit', treeIndex: 12, i: 10, j: 12 }));
    }
    const felled = await waitFor(c2.messages, (m) => m.type === 'tree_updated' && m.hits === 3);
    assert.ok(felled.drop?.id);

    // Client 2 loots the dropped wood; duplicate loot by Client 1 is ignored
    const dropId = felled.drop.id;
    c2.ws.send(JSON.stringify({ type: 'wood_loot', dropId }));
    const looted = await waitFor(c1.messages, (m) => m.type === 'wood_looted' && m.dropId === dropId);
    assert.equal(looted.playerId, w2.id);
    assert.equal(looted.quantity, 3);

    // Client 1 places blueprint; Client 1 & Client 2 each deposit 3 wood -> house completed
    c1.ws.send(JSON.stringify({ type: 'blueprint_place', i: 28, j: 40, roof: '#b4532f' }));
    await waitFor(c2.messages, (m) => m.type === 'blueprint_placed' && m.i === 28 && m.j === 40);

    c1.ws.send(JSON.stringify({ type: 'wood_deposit', amount: 3 }));
    await waitFor(c2.messages, (m) => m.type === 'wood_deposited' && m.stored === 3);

    c2.ws.send(JSON.stringify({ type: 'wood_deposit', amount: 3 }));
    const started = await waitFor(c1.messages, (m) => m.type === 'wood_deposited' && m.stored === 6);
    assert.equal(started.completesAt, now + HOUSE_BUILD_MS);
    const late = await connectClient(port);
    const welcome = await waitFor(late.messages, (m) => m.type === 'welcome');
    assert.equal(welcome.worldState.buildingSite.roof, '#b4532f');
    assert.equal(welcome.worldState.buildingSite.completesAt, started.completesAt);
    assert.equal(welcome.worldState.completedHouses.length, 0);

    now += HOUSE_BUILD_MS;
    const built = await waitFor(c1.messages, (m) => m.type === 'house_completed');
    assert.equal(built.i, 28);
    assert.equal(built.j, 40);
    assert.equal(built.roof, '#b4532f');
    late.ws.close();

    c1.ws.close();
    c2.ws.close();
  });

  it('lets the builder destroy an unfinished blueprint and makes its wood lootable', async () => {
    const port = 31993;
    let now = 1_000;
    server = new MultiplayerServer({ port }, () => now);
    const builder = await connectClient(port);
    const visitor = await connectClient(port);
    await waitFor(builder.messages, (m) => m.type === 'welcome');
    await waitFor(visitor.messages, (m) => m.type === 'welcome');

    builder.ws.send(JSON.stringify({ type: 'blueprint_place', i: 28, j: 40, ownerToken: 'room-owner' }));
    const site = await waitFor(visitor.messages, (m) => m.type === 'blueprint_placed');
    visitor.ws.send(JSON.stringify({ type: 'blueprint_destroy', id: site.id, ownerToken: 'room-owner' }));
    await waitFor(visitor.messages, (m) => m.type === 'action_rejected' && m.action === 'blueprint_destroy');

    visitor.ws.send(JSON.stringify({ type: 'wood_deposit', amount: 6, siteId: site.id }));
    await waitFor(builder.messages, (m) => m.type === 'wood_deposited' && m.stored === 6);
    builder.ws.send(JSON.stringify({ type: 'blueprint_destroy', id: site.id }));
    const removed = await waitFor(visitor.messages, (m) => m.type === 'blueprint_destroyed');
    assert.equal(removed.id, site.id);
    assert.deepEqual({ ...removed.drop, id: undefined }, { id: undefined, i: 28, j: 42, quantity: 6 });

    now += HOUSE_BUILD_MS;
    builder.ws.send(JSON.stringify({ type: 'blueprint_place', i: 28, j: 40 }));
    const replacement = await waitFor(builder.messages, (m) => m.type === 'blueprint_placed' && m.id !== site.id);
    builder.ws.send(JSON.stringify({ type: 'blueprint_destroy', id: site.id }));
    await waitFor(builder.messages, (m) => m.type === 'action_rejected' && m.action === 'blueprint_destroy');
    visitor.ws.send(JSON.stringify({ type: 'wood_deposit', amount: 3, siteId: site.id }));
    await waitFor(visitor.messages, (m) => m.type === 'action_rejected' && m.action === 'wood_deposit');
    visitor.ws.send(JSON.stringify({ type: 'wood_deposit', amount: 1, siteId: replacement.id }));
    await waitFor(builder.messages, (m) => m.type === 'wood_deposited' && m.stored === 1);
    assert.equal(builder.messages.some((m) => m.type === 'house_completed'), false);

    visitor.ws.send(JSON.stringify({ type: 'wood_loot', dropId: removed.drop.id }));
    const looted = await waitFor(builder.messages, (m) => m.type === 'wood_looted');
    assert.equal(looted.quantity, 6);
  });

  it('syncs player room locations and broadcasts owner-validated room_update', async () => {
    const port = 31992;
    let now = 1_000;
    server = new MultiplayerServer({ port }, () => now);

    const c1 = await connectClient(port);
    const w1 = await waitFor(c1.messages, (m) => m.type === 'welcome');
    assert.equal(w1.player.location, 'village');

    const c2 = await connectClient(port);
    await waitFor(c2.messages, (m) => m.type === 'welcome');

    // Client 1 builds a house with ownerToken
    c1.ws.send(JSON.stringify({ type: 'blueprint_place', i: 28, j: 40, ownerToken: 'tok_c1' }));
    await waitFor(c2.messages, (m) => m.type === 'blueprint_placed');
    c1.ws.send(JSON.stringify({ type: 'wood_deposit', amount: 6 }));
    await waitFor(c2.messages, (m) => m.type === 'wood_deposited' && m.stored === 6);
    now += HOUSE_BUILD_MS;
    const built = await waitFor(c2.messages, (m) => m.type === 'house_completed');
    assert.match(built.id, /^house_28_40_/);

    // Client 1 enters the house room -> state_sync shows location
    c1.ws.send(JSON.stringify({ type: 'set_location', location: `room:${built.id}` }));
    const syncInRoom = await waitFor(
      c2.messages,
      (m) => m.type === 'state_sync' && m.players.some((p: any) => p.id === w1.id && p.location === `room:${built.id}`)
    );
    assert.ok(syncInRoom);

    // Client 2 cannot edit Client 1's room
    c2.ws.send(
      JSON.stringify({
        type: 'room_update',
        houseId: built.id,
        ownerToken: 'tok_c2',
        layout: built.room,
      })
    );
    const rejected = await waitFor(c2.messages, (m) => m.type === 'action_rejected' && m.action === 'room_update');
    assert.ok(rejected.message);

    // Client 1 updates room -> Client 2 receives room_updated
    const updatedLayout = { ...built.room, floorStyle: 'tavern' };
    c1.ws.send(
      JSON.stringify({
        type: 'room_update',
        houseId: built.id,
        ownerToken: 'tok_c1',
        layout: updatedLayout,
      })
    );
    const broadcast = await waitFor(c2.messages, (m) => m.type === 'room_updated' && m.houseId === built.id);
    assert.equal(broadcast.layout.floorStyle, 'tavern');

    const send = (client: typeof c1, message: object) => client.ws.send(JSON.stringify(message));
    assert.equal(built.canManage, false);
    assert.equal((await waitFor(c1.messages, (m) => m.type === 'house_completed')).canManage, true);

    send(c1, { type: 'set_location', location: 'village' });
    send(c1, { type: 'house_move', id: built.id, i: 50, j: 35 });
    await waitFor(c1.messages, (m) => m.action === 'house_move' && /entrance/.test(m.message));

    send(c2, { type: 'update', x: 6.5, z: 20.5, location: 'village' });
    send(c2, { type: 'house_destroy', id: built.id, ownerToken: 'tok_c1' });
    await waitFor(c2.messages, (m) => m.action === 'house_destroy' && /owner/.test(m.message));

    send(c2, { type: 'set_location', location: `room:${built.id}` });
    await waitFor(c1.messages, (m) => m.type === 'state_sync' &&
      m.players.some((player: any) => player.id !== w1.id && player.location === `room:${built.id}`));
    send(c1, { type: 'update', x: 6.5, z: 20.5, location: 'village' });
    send(c1, { type: 'house_destroy', id: built.id });
    await waitFor(c1.messages, (m) => m.action === 'house_destroy' && /left the house/.test(m.message));

    send(c2, { type: 'update', x: 0.5, z: 0.5, location: 'village' });
    await waitFor(c1.messages, (m) => m.type === 'state_sync' &&
      m.players.some((player: any) => player.id !== w1.id && player.x === 0.5 && player.location === 'village'));
    send(c1, { type: 'house_move', id: built.id, i: 44, j: 42 });
    await waitFor(c1.messages, (m) => m.action === 'house_move' && /clear, flat/.test(m.message));
    send(c1, { type: 'house_move', id: built.id, i: 50, j: 35 });
    const moved = await waitFor(c2.messages, (m) => m.type === 'house_moved');
    assert.deepEqual(moved, { type: 'house_moved', id: built.id, i: 50, j: 35 });

    const late = await connectClient(port);
    const afterMove = (await waitFor(late.messages, (m) => m.type === 'welcome')).worldState;
    assert.deepEqual(afterMove.completedHouses.map((h: any) => [h.id, h.i, h.j, h.roof]), [[built.id, 50, 35, built.roof]]);
    assert.equal(afterMove.rooms[built.id].floorStyle, 'tavern');

    send(c1, { type: 'update', x: 28.5, z: 15.5, location: 'village' });
    send(c1, { type: 'house_destroy', id: built.id });
    await waitFor(late.messages, (m) => m.type === 'house_destroyed' && m.id === built.id);
    const final = await connectClient(port);
    const afterRemoval = (await waitFor(final.messages, (m) => m.type === 'welcome')).worldState;
    assert.deepEqual(afterRemoval.completedHouses, []);
    assert.equal(afterRemoval.rooms[built.id], undefined);
    late.ws.close();
    final.ws.close();

    c1.ws.close();
    c2.ws.close();
  });
});
