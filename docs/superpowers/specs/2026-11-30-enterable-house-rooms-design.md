# Enterable House Interiors & Personalizable 2.5D Rooms — Design Spec

**Date:** 2026-11-30
**Status:** Draft for review

## Overview

Allow players in **Kerajaan** to walk up to or click any house door to teleport into a dedicated 2.5D interior room map (like changing maps), visit themed NPC village homes, and personalize houses they build with Blueprint + Wood using Gather.io-style grid furniture placement, tabletop decorating, room styles, and custom 2.5D sprite imports—synced over multiplayer with an offline `localStorage` fallback.

## Design Goals

1. **Map-switch feel:** Entering a house smoothly fades into a dedicated `roomScene` (`THREE.Scene`) with cozy cutaway walls, warm interior lighting, and close-up camera framing, while preserving the exterior village state in memory.
2. **Clear ownership distinction:** The 9 starter village houses (`HOUSES`) are read-only visitable NPC homes with curated presets; houses completed via Blueprint + Wood belong to their builder (`ownerToken`) and unlock full room decoration.
3. **Gather.io-style personalization + 2.5D sprites:** Grid-based placement, 4-way rotation, tabletop item snapping (decorating tables/desks), floor/wall theming, and importing custom 2D PNG/WebP sprites rendered as 2.5D props.
4. **Easy to adjust later:** Room dimensions, catalog items, sprite defaults/limits, themes, and NPC presets live in a centralized data-driven registry (`src/world/RoomCatalog.ts`) rather than hardcoded scene logic.
5. **Multiplayer presence & sync:** Connected players share room layouts and see each other walking inside the same room without bleeding into the exterior village map.

---

## Architecture

### 1. Navigation Grid Interface & Map Switching

Currently `HeroController` and `MultiplayerManager` couple directly to `WorldGrid` (`72×72` terrain). To let the hero and remote peers walk, pathfind, and render identically in both maps:

- Extract a minimal shared **`NavigationGrid`** interface implemented by both `WorldGrid` and `RoomGrid`:
  - `width: number`, `height: number`
  - `walkable(i: number, j: number): boolean`
  - `groundY(x: number, z: number): number`
  - `exitLv(k: number, dx: number, dz: number): number`
  - `baseLv(k: number): number`
  - `findPath(si: number, sj: number, gi: number, gj: number, neighbors: TileCoord[]): TileCoord[] | null`
  - `wx(i: number): number`, `wz(j: number): number`, `ti(x: number): number`, `tj(z: number): number`
- Add a **Location State** managed by a `RoomController` (or scene coordinator wired in `main.ts`):
  - `Location = { kind: 'village' } | { kind: 'room'; houseId: string }`
  - `Engine` exposes `setActiveScene(scene: THREE.Scene)` so the post-processing pipeline (`createPostProcess`) renders whichever scene is active (`villageScene` or `roomScene`) with the same tilt-shift + ACES tone mapping.
  - Camera state (`dist`, `pitch`, `yaw`, `target`) is saved on room entry and restored on exit. Room entry sets cozy interior camera defaults (e.g., `dist = 13`, `pitch = 0.72`) and clamps interior pan/zoom bounds to the room footprint.

### 2. House Identity & Door Entry / Exit

#### Stable House IDs
In `Buildings.ts`, `HouseRecord` gains:
- `id: string` — deterministic coordinate key `house_${i}_${j}` (both for the 9 `HOUSES` and player-built houses).
- `kind: 'npc' | 'player'` — starter `HOUSES` are `'npc'`; blueprint-built houses are `'player'`.
- `label: string` — e.g., `"Blacksmith's Home"` for NPC houses, or `"<OwnerName>'s House"` for player houses.
- `ownerToken?: string` — persistent builder token for `'player'` houses.
- `meshes: THREE.Object3D[]` (or `g: THREE.Group` tagged with `userData.houseId`) so pointer raycasting can identify clicked houses.

