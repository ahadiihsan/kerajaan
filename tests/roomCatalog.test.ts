import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  createDefaultRoomLayout,
  FLOOR_STYLES,
  FURNITURE_CATALOG,
  getNpcRoomLayout,
  isValidFloorStyle,
  isValidWallStyle,
  NPC_ROOM_PRESETS,
  ROOM_CONFIG,
  WALL_STYLES,
} from '../src/world/RoomCatalog.ts';
import { HOUSES } from '../src/world/WorldGrid.ts';

describe('RoomCatalog', () => {
  it('defines expected room dimensions and custom sprite limits', () => {
    assert.equal(ROOM_CONFIG.width, 10);
    assert.equal(ROOM_CONFIG.height, 8);
    assert.deepEqual(ROOM_CONFIG.doorTile, [4, 7]);
    assert.equal(ROOM_CONFIG.customSpriteLimits.maxSizePx, 64);
    assert.equal(ROOM_CONFIG.customSpriteLimits.maxDataUrlBytes, 16384);
    assert.equal(ROOM_CONFIG.customSpriteLimits.maxSpritesPerRoom, 12);
  });

  it('has valid floor/wall styles and furniture footprints', () => {
    assert.ok(isValidFloorStyle(ROOM_CONFIG.defaultFloorStyle));
    assert.ok(isValidWallStyle(ROOM_CONFIG.defaultWallStyle));
    assert.ok(Object.keys(FLOOR_STYLES).length >= 4);
    assert.ok(Object.keys(WALL_STYLES).length >= 3);
    for (const item of Object.values(FURNITURE_CATALOG)) {
      assert.ok(item.footprint[0] >= 1 && item.footprint[1] >= 1);
      if (item.supportsTabletop) {
        assert.ok(typeof item.surfaceY === 'number' && item.surfaceY > 0);
      }
    }
  });

  it('provides valid NPC presets for all 9 starter houses', () => {
    assert.equal(HOUSES.length, 9);
    for (const [i, j] of HOUSES) {
      const houseId = `house_${i}_${j}`;
      assert.ok(NPC_ROOM_PRESETS[houseId], `Missing preset for ${houseId}`);
      const layout = getNpcRoomLayout(houseId);
      assert.equal(layout.houseId, houseId);
      assert.ok(isValidFloorStyle(layout.floorStyle));
      assert.ok(isValidWallStyle(layout.wallStyle));
      for (const item of layout.items) {
        assert.ok(FURNITURE_CATALOG[item.catalogId], `Unknown catalogId ${item.catalogId}`);
        assert.ok(item.i >= 0 && item.i < ROOM_CONFIG.width);
        assert.ok(item.j >= 0 && item.j < ROOM_CONFIG.height);
      }
    }
  });

  it('creates clean default player room layouts', () => {
    const layout = createDefaultRoomLayout('house_30_40', 'tok_1', 'Rowan');
    assert.equal(layout.houseId, 'house_30_40');
    assert.equal(layout.ownerToken, 'tok_1');
    assert.equal(layout.ownerName, 'Rowan');
    assert.equal(layout.floorStyle, ROOM_CONFIG.defaultFloorStyle);
    assert.equal(layout.wallStyle, ROOM_CONFIG.defaultWallStyle);
    assert.ok(layout.items.length >= 1);
  });
});
