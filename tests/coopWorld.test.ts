import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { HOUSE_BUILD_MS } from '../src/world/HouseConstruction.ts';
import { CoopWorldStore, HOUSE_WOOD_COST, STRIKES_TO_FELL } from '../server/coopWorld.ts';

describe('CoopWorldStore', () => {
  it('fells a tree on the 3rd hit and drops 3 wood atomically', () => {
    const store = new CoopWorldStore();
    assert.deepEqual(store.hitTree(4, 10, 12), { ok: true, hits: 1 });
    assert.deepEqual(store.hitTree(4, 10, 12), { ok: true, hits: 2 });
    const third = store.hitTree(4, 10, 12);
    assert.equal(third.ok, true);
    assert.equal(third.hits, STRIKES_TO_FELL);
    assert.equal(third.drop?.quantity, 3);

    // Further hits on already-felled tree are ignored
    assert.equal(store.hitTree(4, 10, 12).ok, false);

    // First player to loot succeeds; second player gets null (no duplication)
    const dropId = third.drop!.id;
    const loot1 = store.lootDrop(dropId);
    const loot2 = store.lootDrop(dropId);
    assert.equal(loot1?.quantity, 3);
    assert.equal(loot2, null);
  });

  it('supports cooperative multi-player house construction', () => {
    let now = 1_000;
    const store = new CoopWorldStore(() => now);
    const bp1 = store.placeBlueprint(30, 40, undefined, undefined, '#56637f');
    assert.ok(bp1.ok);
    const id = `house_30_40_${bp1.site.id}`;

    // Competing second blueprint is rejected cleanly
    const bp2 = store.placeBlueprint(35, 40);
    assert.equal(bp2.ok, false);

    // Player A deposits 3 wood, Player B deposits 4 (clamped to 3 remaining)
    const depA = store.depositWood(3);
    assert.equal(depA.ok, true);
    if (depA.ok) {
      assert.equal(depA.accepted, 3);
      assert.equal(depA.stored, 3);
      assert.equal(depA.completesAt, undefined);
    }

    const depB = store.depositWood(4);
    assert.equal(depB.ok, true);
    if (depB.ok) {
      assert.equal(depB.accepted, HOUSE_WOOD_COST - 3);
      assert.equal(depB.stored, HOUSE_WOOD_COST);
      assert.equal(depB.completesAt, now + HOUSE_BUILD_MS);
    }

    assert.equal(store.getSnapshot().buildingSite?.roof, '#56637f');
    assert.equal(store.getRoom(id), undefined);
    assert.equal(store.depositWood(1).ok, false);
    assert.equal(store.placeBlueprint(35, 40).ok, false);
    now += HOUSE_BUILD_MS - 1;
    assert.equal(store.completeHouse(), null);
    now++;
    const completed = store.completeHouse();
    assert.deepEqual(completed?.house, { id, i: 30, j: 40, roof: '#56637f' });
    assert.equal(store.completeHouse(), null);
    const snap = store.getSnapshot();
    assert.equal(snap.buildingSite, null);
    assert.equal(snap.completedHouses.length, 1);

    // Another blueprint can now be placed after completion
    assert.equal(store.placeBlueprint(35, 40).ok, true);
  });

  it('rejects out-of-bounds tree and blueprint coordinates', () => {
    const store = new CoopWorldStore();
    assert.equal(store.hitTree(-1, 10, 10).ok, false);
    assert.equal(store.hitTree(0, 72, 10).ok, false);
    assert.equal(store.placeBlueprint(0, 10).ok, false);
    assert.equal(store.placeBlueprint(10, 70).ok, false);
    assert.equal(store.placeBlueprint(30, 40, undefined, undefined, 'invalid').ok, false);
  });

  it('creates an owned player room on completion and validates room updates', () => {
    let now = 1_000;
    const store = new CoopWorldStore(() => now);
    assert.equal(store.placeBlueprint(30, 40, 'tok_owner', 'Rowan').ok, true);
    const done = store.depositWood(HOUSE_WOOD_COST);
    assert.equal(done.ok, true);
    now += HOUSE_BUILD_MS;
    const completion = store.completeHouse();
    assert.ok(completion);
    const id = completion.house.id;
    const snap = store.getSnapshot();
    const room = snap.rooms[id];
    assert.ok(room);
    assert.equal(room.ownerToken, 'tok_owner');

    const wrongOwner = store.updateRoom(id, 'tok_other', {
      ...room,
      floorStyle: 'brick',
    });
    assert.equal(wrongOwner.ok, false);

    const doorBlocked = store.updateRoom(id, 'tok_owner', {
      ...room,
      items: [{ uid: 'bad', catalogId: 'chair', i: 4, j: 7, rot: 0, surface: 'floor' }],
    });
    assert.equal(doorBlocked.ok, false);

    const badSprite = store.updateRoom(id, 'tok_owner', {
      ...room,
      customSprites: {
        s1: { id: 's1', name: 'Bad', dataUrl: 'data:image/svg+xml;base64,AAAA', placement: 'floor_solid', scale: 1 },
      },
      items: [{ uid: 'c1', catalogId: 'custom:s1', i: 2, j: 2, rot: 0, surface: 'floor' }],
    });
    assert.equal(badSprite.ok, false);

    const validUpdate = store.updateRoom(id, 'tok_owner', {
      ...room,
      floorStyle: 'brick',
      customSprites: {
        s1: { id: 's1', name: 'Desk Mascot', dataUrl: 'data:image/png;base64,AAAA', placement: 'tabletop', scale: 1 },
      },
      items: [
        { uid: 't1', catalogId: 'table', i: 2, j: 2, rot: 0, surface: 'floor' },
        { uid: 'c1', catalogId: 'custom:s1', i: 2, j: 2, rot: 0, surface: 'tabletop' },
      ],
    });
    assert.equal(validUpdate.ok, true);
    if (validUpdate.ok) {
      assert.equal(validUpdate.layout.floorStyle, 'brick');
      assert.equal(validUpdate.layout.items.length, 2);
    }
  });
});