#### Entering a House
- **Click-to-enter:** In `HUD`, clicking a house mesh or its `door` tile routes the hero to `house.door` and triggers `enterHouse(house)` on arrival. Hovering over a house shows a prompt/tooltip (`"Enter <house.label>"`).
- **Walk / Keyboard entry:** When standing on any `house.door` tile, a subtle non-blocking action pill appears (`"Press E or tap to Enter <house.label>"`). Pressing `E` or tapping the pill enters the house.
- **Entry transition:**
  1. Cancel active village interactions (chopping, shooting, fishing, blueprint placement).
  2. Fade screen overlay to dark (`~200ms`).
  3. Save return coordinates `(returnI, returnJ)` and exterior camera state.
  4. Move the hero mesh + selection/shadow markers into `roomScene`, switch `HeroController` to `roomGrid`, and place the hero on the interior doorway mat `(doorI, doorJ)` facing north (`dz = -1`).
  5. Switch `Engine` to `roomScene` and fade back in (`~200ms`).

#### Exiting a House
- Walk onto the interior doorway mat and press `E`, click the interior doorway mat, or click the `"Exit House"` HUD button (or press `Esc` when no dialog/edit selection is active).
- Fade transition swaps `Engine` back to `villageScene`, restores `HeroController` to `WorldGrid` at `(returnI, returnJ)`, and restores the village camera.

---

### 3. Interior Room World (`RoomGrid` & `RoomScene`)

#### Data-Driven Configuration (`src/world/RoomCatalog.ts`)
All tunable room parameters and content live in one declarative file so future adjustments do not touch rendering or networking logic:

- `ROOM_CONFIG`:
  - `width = 10`, `height = 8` (1 world unit per tile, matching `WorldGrid`)
  - `doorTile: [4, 7]` (south doorway mat)
  - `wallHeight = 2.6`
  - `defaultFloorStyle`, `defaultWallStyle`
  - `customSpriteLimits`: `{ maxSizePx: 64, maxDataUrlBytes: 16384, maxSpritesPerRoom: 12, defaultScale: 1, scales: { sm: 0.7, md: 1.0, lg: 1.4 } }`
- `FLOOR_STYLES` & `WALL_STYLES`: procedural texture descriptors (wood planks, cobble, red brick, tavern check; timber plaster, stone brick, cozy panel).
- `FURNITURE_CATALOG`: declarative entries keyed by `typeId`:
  - `id`, `name`, `category` (`'furniture' | 'tabletop' | 'decor' | 'wall'`)
  - `footprint: [w, d]` (in tiles, e.g., `[1, 1]`, `[2, 1]`, `[2, 2]`)
  - `placement: 'floor_solid' | 'floor_walkable' | 'tabletop' | 'wall'`
  - `supportsTabletop?: boolean` (true for `table`, `desk`, etc. — allows `'tabletop'` items to snap onto its surface height)
  - `surfaceY?: number` (height offset for items placed on top, e.g., `0.58`)
  - `emitsLight?: { color: number; intensity: number; distance: number }` (e.g., lamp, hearth)
  - `visual`: procedural pixel sprite drawer or lightweight 2.5D voxel/mesh builder descriptor
