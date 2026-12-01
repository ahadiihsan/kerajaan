import type * as THREE from 'three';
import type { NavigationGrid } from './NavigationGrid';
import { CUSTOM_SPRITE_PREFIX, FURNITURE_CATALOG, ROOM_CONFIG } from './RoomCatalog';
import type { CustomSpriteDef, PlacedRoomItem, RoomLayout, RoomPlacementKind, RoomRotation, RoomSurface } from './RoomTypes';

export interface ResolvedCatalogSpec {
  footprint: [number, number];
  placement: RoomPlacementKind;
  supportsTabletop: boolean;
  surfaceY: number;
}

export class RoomGrid implements NavigationGrid {
  public readonly width = ROOM_CONFIG.width;
  public readonly height = ROOM_CONFIG.height;
  public readonly BLOCK = new Uint8Array(this.width * this.height);
  public readonly tabletopSurfaces = new Map<number, number>();
  public readonly tabletopOccupants = new Set<number>();
  public gridOverlay: THREE.LineSegments | null = null;

  private items: PlacedRoomItem[] = [];
  private customSprites: Record<string, CustomSpriteDef> = {};

  public wx = (i: number): number => i - this.width / 2 + 0.5;
  public wz = (j: number): number => j - this.height / 2 + 0.5;
  public ti = (x: number): number => Math.floor(x + this.width / 2);
  public tj = (z: number): number => Math.floor(z + this.height / 2);
  public idx = (i: number, j: number): number => j * this.width + i;
  public inBounds = (i: number, j: number): boolean => i >= 0 && j >= 0 && i < this.width && j < this.height;

  public groundY(_x: number, _z: number): number {
    return 0;
  }

  public baseLv(_k: number): number {
    return 0;
  }

  public exitLv(_k: number, _dx: number, _dz: number): number {
    return 0;
  }

  public walkable = (i: number, j: number): boolean => this.inBounds(i, j) && !this.BLOCK[this.idx(i, j)];

  public canStep(i: number, j: number, dx: number, dz: number): boolean {
    if (!this.walkable(i + dx, j + dz)) return false;
    if (dx && dz) {
      return this.walkable(i + dx, j) && this.walkable(i, j + dz);
    }
    return true;
  }

