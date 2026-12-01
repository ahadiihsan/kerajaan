import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { RoomGrid } from '../src/world/RoomGrid.ts';
import { getNpcRoomLayout, ROOM_CONFIG } from '../src/world/RoomCatalog.ts';
import { HOUSES } from '../src/world/WorldGrid.ts';
import type { RoomLayout } from '../src/world/RoomTypes.ts';

describe('RoomGrid', () => {
  it('converts room coordinates centered around origin symmetrically', () => {
    const grid = new RoomGrid();
    for (let j = 0; j < ROOM_CONFIG.height; j++) {
      for (let i = 0; i < ROOM_CONFIG.width; i++) {
        assert.equal(grid.ti(grid.wx(i)), i);
        assert.equal(grid.tj(grid.wz(j)), j);
      }
    }
    assert.equal(grid.groundY(0, 0), 0);
  });

  it('blocks solid furniture tiles while keeping rugs walkable', () => {
    const grid = new RoomGrid();
    const layout: RoomLayout = {
      houseId: 'house_30_40',
      floorStyle: 'oak',
      wallStyle: 'plaster',
      customSprites: {},
      items: [
        { uid: 't1', catalogId: 'table', i: 2, j: 2, rot: 0, surface: 'floor' },
        { uid: 'r1', catalogId: 'rug_large', i: 5, j: 4, rot: 0, surface: 'floor' },
      ],
    };
    grid.applyLayout(layout);

    assert.equal(grid.walkable(2, 2), false);
    assert.equal(grid.walkable(3, 2), false);
    assert.equal(grid.walkable(5, 4), true);
    assert.equal(grid.walkable(6, 5), true);

    const path = grid.findPath(4, 7, 1, 2);
    assert.ok(path && path.length > 0);
    assert.equal(grid.findPath(4, 7, 2, 2), null);
  });

  it('protects doorway tiles and allows tabletop snapping onto tables', () => {
    const grid = new RoomGrid();
    const layout: RoomLayout = {
      houseId: 'house_30_40',
      floorStyle: 'oak',
      wallStyle: 'plaster',
      customSprites: {},
      items: [{ uid: 't1', catalogId: 'table', i: 2, j: 2, rot: 0, surface: 'floor' }],
    };
    grid.applyLayout(layout);

    const onDoor = grid.canPlaceItem('chair', ROOM_CONFIG.doorTile[0], ROOM_CONFIG.doorTile[1], 0, 'floor');
    assert.equal(onDoor.ok, false);

    const onEntry = grid.canPlaceItem('chair', ROOM_CONFIG.doorTile[0], ROOM_CONFIG.doorTile[1] - 1, 0, 'floor');
    assert.equal(onEntry.ok, false);

    const onTable = grid.canPlaceItem('lamp', 3, 2, 0, 'tabletop');
    assert.equal(onTable.ok, true);
    assert.ok(onTable.surfaceY > 0);

    const missingTable = grid.canPlaceItem('lamp', 6, 2, 0, 'tabletop');
    assert.equal(missingTable.ok, false);
  });

  it('validates all NPC presets cleanly without overlapping solids or blocked doorways', () => {
    const grid = new RoomGrid();
    for (const [i, j] of HOUSES) {
      const houseId = `house_${i}_${j}`;
      const layout = getNpcRoomLayout(houseId);
      grid.applyLayout(layout);
      assert.equal(grid.walkable(ROOM_CONFIG.doorTile[0], ROOM_CONFIG.doorTile[1]), true, `${houseId} door blocked`);
      assert.equal(grid.walkable(ROOM_CONFIG.doorTile[0], ROOM_CONFIG.doorTile[1] - 1), true, `${houseId} entry blocked`);
    }
  });
});