- `NPC_ROOM_PRESETS`: maps the 9 starter `HOUSES` (`house_15_20`, etc.) to themed default `RoomLayout` definitions (Blacksmith's forge-side quarters, Bard's cozy corner, Merchant's study, etc.).

#### Room Geometry & Lighting
- **Floor:** `width × height` plane subdivided/textured cleanly with the active `FLOOR_STYLES` material, receiving shadows, plus an optional toggleable tile grid overlay visible during Edit Mode.
- **Cutaway Walls:** North wall (`z = -height/2`) and West wall (`x = -width/2`) at full `wallHeight` with a framed glowing window on the north wall; South wall has low cutaway trim flanking the doorway mat so the default isometric camera view is never obstructed.
- **Lighting:** Warm `HemisphereLight` + soft interior `DirectionalLight` (for shadows) + optional `PointLight` sources from placed hearths/lamps, keeping the interior bright, cozy, and unaffected by village rain/night/raids.

#### Walkability & Stacking Rules
- `RoomGrid` maintains `BLOCK[w * h]` plus a `surfaceMap` of tiles that have a `supportsTabletop` item.
- `floor_solid` items (table, desk, chair, bed, bookshelf, chest, hearth) mark their rotated `[w, d]` footprint tiles as blocked in `RoomGrid`.
- `floor_walkable` items (rugs, mats) and `wall` items never block walking.
- `tabletop` items (lamp, mug, book stack, small potted plant, tabletop custom sprite) can be placed either:
  - on top of any tile whose top surface has `supportsTabletop: true` (rendered at `y = surfaceY`, inheriting the table's tile without adding extra walk blocking), **or**
  - directly on an empty floor tile (rendered at `y = 0`, non-blocking or solid per item config).
- The doorway mat tile (`doorTile`) and the tile immediately north of it cannot be blocked by solid furniture, ensuring players can never trap themselves inside.

---

### 4. Gather.io-Style Room Decorator & Custom 2.5D Sprite Import

#### Room HUD & Edit Mode
When inside a room:
- Top/corner **Room Bar** displays:
  - Room title (e.g., `"Rowan's House"` or `"Blacksmith's Home (Visiting)"`)
  - **Exit House** button
  - **Decorate** toggle button (visible/enabled **only** when `isOwner` is true)
- Toggling **Decorate** ON enters Edit Mode:
  - Displays subtle floor grid lines and highlights valid placement tiles.
  - Opens a compact **Decorate Drawer** with tabs:
    1. **Furniture** (`table`, `desk`, `chair`, `bed`, `bookshelf`, `hearth`, `chest`)
    2. **Tabletop & Decor** (`lamp`, `potted_plant`, `rug_small`, `rug_large`, `book_stack`, `mug`, `banner`)
    3. **Room Style** (pick Floor Style & Wall Style)
    4. **Custom Sprites** (imported 2.5D sprite library + **"+ Import Sprite"** button)

#### Placement, Rotation, Move, Remove
- **Select from catalog:** Shows a semi-transparent ghost mesh/sprite snapped to the hovered tile (green tint if valid, red tint if blocked/occupied/doorway).
- **Rotate (`R` key or Rotate button):** Cycles `rot` through `0 | 1 | 2 | 3` (`0° / 90° / 180° / 270°`), swapping `[w, d]` footprint dimensions when `rot % 2 === 1`.
- **Place:** Left-click places the item at the hovered tile (or snaps onto a table if `tabletop` and hovering a table tile).
- **Select existing item (when no catalog brush is active):** Clicking a placed item highlights it with a selection ring and inline actions: **Move**, **Rotate**, **Remove** (`Delete`/`Backspace` or right-click removes directly).

#### Custom 2.5D Sprite Import Flow
1. Player clicks **"+ Import Sprite"** and picks a local image file (`PNG`, `WebP`, `GIF`, `JPEG`).
2. Client loads it into an offscreen `<canvas>`, resizes/fits preserving aspect ratio within `maxSizePx × maxSizePx` (`64×64` px) using crisp sampling, and encodes a WebP (fallback PNG) data URL verified under `maxDataUrlBytes` (`16 KB`). If encoding exceeds the limit even after downsizing, show a clear toast explaining the size limit.
3. A compact import dialog lets the user set:
   - **Name** (defaulting to filename)
   - **Placement Type:** `Floor Prop (Solid)` | `Rug / Mat (Walkable)` | `Tabletop Prop` | `Wall Art`
   - **Scale:** `Small (0.7)` | `Medium (1.0)` | `Large (1.4)`
4. The custom sprite is added to the player's **Custom Sprites** library (persisted in `localStorage` so they can reuse imported sprites across placements/sessions) and also stored inside any `RoomLayout` that places it so visiting players see it too.
5. **2.5D Rendering:** Rendered as a camera-facing (or Y-billboarded) upright `THREE.Mesh` / `THREE.Sprite` with `NearestFilter`, `alphaTest: 0.5`, and a subtle dark oval shadow disc on the floor or tabletop beneath it—matching Kerajaan's existing 2.5D sprite style.

---

### 5. Data Model, Multiplayer Sync & Persistence

#### Data Types (`src/world/RoomTypes.ts` / shared with `server/`)
```ts
export type RoomPlacementKind = 'floor_solid' | 'floor_walkable' | 'tabletop' | 'wall';

export interface CustomSpriteDef {
  id: string;
  name: string;
  dataUrl: string; // validated <= 16 KB
  placement: RoomPlacementKind;
  scale: number;
}

export interface PlacedRoomItem {
  uid: string;
  catalogId: string;       // built-in catalog ID or 'custom:<spriteId>'
  i: number;
  j: number;
  rot: 0 | 1 | 2 | 3;
  surface: 'floor' | 'tabletop' | 'wall';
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
```

#### Multiplayer Protocol & Server (`server/coopWorld.ts`, `server/multiplayerServer.ts`, `src/multiplayer/MultiplayerManager.ts`)
- **Persistent Owner Token:** Client generates a UUID `ownerToken` once in `localStorage` and sends it on `blueprint_place` and `room_update`.
- **Blueprint Ownership:** `CompletedHouseState` in `CoopWorldStore` adds `id: string`, `ownerToken?: string`, and `ownerName?: string`. When a blueprint finishes, the server initializes an empty default `RoomLayout` for `house_${i}_${j}` owned by `ownerToken`.
- **Location Sync:**
  - `PlayerData` adds `location: string` (`'village'` or `'room:<houseId>'`).
  - Client sends `set_location` (or includes `location` in `update`) when entering/exiting a house.
  - `MultiplayerManager` renders only peers whose `location` matches the local player's current `location`:
    - In `'village'`, peers inside rooms are hidden (`peer.mesh.visible = false` + label hidden).
    - In `'room:<houseId>'`, peers in that same `'room:<houseId>'` are positioned using `roomGrid` coordinates and shown inside `roomScene`.
- **Room Edits & Validation:**
  - Raise `WebSocketServer` `maxPayload` from `8192` to `262144` bytes (256 KB) so rooms with up to `12` custom sprites (`<= 16 KB` each) sync cleanly in a single `room_update`.
  - Client sends `{ type: 'room_update', houseId, ownerToken, layout }` (or incremental edit / full validated layout) when editing.
  - `CoopWorldStore.updateRoom(houseId, ownerToken, layout)` validates:
    - House exists and is a `'player'` house whose `ownerToken` matches (or has no owner yet).
    - `floorStyle` and `wallStyle` exist in valid style sets.
    - All `items` are within `ROOM_CONFIG` bounds, do not block `doorTile`, and have valid catalog IDs or referenced `customSprites`.
    - `customSprites` count (max `12` per room) and each `dataUrl` starts with `data:image/(png|webp);base64,` and is within `16384` bytes.
  - On success, server updates its store and broadcasts `{ type: 'room_updated', houseId, layout }` to all clients (plus includes `rooms` in `welcome` snapshot `WorldCoopSnapshot`).
- **Offline / Persistence Fallback:**
  - Offline (no WebSocket connection), player-built houses and their `RoomLayout`s save to `localStorage` under a versioned key (`kerajaan_rooms_v1`).
  - On the server, `CoopWorldStore` keeps rooms in memory (matching existing `coopWorld.ts` behavior) and can optionally snapshot/restore via a simple JSON helper if needed later.

---

### 6. Error Handling & Edge Cases

- **Unreachable / busy door:** If a house door is blocked or hero is mid-action (fishing, bow draw, deposit pending), cancel/clear or show a brief toast rather than teleporting mid-cast.
- **Invalid/corrupted custom sprite:** Reject non-image files, oversized data URLs, or malformed `data:` prefixes on both client and server with clear feedback.
- **Disconnecting while inside a room:** Offline fallback keeps you cleanly inside the room; reconnecting re-syncs your `location` and `rooms` snapshot without kicking you out.
- **Preventing self-trap:** `RoomGrid` forbids placing `floor_solid` items on the interior `doorTile` or its adjacent entry tile.

---

### 7. Testing Plan

1. **Unit Tests (`tests/` via `node --test`):**
   - `tests/roomGrid.test.ts`: Room bounds, solid vs walkable item blocking, tabletop snapping validation, doorway protection, and A* pathfinding around placed furniture.
   - `tests/coopWorld.test.ts`: Extend existing tests for house `id`/`ownerToken`, `updateRoom` validation (ownership rejection, bounds check, doorway block rejection, sprite byte/prefix validation), and `getSnapshot().rooms`.
   - `tests/roomCatalog.test.ts`: Verify `RoomCatalog` integrity (all presets reference valid catalog IDs and valid floor/wall styles).
2. **Build & Manual End-to-End Verification:**
   - `npm run build` (`tsc && vite build`) passes cleanly with zero TypeScript errors.
   - Run local dev + multiplayer server (`npm run dev` & `npm run server`) and verify in browser:
     - Enter a starter NPC house via click and `E` key, inspect preset interior, exit back to doorstep.
     - Build a player house with Blueprint + 6 Wood, enter it, toggle **Decorate**, place/rotate/move/remove furniture, decorate a table with tabletop props, change floor/wall style, import a custom 2.5D PNG sprite, exit and re-enter to confirm persistence, and test two browser tabs in multiplayer to confirm room visibility and real-time decoration sync.