  public findPath(
    si: number,
    sj: number,
    gi: number,
    gj: number,
    neighbors: Array<[number, number]> = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]
  ): Array<[number, number]> | null {
    if (!this.inBounds(si, sj) || !this.walkable(gi, gj)) return null;
    const size = this.width * this.height;
    const S = this.idx(si, sj);
    const G = this.idx(gi, gj);
    if (S === G) return [];

    const g = new Float32Array(size).fill(1e9);
    const from = new Int32Array(size).fill(-1);
    const closed = new Uint8Array(size);
    const queue: number[] = [S];
    g[S] = 0;

    while (queue.length) {
      let bestIdx = 0;
      let bestF = g[queue[0]] + Math.hypot((queue[0] % this.width) - gi, ((queue[0] / this.width) | 0) - gj);
      for (let q = 1; q < queue.length; q++) {
        const k = queue[q];
        const f = g[k] + Math.hypot((k % this.width) - gi, ((k / this.width) | 0) - gj);
        if (f < bestF) {
          bestF = f;
          bestIdx = q;
        }
      }
      const k = queue.splice(bestIdx, 1)[0];
      if (k === G) break;
      if (closed[k]) continue;
      closed[k] = 1;

      const i = k % this.width;
      const j = (k / this.width) | 0;
      for (const [dx, dz] of neighbors) {
        if (!this.canStep(i, j, dx, dz)) continue;
        const nk = this.idx(i + dx, j + dz);
        if (closed[nk]) continue;
        const ng = g[k] + (dx && dz ? 1.414 : 1);
        if (ng < g[nk]) {
          g[nk] = ng;
          from[nk] = k;
          queue.push(nk);
        }
      }
    }

    if (from[G] < 0) return null;
    const path: Array<[number, number]> = [];
    for (let k = G; k !== S; k = from[k]) {
      path.push([k % this.width, (k / this.width) | 0]);
    }
    return path.reverse();
  }

  public isDoorwayProtected(i: number, j: number): boolean {
    const [di, dj] = ROOM_CONFIG.doorTile;
    return i === di && (j === dj || j === dj - 1);
  }

  public resolveSpec(
    catalogId: string,
    customSprites: Record<string, CustomSpriteDef> = this.customSprites
  ): ResolvedCatalogSpec | null {
    if (catalogId.startsWith(CUSTOM_SPRITE_PREFIX)) {
      const sprite = customSprites[catalogId.slice(CUSTOM_SPRITE_PREFIX.length)];
      if (!sprite) return null;
      return {
        footprint: [1, 1],
        placement: sprite.placement,
        supportsTabletop: false,
        surfaceY: 0,
      };
    }
    const def = FURNITURE_CATALOG[catalogId];
    if (!def) return null;
    return {
      footprint: def.footprint,
      placement: def.placement,
      supportsTabletop: Boolean(def.supportsTabletop),
      surfaceY: def.surfaceY ?? 0,
    };
  }

  public getFootprintTiles(
    footprint: [number, number],
    i: number,
    j: number,
    rot: RoomRotation
  ): Array<[number, number]> {
    const [fw, fd] = rot % 2 === 1 ? [footprint[1], footprint[0]] : footprint;
    const tiles: Array<[number, number]> = [];
    for (let dz = 0; dz < fd; dz++) {
      for (let dx = 0; dx < fw; dx++) {
        tiles.push([i + dx, j + dz]);
      }
    }
    return tiles;
  }

  public hasTabletopSupport(i: number, j: number): { supported: boolean; surfaceY: number } {
    if (!this.inBounds(i, j)) return { supported: false, surfaceY: 0 };
    const surfaceY = this.tabletopSurfaces.get(this.idx(i, j));
    return surfaceY !== undefined ? { supported: true, surfaceY } : { supported: false, surfaceY: 0 };
  }

  public applyLayout(layout: RoomLayout): void {
    this.items = layout.items.map((item) => ({ ...item }));
    this.customSprites = layout.customSprites ? { ...layout.customSprites } : {};
    this.rebuildOccupancy();
  }

  private rebuildOccupancy(ignoreUid?: string): void {
    this.BLOCK.fill(0);
    this.tabletopSurfaces.clear();
    this.tabletopOccupants.clear();
    for (const item of this.items) {
      if (ignoreUid && item.uid === ignoreUid) continue;
      const spec = this.resolveSpec(item.catalogId);
      if (!spec) continue;
      if (item.surface === 'tabletop') {
        if (this.inBounds(item.i, item.j)) {
          this.tabletopOccupants.add(this.idx(item.i, item.j));
        }
        continue;
      }
      if (item.surface === 'wall') continue;
      const tiles = this.getFootprintTiles(spec.footprint, item.i, item.j, item.rot);
      for (const [tx, tz] of tiles) {
        if (!this.inBounds(tx, tz)) continue;
        const k = this.idx(tx, tz);
        if (spec.placement === 'floor_solid') {
          this.BLOCK[k] = 1;
        }
        if (spec.supportsTabletop) {
          this.tabletopSurfaces.set(k, spec.surfaceY);
        }
      }
    }
  }

  public canPlaceItem(
    catalogId: string,
    i: number,
    j: number,
    rot: RoomRotation,
    surface: RoomSurface,
    customSprites: Record<string, CustomSpriteDef> = this.customSprites,
    ignoreUid?: string
  ): { ok: boolean; reason?: string; surfaceY: number } {
    const spec = this.resolveSpec(catalogId, customSprites);
    if (!spec) {
      return { ok: false, reason: 'Unknown furniture item.', surfaceY: 0 };
    }
    if (ignoreUid) this.rebuildOccupancy(ignoreUid);
    const restore = () => {
      if (ignoreUid) this.rebuildOccupancy();
    };

    if (surface === 'tabletop') {
      if (spec.placement !== 'tabletop') {
        restore();
        return { ok: false, reason: 'Only tabletop items can be placed on a table.', surfaceY: 0 };
      }
      const support = this.hasTabletopSupport(i, j);
      if (!support.supported) {
        restore();
        return { ok: false, reason: 'Place tabletop items on a table or desk.', surfaceY: 0 };
      }
      if (this.tabletopOccupants.has(this.idx(i, j))) {
        restore();
        return { ok: false, reason: 'That table spot already has an item.', surfaceY: 0 };
      }
      restore();
      return { ok: true, surfaceY: support.surfaceY };
    }

    if (surface === 'wall') {
      if (spec.placement !== 'wall') {
        restore();
        return { ok: false, reason: 'Only wall decor can be placed on walls.', surfaceY: 0 };
      }
      if (!this.inBounds(i, j) || (j !== 0 && i !== 0)) {
        restore();
        return { ok: false, reason: 'Wall decor must sit along the north or west wall.', surfaceY: 0 };
      }
      restore();
      return { ok: true, surfaceY: 1.55 };
    }

    if (spec.placement === 'wall') {
      restore();
      return { ok: false, reason: 'Wall decor must be placed along a wall.', surfaceY: 0 };
    }

    const tiles = this.getFootprintTiles(spec.footprint, i, j, rot);
    for (const [tx, tz] of tiles) {
      if (!this.inBounds(tx, tz)) {
        restore();
        return { ok: false, reason: 'Item extends outside the room.', surfaceY: 0 };
      }
      if (spec.placement === 'floor_solid') {
        if (this.isDoorwayProtected(tx, tz)) {
          restore();
          return { ok: false, reason: 'Keep the doorway mat clear.', surfaceY: 0 };
        }
        if (this.BLOCK[this.idx(tx, tz)]) {
          restore();
          return { ok: false, reason: 'Space is already occupied.', surfaceY: 0 };
        }
      }
    }

    restore();
    return { ok: true, surfaceY: 0 };
  }
}
