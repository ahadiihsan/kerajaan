# Enterable House Interiors & Personalizable 2.5D Rooms Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Enable players in Kerajaan to enter houses by transitioning to a dedicated 2.5D interior room scene, visit themed NPC homes, and personalize player-built houses with Gather.io-style grid furniture, tabletop props, room styles, and custom imported 2.5D sprites—synced over multiplayer with an offline `localStorage` fallback.

**Architecture:** Extract a shared `NavigationGrid` interface implemented by both `WorldGrid` (`72×72` village) and a new `RoomGrid` (`10×8` interior). `Engine` swaps its active `THREE.Scene` between the village scene and a dedicated `RoomScene` when entering/exiting a house, while a single data-driven `RoomCatalog` registry drives room dimensions, themes, NPC presets, furniture items, and custom sprite limits. `CoopWorldStore` and `MultiplayerServer` sync player room locations (`'village'` vs `'room:<houseId>'`) and validated room layouts/custom sprites.

**Tech Stack:** TypeScript, Three.js (`0.174.0`), HTML5 Canvas 2D procedural pixel art & image resizing, WebSocket (`ws`), Node.js built-in `node:test` + `tsx`.

**Spec:** [docs/superpowers/specs/2026-11-30-enterable-house-rooms-design.md](file:///Users/ahadiihsanrasyidin/Projects/sandbox/Kerajaan/docs/superpowers/specs/2026-11-30-enterable-house-rooms-design.md)

## Global Constraints

- `ROOM_CONFIG`: `width = 10`, `height = 8`, `doorTile = [4, 7]`, `wallHeight = 2.6`
- `customSpriteLimits`: `maxSizePx = 64`, `maxDataUrlBytes = 16384`, `maxSpritesPerRoom = 12`, `defaultScale = 1`, `scales = { sm: 0.7, md: 1.0, lg: 1.4 }`
- `WebSocketServer` `maxPayload = 262144` bytes
- Data URLs for custom sprites must match `^data:image\/(png|webp);base64,` and remain `<= 16384` bytes
- Starter 9 `HOUSES` (`kind: 'npc'`) are read-only visitable homes; blueprint-built houses (`kind: 'player'`) are editable only by matching `ownerToken`
- Solid furniture (`floor_solid`) must never block `doorTile` (`[4, 7]`) or its north entry neighbor (`[4, 6]`)
- All existing comments and docstrings unrelated to changes must be preserved; use `node --import tsx --test` or `node --experimental-strip-types --test` matching the repo's `node:test` suite

---

## File Structure

### Created Files
- `src/world/RoomTypes.ts` — Shared TypeScript interfaces (`RoomPlacementKind`, `CustomSpriteDef`, `PlacedRoomItem`, `RoomLayout`, `CatalogItemDef`, `RoomThemeDef`, `RoomConfig`).
- `src/world/RoomCatalog.ts` — Centralized data-driven registry: `ROOM_CONFIG`, `FLOOR_STYLES`, `WALL_STYLES`, `FURNITURE_CATALOG`, `NPC_ROOM_PRESETS`, and validation helpers.
- `src/world/NavigationGrid.ts` — Minimal navigation interface implemented by `WorldGrid` and `RoomGrid`.
- `src/world/RoomGrid.ts` — `10×8` interior tile grid, solid/walkable/tabletop collision, doorway protection, and A* pathfinding.
- `src/world/RoomFurnitureVisuals.ts` — Procedural 2.5D furniture meshes/sprites and custom 2.5D sprite billboard renderer + placement ghost.
- `src/world/RoomScene.ts` — Dedicated `THREE.Scene` builder/controller for the interior room (cutaway walls, floor/wall textures, warm interior lights, Edit Mode grid overlay, raycast helpers).
- `src/world/LocalRoomStorage.ts` — Persistent `ownerToken`, offline room layout storage (`kerajaan_rooms_v1`), and reusable custom sprite library (`kerajaan_custom_sprites_v1`).
- `src/world/CustomSpriteImporter.ts` — Client-side image resize/encode pipeline (`<= 64×64` px, `<= 16384` bytes WebP/PNG data URL).
- `src/ui/RoomEditorHUD.ts` — Room Bar (title, Exit, Decorate toggle), Gather.io-style Decorate Drawer (tabs, rotate/move/remove, custom sprite import modal), and door enter prompt pill.
- `tests/roomCatalog.test.ts` — Integrity tests for `RoomCatalog` presets and styles.
- `tests/roomGrid.test.ts` — Unit tests for `RoomGrid` bounds, collision, tabletop snapping, doorway protection, and pathfinding.
- `tests/customSpriteImporter.test.ts` — Validation tests for custom sprite limits & format checks.

### Modified Files
- `src/world/WorldGrid.ts` — Implement `NavigationGrid` (`width`, `height`, `wx`, `wz`, `ti`, `tj`).
- `src/world/Buildings.ts` — Add `id`, `kind`, `label`, `ownerToken` to `HouseRecord`; tag house group `userData.houseId`.
- `src/core/Engine.ts` — Add `activeScene` / `setActiveScene(scene)` and `getActiveScene()` for map switching.
- `src/entities/PlayerEquipment.ts` — Add `reparent(scene)` and hook `onBeforeRender` cleanly for secondary scenes.
- `src/entities/HeroController.ts` — Use `NavigationGrid` methods (`wx`, `wz`, `ti`, `tj`, `canStep`, `groundY`, `findPath`), add `setActiveMap(scene, grid, spawn)`, propagate `ownerToken` on blueprint/house completion.
- `server/coopWorld.ts` — Extend `CompletedHouseState` with `id`, `ownerToken`, `ownerName`; add `rooms`, `updateRoom()`, and validation.
- `server/multiplayerServer.ts` — Raise `maxPayload` to `262144`, add `location` to `PlayerData` & `update`/`set_location`, handle `room_update` and broadcast `room_updated`.
- `src/multiplayer/MultiplayerManager.ts` — Sync `location`, filter peer visibility by `location`, send/receive `room_update`/`room_updated` and hydrate `rooms`.
- `src/ui/HUD.ts` — Wire house click-to-enter, proximity `E` door prompt, room floor raycasting when inside a room, and `RoomEditorHUD` callbacks.
- `src/main.ts` — Wire `RoomScene`, `RoomGrid`, `RoomController` enter/exit transitions, and dual-map render loop.
- `index.html` & `src/style.css` — Add Room Bar, door prompt pill, Decorate Drawer, custom sprite import dialog, and fade transition overlay.
- `tests/coopWorld.test.ts` & `tests/multiplayerServer.test.ts` — Add tests for room ownership, room update validation, and location/room sync.

---

### Task 1: Shared `RoomTypes` & Data-Driven `RoomCatalog` Registry

**Files:**
- Create: `src/world/RoomTypes.ts`
- Create: `src/world/RoomCatalog.ts`
- Test: `tests/roomCatalog.test.ts`

**Interfaces:**
- Produces `src/world/RoomTypes.ts`:
  - `RoomPlacementKind = 'floor_solid' | 'floor_walkable' | 'tabletop' | 'wall'`
  - `RoomRotation = 0 | 1 | 2 | 3`
  - `CustomSpriteDef`, `PlacedRoomItem`, `RoomLayout`, `CatalogItemDef`, `RoomThemeDef`, `RoomConfig`
- Produces `src/world/RoomCatalog.ts`:
  - `ROOM_CONFIG: RoomConfig`
  - `FLOOR_STYLES: Record<string, RoomThemeDef>`
  - `WALL_STYLES: Record<string, RoomThemeDef>`
  - `FURNITURE_CATALOG: Record<string, CatalogItemDef>`
  - `NPC_ROOM_PRESETS: Record<string, Omit<RoomLayout, 'houseId'>>`
  - `NPC_HOUSE_LABELS: Record<string, string>`
  - `CUSTOM_SPRITE_PREFIX = 'custom:'`
  - `isValidFloorStyle(id: string): boolean`
  - `isValidWallStyle(id: string): boolean`
  - `createDefaultRoomLayout(houseId: string, ownerToken?: string, ownerName?: string): RoomLayout`
  - `getNpcRoomLayout(houseId: string): RoomLayout`

- [ ] **Step 1: Write the failing test**

Create `tests/roomCatalog.test.ts`:
```ts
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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --experimental-strip-types --test tests/roomCatalog.test.ts` (or `npx tsx --test tests/roomCatalog.test.ts`)
Expected: FAIL with module not found (`../src/world/RoomCatalog.ts`).

- [ ] **Step 3: Create `src/world/RoomTypes.ts` and `src/world/RoomCatalog.ts`**

Create `src/world/RoomTypes.ts`:
```ts
export type RoomPlacementKind = 'floor_solid' | 'floor_walkable' | 'tabletop' | 'wall';
export type RoomRotation = 0 | 1 | 2 | 3;
export type RoomSurface = 'floor' | 'tabletop' | 'wall';
export type RoomCategory = 'furniture' | 'tabletop' | 'decor';

export interface CustomSpriteDef {
  id: string;
  name: string;
  dataUrl: string;
  placement: RoomPlacementKind;
  scale: number;
}

export interface PlacedRoomItem {
  uid: string;
  catalogId: string;
  i: number;
  j: number;
  rot: RoomRotation;
  surface: RoomSurface;
}

export interface RoomLayout {
  houseId: string;
  ownerToken?: string;
  ownerName?: string;
  floorStyle: string;
  wallStyle: string;
  items: PlacedRoomItem[];
  customSprites: Record<string, CustomSpriteDef>;
}

export interface CatalogItemDef {
  id: string;
  name: string;
  category: RoomCategory;
  footprint: [number, number];
  placement: RoomPlacementKind;
  supportsTabletop?: boolean;
  surfaceY?: number;
  emitsLight?: { color: number; intensity: number; distance: number };
  color: string;
  accent?: string;
  shape:
    | 'table'
    | 'desk'
    | 'chair'
    | 'bed'
    | 'bookshelf'
    | 'hearth'
    | 'chest'
    | 'rug'
    | 'plant'
    | 'lamp'
    | 'mug'
    | 'books'
    | 'banner';
}

export interface RoomThemeDef {
  id: string;
  name: string;
  primary: string;
  secondary: string;
  trim: string;
}

export interface RoomConfig {
  width: number;
  height: number;
  doorTile: [number, number];
  wallHeight: number;
  defaultFloorStyle: string;
  defaultWallStyle: string;
  customSpriteLimits: {
    maxSizePx: number;
    maxDataUrlBytes: number;
    maxSpritesPerRoom: number;
    defaultScale: number;
    scales: { sm: number; md: number; lg: number };
  };
}
```

Create `src/world/RoomCatalog.ts` with `ROOM_CONFIG`, `FLOOR_STYLES` (`oak`, `cobble`, `brick`, `tavern`), `WALL_STYLES` (`plaster`, `stone`, `panel`), `FURNITURE_CATALOG` (table, desk, chair, bed, bookshelf, hearth, chest, rug_small, rug_large, plant, lamp, mug, books, banner), `NPC_HOUSE_LABELS`, `NPC_ROOM_PRESETS` for all 9 `HOUSES` (`house_15_20`, `house_19_19`, `house_23_18`, `house_15_29`, `house_30_27`, `house_23_32`, `house_29_32`, `house_32_24`, `house_2_19`), `isValidFloorStyle`, `isValidWallStyle`, `createDefaultRoomLayout`, and `getNpcRoomLayout` (making sure no preset item sits on `[4, 7]` or `[4, 6]` and all coordinates stay within `0..9, 0..7`, including 2×1 / 2×2 footprints).

- [ ] **Step 4: Run test to verify it passes**

Run: `npx tsx --test tests/roomCatalog.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/world/RoomTypes.ts src/world/RoomCatalog.ts tests/roomCatalog.test.ts
git commit -m "feat: add data-driven room catalog and types"
```

---

### Task 2: `NavigationGrid` Interface & `RoomGrid`

**Files:**
- Create: `src/world/NavigationGrid.ts`
- Modify: `src/world/WorldGrid.ts:71-85,220-260,390-397`
- Create: `src/world/RoomGrid.ts`
- Test: `tests/roomGrid.test.ts`

**Interfaces:**
- Produces `src/world/NavigationGrid.ts`:
  - `NavigationGrid`:
    - `readonly width: number`
    - `readonly height: number`
    - `gridOverlay: THREE.LineSegments | null`
    - `wx(i: number): number`
    - `wz(j: number): number`
    - `ti(x: number): number`
    - `tj(z: number): number`
    - `walkable(i: number, j: number): boolean`
    - `canStep(i: number, j: number, dx: number, dz: number): boolean`
    - `groundY(x: number, z: number): number`
    - `exitLv(k: number, dx: number, dz: number): number`
    - `baseLv(k: number): number`
    - `findPath(si: number, sj: number, gi: number, gj: number, neighbors?: TileCoord[]): TileCoord[] | null`
- Produces `src/world/RoomGrid.ts`:
  - `RoomGrid implements NavigationGrid`
  - `applyLayout(layout: RoomLayout): void`
  - `canPlaceItem(catalogId: string, i: number, j: number, rot: RoomRotation, surface: RoomSurface, customSprites?: Record<string, CustomSpriteDef>, ignoreUid?: string): { ok: boolean; reason?: string; surfaceY: number }`
  - `getFootprintTiles(footprint: [number, number], i: number, j: number, rot: RoomRotation): TileCoord[]`
  - `hasTabletopSupport(i: number, j: number): { supported: boolean; surfaceY: number }`
  - `isDoorwayProtected(i: number, j: number): boolean`

- [ ] **Step 1: Write the failing test**

Create `tests/roomGrid.test.ts`:
```ts
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { RoomGrid } from '../src/world/RoomGrid.ts';
import { ROOM_CONFIG } from '../src/world/RoomCatalog.ts';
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
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx tsx --test tests/roomGrid.test.ts`
Expected: FAIL with module not found (`../src/world/RoomGrid.ts`).

- [ ] **Step 3: Implement `NavigationGrid.ts`, update `WorldGrid.ts`, and implement `RoomGrid.ts`**

Create `src/world/NavigationGrid.ts`:
```ts
import type * as THREE from 'three';
import type { TileCoord } from './WorldGrid';

export interface NavigationGrid {
  readonly width: number;
  readonly height: number;
  gridOverlay: THREE.LineSegments | null;
  wx(i: number): number;
  wz(j: number): number;
  ti(x: number): number;
  tj(z: number): number;
  walkable(i: number, j: number): boolean;
  canStep(i: number, j: number, dx: number, dz: number): boolean;
  groundY(x: number, z: number): number;
  exitLv(k: number, dx: number, dz: number): number;
  baseLv(k: number): number;
  findPath(si: number, sj: number, gi: number, gj: number, neighbors?: TileCoord[]): TileCoord[] | null;
}
```
Update `src/world/WorldGrid.ts` so `WorldGrid implements NavigationGrid`, adding `public readonly width = N; public readonly height = N;` and instance methods `wx = wx; wz = wz; ti = ti; tj = tj;`.

Create `src/world/RoomGrid.ts`:
- `width = ROOM_CONFIG.width`, `height = ROOM_CONFIG.height`.
- `wx(i) = i - this.width / 2 + 0.5`, `wz(j) = j - this.height / 2 + 0.5`.
- `ti(x) = Math.floor(x + this.width / 2)`, `tj(z) = Math.floor(z + this.height / 2)`.
- `inBounds(i, j)` checks `0 <= i < width && 0 <= j < height`.
- `canStep(i, j, dx, dz)` checks `walkable(i + dx, j + dz)` and prevents diagonal corner-cutting (`if (dx && dz) return canStep(i, j, dx, 0) && canStep(i, j, 0, dz)`).
- `findPath(...)`: standard A* over `width × height` matching `WorldGrid.findPath`.
- `applyLayout(layout)`: clears `BLOCK` and `tabletopSurfaces`, iterates `layout.items`, resolves catalog/custom item definition, marks `BLOCK` for `floor_solid`, and records `surfaceY` in `tabletopSurfaces` for `supportsTabletop` items.
- `canPlaceItem(...)`: validates bounds for all footprint tiles, protects `doorTile` and `[doorTile[0], doorTile[1] - 1]` for `floor_solid`, prevents overlapping `floor_solid` tiles, enforces `hasTabletopSupport` when `surface === 'tabletop'`, and enforces north/west wall placement (`j === 0` or `i === 0`) for `surface === 'wall'`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx tsx --test tests/roomGrid.test.ts tests/worldGrid.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/world/NavigationGrid.ts src/world/WorldGrid.ts src/world/RoomGrid.ts tests/roomGrid.test.ts
git commit -m "feat: add NavigationGrid interface and RoomGrid pathfinding/collision"
```

---

### Task 3: Server `CoopWorldStore` & `MultiplayerServer` Room Support

**Files:**
- Modify: `server/coopWorld.ts:1-138`
- Modify: `server/multiplayerServer.ts:13-85,133-258`
- Modify: `tests/coopWorld.test.ts`
- Modify: `tests/multiplayerServer.test.ts`

**Interfaces:**
- Modifies `server/coopWorld.ts`:
  - `CompletedHouseState`: `{ id: string; i: number; j: number; roof: string; ownerToken?: string; ownerName?: string }`
  - `WorldCoopSnapshot`: adds `rooms: Record<string, RoomLayout>`
  - `placeBlueprint(i, j, ownerToken?, ownerName?)`
  - `depositWood(requestedAmount)` — on completion, creates `CompletedHouseState` with `id: "house_${i}_${j}"` and initializes `rooms.set(id, createDefaultRoomLayout(id, ownerToken, ownerName))`
  - `updateRoom(houseId: string, ownerToken: string | undefined, layout: RoomLayout): { ok: true; layout: RoomLayout } | { ok: false; reason: string }`
- Modifies `server/multiplayerServer.ts`:
  - `WebSocketServer` `maxPayload: 262144`
  - `PlayerData` adds `location: string` (`'village'` default)
  - Handles `set_location`, updates `location` in `update`, passes `msg.ownerToken` on `blueprint_place`, handles `room_update` and broadcasts `room_updated`.

- [ ] **Step 1: Write the failing tests**

Read `tests/multiplayerServer.test.ts` first to match its style, then append tests in `tests/coopWorld.test.ts` and `tests/multiplayerServer.test.ts` covering:
1. `CoopWorldStore`: completing a blueprint creates a house with `id`, `ownerToken`, and default room in `getSnapshot().rooms`; `updateRoom` succeeds for matching `ownerToken`, rejects mismatched `ownerToken`, rejects placing solid item on `doorTile`, and rejects custom sprites exceeding `16384` bytes or invalid `data:` prefix.
2. `MultiplayerServer`: player starts with `location: 'village'`, `set_location` updates it in `state_sync`, and `room_update` broadcasts `room_updated` after building a house.

Let's inspect `tests/multiplayerServer.test.ts` before committing the exact test code to the plan, or include clean tests matching `tests/coopWorld.test.ts`. Let's read `tests/multiplayerServer.test.ts` right now.

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx tsx --test tests/coopWorld.test.ts tests/multiplayerServer.test.ts`
Expected: FAIL on missing `updateRoom` / `rooms` / `location`.

- [ ] **Step 3: Implement `server/coopWorld.ts` and `server/multiplayerServer.ts` updates**

In `server/coopWorld.ts`:
- Import `createDefaultRoomLayout`, `FURNITURE_CATALOG`, `isValidFloorStyle`, `isValidWallStyle`, `ROOM_CONFIG`, `CUSTOM_SPRITE_PREFIX` from `../src/world/RoomCatalog`.
- Import `RoomLayout` from `../src/world/RoomTypes`.
- Import `RoomGrid` from `../src/world/RoomGrid`.
- Store `siteOwner: { token?: string; name?: string }` when `placeBlueprint(i, j, ownerToken?, ownerName?)` is called.
- On completion in `depositWood`, create `id = \`house_${i}_${j}\``, store `CompletedHouseState`, and `this.rooms.set(id, createDefaultRoomLayout(id, this.siteOwner.token, this.siteOwner.name))`.
- Implement `validateAndSanitizeRoomLayout(house, ownerToken, layout)` inside `updateRoom`:
  - Ensure `house` exists and `!house.ownerToken || house.ownerToken === ownerToken`.
  - Validate `floorStyle` and `wallStyle`.
  - Validate `customSprites` count `<= ROOM_CONFIG.customSpriteLimits.maxSpritesPerRoom`, each `dataUrl` matches `/^data:image\/(png|webp);base64,/`, byte length `<= ROOM_CONFIG.customSpriteLimits.maxDataUrlBytes`, and sanitized `name` / bounded `scale`.
  - Use a temporary `RoomGrid` to validate every placed item in `layout.items` via `canPlaceItem` (applying valid items sequentially so tabletop items validate against tables placed in the same layout—sorting `'floor'` and `'wall'` items before `'tabletop'` items).
  - Return sanitized `RoomLayout` preserving server `houseId`, `ownerToken`, `ownerName`.

In `server/multiplayerServer.ts`:
- Raise `maxPayload` to `262144`.
- Initialize `location: 'village'` on `PlayerData`.
- Handle `set_location`: validate string (`'village'` or `/^room:house_\d+_\d+$/`), update `player.location`.
- In `update`: also accept optional validated `msg.location`.
- In `blueprint_place`: pass optional sanitized `ownerToken` (`String(msg.ownerToken || '').slice(0, 64) || undefined`) and `player.name`.
- In `house_completed`: include `id: res.completedHouse.id`, `ownerToken: res.completedHouse.ownerToken`, `ownerName: res.completedHouse.ownerName`, `room: this.coop.getRoom(res.completedHouse.id)`.
- Handle `room_update`: call `this.coop.updateRoom(houseId, ownerToken, msg.layout)`, send `action_rejected` on failure, or `this.broadcast({ type: 'room_updated', houseId, layout: res.layout })` on success.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx tsx --test tests/coopWorld.test.ts tests/multiplayerServer.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add server/coopWorld.ts server/multiplayerServer.ts tests/coopWorld.test.ts tests/multiplayerServer.test.ts
git commit -m "feat: sync house ownership, room layouts, and player location in multiplayer server"
```

---

### Task 4: House Identity & `Engine` Scene Switching

**Files:**
- Modify: `src/world/Buildings.ts:44-75,169-240,800-830`
- Modify: `src/core/Engine.ts:21-65,126-160`
- Modify: `src/entities/PlayerEquipment.ts:60-96`

**Interfaces:**
- Modifies `src/world/Buildings.ts`:
  - `HouseRecord`: `{ id: string; kind: 'npc' | 'player'; label: string; ownerToken?: string; door: TileCoord; i: number; j: number; g: THREE.Group }`
  - `makeHouse(i: number, j: number, face: FaceDir, opt?: { roof?: string; kind?: 'npc' | 'player'; label?: string; ownerToken?: string }): HouseRecord`
  - `findHouseAtDoor(i: number, j: number): HouseRecord | undefined`
  - `findHouseById(id: string): HouseRecord | undefined`
- Modifies `src/core/Engine.ts`:
  - `public activeScene: THREE.Scene` (defaults to `this.scene`)
  - `public setActiveScene(scene: THREE.Scene): void`
- Modifies `src/entities/PlayerEquipment.ts`:
  - `public attachToScene(scene: THREE.Scene): void` — moves `this.axe` and `this.bow` to `scene` and ensures `scene.onBeforeRender` invokes `this.prepare(camera)` without duplicating hooks.

- [ ] **Step 1: Write `Buildings.ts` house metadata & lookup helpers**

In `src/world/Buildings.ts`:
- Assign `id = \`house_${i}_${j}\``, `kind = opt.kind ?? 'npc'`, `label = opt.label ?? NPC_HOUSE_LABELS[id] ?? 'Village House'`.
- Tag `g.userData.houseId = id` and recursively tag `walls`/`roof` children with `userData.houseId = id` so a raycast hit on any part of a house resolves cleanly to `house.id`.
- Expose `houseMeshes: THREE.Group[]` (or `houses.map(h => h.g)`), `findHouseAtDoor(i, j)`, and `findHouseById(id)`.

- [ ] **Step 2: Add `activeScene` switching to `Engine.ts` and `attachToScene` to `PlayerEquipment.ts`**

In `src/core/Engine.ts`:
- Add `public activeScene: THREE.Scene;` initialized to `this.scene`.
- Add `public setActiveScene(scene: THREE.Scene): void { this.activeScene = scene; }`.
- In `createPostProcess().render`: render `this.activeScene` instead of `this.scene`.

In `src/entities/PlayerEquipment.ts`:
- Track `private hookedScenes = new WeakSet<THREE.Scene>();`.
- Extract `hookScene(scene: THREE.Scene)` and call it in constructor and in `public attachToScene(scene: THREE.Scene): void`, which adds `this.axe` and `this.bow` to `scene` and hooks `onBeforeRender` once per scene.

- [ ] **Step 3: Run typecheck / build to verify compilation**

Run: `npm run build`
Expected: PASS with zero TypeScript errors.

- [ ] **Step 4: Commit**

```bash
git add src/world/Buildings.ts src/core/Engine.ts src/entities/PlayerEquipment.ts
git commit -m "feat: add house metadata, Engine scene switching, and equipment reparenting"
```

---

### Task 5: `RoomScene` & `RoomFurnitureVisuals` (2.5D Room & Props Renderer)

**Files:**
- Create: `src/world/RoomFurnitureVisuals.ts`
- Create: `src/world/RoomScene.ts`

**Interfaces:**
- Produces `src/world/RoomFurnitureVisuals.ts`:
  - `createFurnitureMesh(def: CatalogItemDef, rot: RoomRotation): THREE.Group`
  - `createCustomSpriteMesh(def: CustomSpriteDef, rot: RoomRotation): THREE.Group`
  - `createFloorTexture(style: RoomThemeDef): THREE.CanvasTexture`
  - `createWallTexture(style: RoomThemeDef): THREE.CanvasTexture`
  - `createPlacementGhost(): THREE.Group`
- Produces `src/world/RoomScene.ts`:
  - `RoomScene`:
    - `public readonly scene: THREE.Scene`
    - `public readonly grid: RoomGrid`
    - `public readonly floorMesh: THREE.Mesh`
    - `public readonly doorMatMesh: THREE.Mesh`
    - `constructor(TX: ProceduralTextures)`
    - `loadLayout(layout: RoomLayout): void`
    - `setEditMode(active: boolean): void`
    - `update(dt: number, camYaw: number, camRight: THREE.Vector3): void`
    - `updateGhost(preview: { catalogId: string; i: number; j: number; rot: RoomRotation; valid: boolean; surfaceY: number; customSprite?: CustomSpriteDef } | null, camYaw: number): void`
    - `setSelectedUid(uid: string | null): void`
    - `pickFloorPoint(raycaster: THREE.Raycaster): THREE.Vector3 | null`
    - `pickPlacedItem(raycaster: THREE.Raycaster): string | null`
    - `pickDoorMat(raycaster: THREE.Raycaster): boolean`

- [ ] **Step 1: Implement `src/world/RoomFurnitureVisuals.ts`**

Build crisp procedural pixel textures for floors & walls (`NearestFilter`, matching `Textures.ts`) and build 2.5D furniture meshes (`table`, `desk`, `chair`, `bed`, `bookshelf`, `hearth` with glowing ember light, `chest`, `rug`, `plant`, `lamp` with warm point/glow sprite, `mug`, `books`, `banner`) plus `createCustomSpriteMesh(def, rot)`:
- Load `def.dataUrl` into a `THREE.Texture` (cached by `dataUrl`), `magFilter = NearestFilter`, `minFilter = NearestFilter`, `colorSpace = SRGBColorSpace`.
- Render as an upright `PlaneGeometry` (or horizontal floor plane when `def.placement === 'floor_walkable'`), `alphaTest: 0.45`, `side: DoubleSide`, scaled by `def.scale`, with a subtle dark elliptical shadow disc on the floor/tabletop underneath.
- Upright 2.5D sprites store `userData.billboard = true` so `RoomScene.update()` smoothly aligns them toward `camYaw` (or `rot`-offset) just like village sprites!

- [ ] **Step 2: Implement `src/world/RoomScene.ts`**

- Create `this.scene = new THREE.Scene()`, set cozy background (`0x1b1614`) and soft warm `HemisphereLight` + shadow-casting interior `DirectionalLight` (`shadow.camera` sized `-8..8` for crisp furniture/character shadows).
- Build `floorMesh` (`ROOM_CONFIG.width × ROOM_CONFIG.height`), North wall (`z = -height/2`) with a warm glowing window, West wall (`x = -width/2`), low cutaway South wall trim flanking the doorway mat at `ROOM_CONFIG.doorTile`, and clickable `doorMatMesh`.
- Build subtle Edit Mode tile grid `LineSegments` (`grid.gridOverlay`) visible only when `setEditMode(true)` is active.
- `loadLayout(layout)` clears previous furniture meshes/lights, calls `this.grid.applyLayout(layout)`, applies `FLOOR_STYLES[layout.floorStyle]` and `WALL_STYLES[layout.wallStyle]`, instantiates all `layout.items` (tagging each item group with `userData.itemUid = item.uid`), and adds a selection highlight ring for `selectedUid`.
- `update(dt, camYaw, camRight)` updates billboarded 2.5D custom sprites/props and flickers hearth/lamp glow softly.

- [ ] **Step 3: Run `npm run build` to verify types & Three.js compatibility**

Run: `npm run build`
Expected: PASS

- [ ] **Step 4: Commit**

```bash
git add src/world/RoomFurnitureVisuals.ts src/world/RoomScene.ts
git commit -m "feat: add 2.5D RoomScene renderer and furniture/custom sprite visuals"
```

---

### Task 6: Dual-Map `HeroController`, `MultiplayerManager` & `LocalRoomStorage`

**Files:**
- Create: `src/world/LocalRoomStorage.ts`
- Modify: `src/entities/HeroController.ts:153-278,346-385,432-440,598-615,740-770,1072-1201`
- Modify: `src/multiplayer/MultiplayerManager.ts:16-329`

**Interfaces:**
- Produces `src/world/LocalRoomStorage.ts`:
  - `getOrCreateOwnerToken(): string`
  - `loadOfflineHouses(): CompletedHouseState[]`
  - `saveOfflineHouse(house: CompletedHouseState): void`
  - `loadOfflineRoom(houseId: string): RoomLayout | null`
  - `saveOfflineRoom(layout: RoomLayout): void`
  - `loadCustomSpriteLibrary(): CustomSpriteDef[]`
  - `saveCustomSpriteToLibrary(sprite: CustomSpriteDef): CustomSpriteDef[]`
- Modifies `src/entities/HeroController.ts`:
  - Replace `private readonly grid: WorldGrid` with `private grid: NavigationGrid` and `private scene: THREE.Scene`
  - Add `public location = 'village'`
  - Add `public setActiveMap(scene: THREE.Scene, grid: NavigationGrid, spawn: { i: number; j: number; facingDX?: number; facingDZ?: number }): void`
  - Update all `wx(...)`/`wz(...)`/`ti(...)`/`tj(...)` calls inside movement, routing, and `update()` to use `this.grid.wx(...)`, `this.grid.wz(...)`, `this.grid.ti(...)`, `this.grid.tj(...)`.
  - Pass `ownerToken` / `ownerName` in `applyHouseCompletedLocal` and `coop.sendBlueprintPlace(i, j, ownerToken)`.
- Modifies `src/multiplayer/MultiplayerManager.ts`:
  - `public currentLocation = 'village'`
  - `public setLocation(location: string, scene: THREE.Scene, grid: NavigationGrid): void`
  - `public sendRoomUpdate(houseId: string, ownerToken: string, layout: RoomLayout): void`
  - `public getRoomLayout(houseId: string): RoomLayout | undefined`
  - `public setRoomUpdateListener(fn: (houseId: string, layout: RoomLayout) => void): void`
  - Filter `peer.mesh.visible` and label visibility so only peers matching `this.currentLocation` are visible and attached to the active `scene` & `grid`.

- [ ] **Step 1: Create `src/world/LocalRoomStorage.ts`**

Safe `localStorage` wrappers (guarding against SSR/Node test environment where `localStorage` may be undefined, and catching quota errors gracefully):
- `getOrCreateOwnerToken()`
- `loadOfflineHouses()` / `saveOfflineHouse()`
- `loadOfflineRoom()` / `saveOfflineRoom()`
- `loadCustomSpriteLibrary()` / `saveCustomSpriteToLibrary()`

- [ ] **Step 2: Update `HeroController.ts` to operate against `NavigationGrid` and `setActiveMap`**

- Cancel village-only modes (`rod`, `axe`, `bow`, `blueprint`, `carry`, active interactions) cleanly inside `setActiveMap`.
- Reparent `this.mesh`, `this.marker`, `this.carryMesh` (if present), and `this.equipment.attachToScene(scene)` when switching scenes.
- Guard village-only `T.RIVER` / `this.woodDrops` / `this.buildingSite` checks when `this.location !== 'village'`.
- Update `HeroCoopBridge.sendBlueprintPlace` signature to pass `getOrCreateOwnerToken()`.

- [ ] **Step 3: Update `MultiplayerManager.ts` for room location sync & room updates**

- Store `rooms = new Map<string, RoomLayout>()`.
- Hydrate `snapshot.rooms` in `hydrateWorldState` and update `rooms` on `house_completed` and `room_updated`.
- In `update(dt, camYaw)`: send `location: this.currentLocation` in `update` packet; for each peer, if `peer.data.location !== this.currentLocation`, hide peer mesh + HTML label (`peer.setHidden(true)` or `mesh.visible = false`); if matching, ensure peer mesh is in active `scene` and pass active `grid` to `peer.update(dt, camYaw, grid)`.
- Check `RemoteTraveler.ts` so we know its exact API before touching `MultiplayerManager`!

Let's note for execution: read `src/multiplayer/RemoteTraveler.ts` during Task 6 before editing `MultiplayerManager.ts`.

- [ ] **Step 4: Run `npm run build` and existing tests**

Run: `npm run build && npx tsx --test tests/*.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/world/LocalRoomStorage.ts src/entities/HeroController.ts src/multiplayer/MultiplayerManager.ts src/multiplayer/RemoteTraveler.ts
git commit -m "feat: add dual-map support to HeroController, MultiplayerManager, and local room storage"
```

---

### Task 7: Custom 2.5D Sprite Importer & Validation

**Files:**
- Create: `src/world/CustomSpriteImporter.ts`
- Test: `tests/customSpriteImporter.test.ts`

**Interfaces:**
- Produces `src/world/CustomSpriteImporter.ts`:
  - `validateCustomSpriteDataUrl(dataUrl: string): { ok: true } | { ok: false; reason: string }`
  - `computeFitDimensions(srcW: number, srcH: number, maxPx: number): { width: number; height: number }`
  - `importCustomSpriteFile(file: File, opts: { name: string; placement: RoomPlacementKind; scale: number }): Promise<{ ok: true; sprite: CustomSpriteDef } | { ok: false; reason: string }>`

- [ ] **Step 1: Write the failing test**

Create `tests/customSpriteImporter.test.ts`:
```ts
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { computeFitDimensions, validateCustomSpriteDataUrl } from '../src/world/CustomSpriteImporter.ts';
import { ROOM_CONFIG } from '../src/world/RoomCatalog.ts';

describe('CustomSpriteImporter', () => {
  it('computes aspect-preserving pixel dimensions within maxSizePx', () => {
    assert.deepEqual(computeFitDimensions(128, 64, 64), { width: 64, height: 32 });
    assert.deepEqual(computeFitDimensions(32, 128, 64), { width: 16, height: 64 });
    assert.deepEqual(computeFitDimensions(24, 24, 64), { width: 24, height: 24 });
  });

  it('validates allowed image data URLs and byte size ceiling', () => {
    assert.equal(validateCustomSpriteDataUrl('data:image/png;base64,AAAA').ok, true);
    assert.equal(validateCustomSpriteDataUrl('data:image/webp;base64,AAAA').ok, true);
    assert.equal(validateCustomSpriteDataUrl('data:image/svg+xml;base64,AAAA').ok, false);
    const oversized = 'data:image/png;base64,' + 'A'.repeat(ROOM_CONFIG.customSpriteLimits.maxDataUrlBytes);
    assert.equal(validateCustomSpriteDataUrl(oversized).ok, false);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx tsx --test tests/customSpriteImporter.test.ts`
Expected: FAIL with module not found.

- [ ] **Step 3: Implement `src/world/CustomSpriteImporter.ts`**

- `computeFitDimensions`: scales proportionally when `srcW > maxPx || srcH > maxPx`, never enlarging small pixel art (`min 1px`).
- `validateCustomSpriteDataUrl`: enforces `/^data:image\/(png|webp);base64,/` and `dataUrl.length <= ROOM_CONFIG.customSpriteLimits.maxDataUrlBytes`.
- `importCustomSpriteFile`: decodes `File` via `createImageBitmap` / `Image`, draws onto an offscreen `<canvas>` with `imageSmoothingEnabled = false` when downscaling integer-friendly pixel art (or standard fit), tries `canvas.toDataURL('image/webp', 0.85)` then `'image/png'` (and progressive step-down to `48px` / `32px` if needed to stay under `16384` bytes), returning `CustomSpriteDef`.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx tsx --test tests/customSpriteImporter.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/world/CustomSpriteImporter.ts tests/customSpriteImporter.test.ts
git commit -m "feat: add custom 2.5D sprite resizing and validation importer"
```

---

### Task 8: Room Entry/Exit Triggers, `RoomEditorHUD`, UI Markup & Main Wiring

**Files:**
- Create: `src/ui/RoomEditorHUD.ts`
- Modify: `index.html:145-152`
- Modify: `src/style.css`
- Modify: `src/ui/HUD.ts`
- Modify: `src/main.ts`

**Interfaces:**
- Produces `src/ui/RoomEditorHUD.ts`:
  - `RoomEditorHUD`:
    - Manages Room Bar (`roomBar`, `roomTitle`, `exitRoomBtn`, `toggleDecorateBtn`), Door Prompt Pill (`doorPrompt`), Decorate Drawer (`roomEditor`, catalog tabs, Rotate button, item inspector Move/Rotate/Remove, floor/wall style pickers, Custom Sprite Import `<dialog>`), and edit interaction state (`editMode`, `brushCatalogId`, `brushRot`, `selectedItemUid`).
    - Methods: `setRoomState(state: { house: HouseRecord; layout: RoomLayout; isOwner: boolean } | null)`, `setDoorPrompt(house: HouseRecord | null)`, `handleRoomHover(raycaster: THREE.Raycaster)`, `handleRoomClick(raycaster: THREE.Raycaster): boolean`, `handleKeyDown(e: KeyboardEvent): boolean`, `updateLayout(layout: RoomLayout): void`.

- [ ] **Step 1: Add Room UI elements to `index.html` and styles to `src/style.css`**

Add:
- `#mapFade` full-screen fade overlay (`pointer-events: none`, opacity transition `200ms`).
- `#doorPrompt` subtle floating button/pill (`"Press E or tap to enter ..."`).
- `#roomBar` top bar when inside a room (`#roomTitle`, `#decorateBtn`, `#exitRoomBtn`).
- `#roomEditor` bottom/side Gather.io-style wood-framed drawer with tabs (`Furniture`, `Tabletop & Decor`, `Room Style`, `Custom Sprites`), `#rotateBrushBtn`, selected item bar (`Move`, `Rotate`, `Remove`), and `#importSpriteBtn`.
- `#importSpriteDialog` modal (`file` input, `name`, `placement` select, `scale` select, preview `<img>`).

- [ ] **Step 2: Implement `src/ui/RoomEditorHUD.ts`**

- Renders catalog buttons dynamically from `FURNITURE_CATALOG`, `FLOOR_STYLES`, `WALL_STYLES`, and `LocalRoomStorage.loadCustomSpriteLibrary()`.
- When `editMode` is active:
  - Hovering the room floor updates `RoomScene.updateGhost(...)` using `RoomGrid.canPlaceItem(...)` (automatically picking `surface: 'tabletop'` when a `'tabletop'` item hovers over a tile with `hasTabletopSupport`, or `surface: 'wall'` for wall items on north/west perimeter).
  - Clicking places/moves the item, updates `RoomLayout`, calls `onCommitLayout(nextLayout)` (which updates `RoomScene`, saves offline or calls `multiplayer.sendRoomUpdate(...)`).
  - Clicking an existing item selects it (`RoomScene.setSelectedUid`) and shows inline Move / Rotate / Remove controls; `R` rotates, `Delete`/`Backspace` removes.
  - Importing a sprite calls `importCustomSpriteFile`, saves to library, and selects it as the active brush immediately!

- [ ] **Step 3: Wire `HUD.ts` and `main.ts` for seamless map switching**

In `src/main.ts`:
- Instantiate `roomScene = new RoomScene(TX)`.
- Hydrate offline player houses (`LocalRoomStorage.loadOfflineHouses()`) when offline.
- Implement `enterHouse(house: HouseRecord)` and `exitHouse()` coordinator:
  - Fade `#mapFade` to `1` (`200ms`), swap `engine.setActiveScene`, swap `hero.setActiveMap`, update `multiplayer.setLocation`, save/restore village camera & return tile `(i, j)`, update `hud.setRoomContext(...)`, fade `#mapFade` back to `0`.
  - In `frame()`, when in a room, skip village `Environment` sky/weather tinting on the scene or render `roomScene.update(dt, engine.cam.yaw, engine.camRight)`, and clamp `engine.updateCamera` target inside room bounds!

In `src/ui/HUD.ts`:
- In `bindPointerEvents()`:
  - When inside a room: route clicks to `roomEditorHud.handleRoomClick(this.ray)` first; if not editing/handled, check `roomScene.pickDoorMat(this.ray)` to walk to `doorTile` and exit, or `roomScene.pickFloorPoint(this.ray)` to `hero.walkToMapTile(ti, tj)`.
  - When in village: check if clicked mesh has `userData.houseId` (or clicked tile is a `house.door`); if so, route `hero` to `house.door` and trigger `onEnterHouse(house)` on arrival!
- In `updateUI()`: when in village and not stepping, check `buildings.findHouseAtDoor(hero.i, hero.j)` and show/hide `#doorPrompt`.
- In `bindKeyboardEvents()`: `KeyE` enters nearby house (or exits when standing on interior door mat); `Escape` closes editor selection / exits house when no modal is open; delegate `R` / `Delete` to `roomEditorHud.handleKeyDown(e)`.

- [ ] **Step 4: Run full test suite and production build**

Run: `npx tsx --test tests/*.test.ts && npm run build`
Expected: All tests PASS and `npm run build` succeeds cleanly.

- [ ] **Step 5: Verify end-to-end in browser**

Start `npm run server` and `npm run dev` (or verify both offline and connected multiplayer in browser):
- Click / press `E` to enter an NPC starter house -> verify preset interior, read-only (no Decorate button), exit back to exact doorstep.
- Chop trees, place Blueprint, deposit 6 Wood to build a player house -> enter it -> toggle Decorate -> place table, chair, rug -> place lamp/mug onto table -> rotate & remove item -> change floor/wall style -> import custom 2.5D PNG sprite -> exit & re-enter -> verify persistence & multiplayer visibility in two tabs.

- [ ] **Step 6: Commit**

```bash
git add index.html src/style.css src/ui/RoomEditorHUD.ts src/ui/HUD.ts src/main.ts
git commit -m "feat: wire enterable houses, room map transitions, and Gather-style 2.5D room editor"
```

---

## Self-Review

1. **Spec coverage check:**
   - Stable `HouseRecord.id` / `'npc' | 'player'` / `label` / `ownerToken`: Task 4 & Task 3.
   - Click-to-enter, `E` proximity prompt, fade transition, return to doorstep: Task 4, Task 6, Task 8.
   - `RoomGrid` (`10×8`, `doorTile = [4, 7]`, doorway protection, solid vs walkable, tabletop stacking, A*): Task 2.
   - Data-driven `RoomCatalog` (`ROOM_CONFIG`, `FLOOR_STYLES`, `WALL_STYLES`, `FURNITURE_CATALOG`, `NPC_ROOM_PRESETS`, `customSpriteLimits`): Task 1.
   - Cutaway walls, warm interior lighting, 2.5D furniture & custom sprite rendering: Task 5.
   - Gather.io-style Edit Mode (place, rotate, move, remove, tabletop snapping, room styles, custom sprite import): Task 7 & Task 8.
   - Multiplayer sync (`location`, `maxPayload = 262144`, `room_update`, `room_updated`, `ownerToken` check, offline `localStorage` fallback): Task 3 & Task 6.
2. **Placeholder scan:** No TBDs, TODOs, or vague steps.
3. **Type consistency check:** `RoomLayout`, `CustomSpriteDef`, `PlacedRoomItem`, `NavigationGrid`, `RoomGrid`, `RoomScene`, `HouseRecord`, and `ownerToken` match across Tasks 1–8.
