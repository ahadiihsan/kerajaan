import { randomUUID } from 'node:crypto';
import { DEFAULT_HOUSE_ROOF, HOUSE_ACCELERATION, HOUSE_BUILD_MS, HOUSE_WOOD_COST, hasHouseEntrance, houseFootprint, isHouseRoof, type HouseRoof } from '../src/world/HouseConstruction';
import {
  createDefaultRoomLayout,
  CUSTOM_SPRITE_PREFIX,
  isValidFloorStyle,
  isValidWallStyle,
  ROOM_CONFIG,
} from '../src/world/RoomCatalog';
import { FACE, HOUSES, WorldGrid, wx, wz, type TileCoord } from '../src/world/WorldGrid';
import { RoomGrid } from '../src/world/RoomGrid';
import type { CustomSpriteDef, PlacedRoomItem, RoomLayout, RoomRotation, RoomSurface } from '../src/world/RoomTypes';

export const STRIKES_TO_FELL = 3;
export { HOUSE_WOOD_COST };

const DATA_URL_RE = /^data:image\/(png|webp);base64,[A-Za-z0-9+/=]+$/;

export interface WoodDropState {
  id: string;
  treeIndex?: number;
  i: number;
  j: number;
  quantity: number;
}

export interface BuildingSiteState {
  id: string;
  i: number;
  j: number;
  stored: number;
  roof: HouseRoof;
  completesAt?: number;
  accelerated?: boolean;
}

export interface CompletedHouseState {
  id: string;
  i: number;
  j: number;
  roof: string;
  ownerToken?: string;
  ownerName?: string;
}

export interface WorldCoopSnapshot {
  treeHits: Record<number, number>;
  woodDrops: WoodDropState[];
  buildingSite: BuildingSiteState | null;
  completedHouses: CompletedHouseState[];
  rooms: Record<string, RoomLayout>;
}

export class CoopWorldStore {
  private treeHits = new Map<number, number>();
  private woodDrops = new Map<string, WoodDropState>();
  private buildingSite: BuildingSiteState | null = null;
  private siteOwner: { token?: string; name?: string; principal?: string } = {};
  private completedHouses: CompletedHouseState[] = [];
  private houseOwners = new Map<string, string>();
  private readonly terrain = new WorldGrid();
  private rooms = new Map<string, RoomLayout>();
  private nextDropSeq = 1;

  constructor(private readonly now = Date.now) {}

  public hitTree(
    treeIndex: number,
    tileI: number,
    tileJ: number
  ): { ok: boolean; hits: number; drop?: WoodDropState } {
    if (
      !Number.isInteger(treeIndex) ||
      treeIndex < 0 ||
      treeIndex >= 5000 ||
      !Number.isInteger(tileI) ||
      !Number.isInteger(tileJ) ||
      tileI < 0 ||
      tileI >= 72 ||
      tileJ < 0 ||
      tileJ >= 72
    ) {
      return { ok: false, hits: 0 };
    }
    const prev = this.treeHits.get(treeIndex) ?? 0;
    if (prev >= STRIKES_TO_FELL) {
      return { ok: false, hits: prev };
    }
    const hits = prev + 1;
    this.treeHits.set(treeIndex, hits);
    if (hits === STRIKES_TO_FELL) {
      const drop: WoodDropState = {
        id: `drop_${this.nextDropSeq++}`,
        treeIndex,
        i: tileI,
        j: tileJ,
        quantity: 3,
      };
      this.woodDrops.set(drop.id, drop);
      return { ok: true, hits, drop };
    }
    return { ok: true, hits };
  }

  public lootDrop(dropId: string): WoodDropState | null {
    const drop = this.woodDrops.get(dropId);
    if (!drop) return null;
    this.woodDrops.delete(dropId);
    return drop;
  }

  public placeBlueprint(
    i: number,
    j: number,
    ownerToken?: string,
    ownerName?: string,
    roof: unknown = DEFAULT_HOUSE_ROOF,
    principal?: string
  ): { ok: true; site: BuildingSiteState } | { ok: false; reason: string } {
    if (!Number.isInteger(i) || !Number.isInteger(j) || i < 1 || i > 70 || j < 1 || j > 69) {
      return { ok: false, reason: 'Invalid blueprint coordinates.' };
    }
    if (this.buildingSite) {
      return { ok: false, reason: 'A shared house blueprint is already active.' };
    }
    if (!isHouseRoof(roof)) return { ok: false, reason: 'Invalid house style.' };
    if (this.completedHouses.some((house) => Math.abs(house.i - i) <= 2 && Math.abs(house.j - j) <= 2)) {
      return { ok: false, reason: 'Another house already occupies that footprint.' };
    }
    this.buildingSite = { id: randomUUID(), i, j, stored: 0, roof };
    this.siteOwner = {
      principal,
      token: ownerToken ? String(ownerToken).slice(0, 64) : undefined,
      name: ownerName ? String(ownerName).slice(0, 24) : undefined,
    };
    return { ok: true, site: { ...this.buildingSite } };
  }

  public canDestroyBlueprint(principal: string): boolean {
    return this.buildingSite !== null && this.siteOwner.principal === principal;
  }

  public destroyBlueprint(id: unknown, principal: string):
    | { ok: true; id: string; drop?: WoodDropState }
    | { ok: false; reason: string } {
    const site = this.buildingSite;
    if (!site || site.id !== id || (site.completesAt !== undefined && this.now() >= site.completesAt)) {
      return { ok: false, reason: 'That blueprint is no longer available.' };
    }
    if (!this.canDestroyBlueprint(principal)) {
      return { ok: false, reason: 'Only the builder can destroy this blueprint.' };
    }
    const drop = site.stored > 0
      ? { id: `drop_${this.nextDropSeq++}`, i: site.i, j: site.j + 2, quantity: site.stored }
      : undefined;
    if (drop) this.woodDrops.set(drop.id, drop);
    this.buildingSite = null;
    this.siteOwner = {};
    return { ok: true, id: site.id, drop };
  }

  public depositWood(
    requestedAmount: number, siteId?: unknown
  ):
    | { ok: true; accepted: number; stored: number; completesAt?: number }
    | { ok: false; reason: string } {
    if (!this.buildingSite || (siteId !== undefined && this.buildingSite.id !== siteId)) {
      return { ok: false, reason: 'That blueprint is no longer available.' };
    }
    const amount = Math.floor(requestedAmount);
    if (!Number.isFinite(amount) || amount <= 0) {
      return { ok: false, reason: 'No wood to deposit.' };
    }
    const remaining = HOUSE_WOOD_COST - this.buildingSite.stored;
    const accepted = Math.min(amount, remaining);
    if (accepted <= 0) {
      return { ok: false, reason: 'House already has enough wood.' };
    }
    this.buildingSite.stored += accepted;
    const stored = this.buildingSite.stored;
    if (stored === HOUSE_WOOD_COST) this.buildingSite.completesAt = this.now() + HOUSE_BUILD_MS;
    return { ok: true, accepted, stored, completesAt: this.buildingSite.completesAt };
  }

  public accelerateConstruction(id: unknown):
    | { ok: true; id: string; completesAt: number; serverTime: number }
    | { ok: false; reason: string } {
    const site = this.buildingSite;
    const serverTime = this.now();
    if (!site || site.id !== id || site.completesAt === undefined || site.completesAt <= serverTime) {
      return { ok: false, reason: 'There is no active construction to speed up.' };
    }
    if (site.accelerated) return { ok: false, reason: 'Construction is already running at double speed.' };
    site.completesAt = serverTime + (site.completesAt - serverTime) / HOUSE_ACCELERATION;
    site.accelerated = true;
    return { ok: true, id: site.id, completesAt: site.completesAt, serverTime };
  }

  public completeHouse(): { house: CompletedHouseState; room: RoomLayout } | null {
    const site = this.buildingSite;
    if (!site?.completesAt || this.now() < site.completesAt) return null;
    const id = `house_${site.i}_${site.j}_${site.id}`;
    const house: CompletedHouseState = { id, i: site.i, j: site.j, roof: site.roof };
    if (this.siteOwner.token) house.ownerToken = this.siteOwner.token;
    if (this.siteOwner.name) house.ownerName = this.siteOwner.name;
    this.completedHouses.push(house);
    if (this.siteOwner.principal) this.houseOwners.set(id, this.siteOwner.principal);

    const room = createDefaultRoomLayout(id, this.siteOwner.token, this.siteOwner.name);
    this.rooms.set(id, room);
    this.buildingSite = null;
    this.siteOwner = {};
    return { house, room: this.cloneRoom(room) };
  }

  public ownsHouse(id: string, principal: string): boolean {
    return this.houseOwners.get(id) === principal;
  }

  public ownedHouseIds(principal: string): string[] {
    return [...this.houseOwners.keys()].filter((id) => this.ownsHouse(id, principal));
  }

  public changeHouse(
    id: string, principal: string, players: Iterable<{ x: number; z: number; location: string }>,
    actor: { x: number; z: number; location: string }, destination?: TileCoord
  ): { ok: true } | { ok: false; reason: string } {
    const index = this.completedHouses.findIndex((house) => house.id === id);
    const house = this.completedHouses[index];
    if (!house || !this.ownsHouse(id, principal)) {
      return { ok: false, reason: 'Only the house owner can move or destroy it.' };
    }
    if (actor.location !== 'village' || Math.hypot(actor.x - wx(house.i), actor.z - wz(house.j + 2)) > 0.85) {
      return { ok: false, reason: 'Stand at your house entrance to manage it.' };
    }
    const travelers = [...players];
    if (travelers.some((player) => player.location === `room:${id}`)) {
      return { ok: false, reason: 'Wait until everyone has left the house.' };
    }
    if (!destination) {
      this.completedHouses.splice(index, 1);
      this.houseOwners.delete(id);
      this.rooms.delete(id);
      return { ok: true };
    }

    const [i, j] = destination;
    const footprint = houseFootprint(this.terrain, i, j);
    if (!footprint || !hasHouseEntrance(this.terrain, i, j)) {
      return { ok: false, reason: 'Choose a clear, flat plot with room for an entrance.' };
    }
    const structures = [
      ...HOUSES.map(([x, z, face]) => ({ i: x, j: z, door: [x + 2 * FACE[face].d[0], z + 2 * FACE[face].d[1]] })),
      ...[...this.completedHouses, ...(this.buildingSite ? [this.buildingSite] : [])].map((site) =>
        ({ i: site.i, j: site.j, door: [site.i, site.j + 2] })),
    ];
    const near = (x: number, z: number, tx: number, tz: number, radius: number): boolean =>
      Math.abs(x - tx) <= radius && Math.abs(z - tz) <= radius;
    if (structures.some((site) =>
      near(i, j, site.i, site.j, 2) ||
      near(i, j, site.door[0], site.door[1], 2) ||
      near(i, j + 2, site.i, site.j, 1) ||
      (i === site.door[0] && j + 2 === site.door[1])
    ) || travelers.some((player) =>
      player.location === 'village' && near(player.x, player.z, wx(i), wz(j), 1.5)
    ) || [...this.woodDrops.values()].some((drop) => near(i, j, drop.i, drop.j, 1))) {
      return { ok: false, reason: 'The destination or entrance is occupied.' };
    }
    house.i = i;
    house.j = j;
    return { ok: true };
  }

  public getRoom(houseId: string): RoomLayout | undefined {
    const room = this.rooms.get(houseId);
    return room ? this.cloneRoom(room) : undefined;
  }

  public updateRoom(
    houseId: string,
    ownerToken: string | undefined,
    rawLayout: RoomLayout
  ): { ok: true; layout: RoomLayout } | { ok: false; reason: string } {
    const house = this.completedHouses.find((h) => h.id === houseId);
    if (!house) {
      return { ok: false, reason: 'Only player-built houses can be decorated.' };
    }
    if (house.ownerToken && house.ownerToken !== ownerToken) {
      return { ok: false, reason: 'Only the house owner can edit this room.' };
    }
    if (!rawLayout || typeof rawLayout !== 'object') {
      return { ok: false, reason: 'Invalid room payload.' };
    }
    if (!isValidFloorStyle(rawLayout.floorStyle) || !isValidWallStyle(rawLayout.wallStyle)) {
      return { ok: false, reason: 'Invalid floor or wall style.' };
    }

    const customSprites: Record<string, CustomSpriteDef> = {};
    const rawSprites = rawLayout.customSprites && typeof rawLayout.customSprites === 'object' ? rawLayout.customSprites : {};
    const spriteEntries = Object.entries(rawSprites);
    if (spriteEntries.length > ROOM_CONFIG.customSpriteLimits.maxSpritesPerRoom) {
      return { ok: false, reason: `Maximum ${ROOM_CONFIG.customSpriteLimits.maxSpritesPerRoom} custom sprites per room.` };
    }
    for (const [id, sprite] of spriteEntries) {
      if (!sprite || typeof sprite !== 'object' || !id) {
        return { ok: false, reason: 'Invalid custom sprite entry.' };
      }
      if (
        typeof sprite.dataUrl !== 'string' ||
        sprite.dataUrl.length > ROOM_CONFIG.customSpriteLimits.maxDataUrlBytes ||
        !DATA_URL_RE.test(sprite.dataUrl)
      ) {
        return { ok: false, reason: 'Custom sprite must be a PNG/WebP data URL within 16 KB.' };
      }
      if (!['floor_solid', 'floor_walkable', 'tabletop', 'wall'].includes(sprite.placement)) {
        return { ok: false, reason: 'Invalid custom sprite placement type.' };
      }
      const scale = Number.isFinite(sprite.scale) ? Math.max(0.5, Math.min(1.6, sprite.scale)) : 1;
      customSprites[id] = {
        id: String(id).slice(0, 48),
        name: String(sprite.name || 'Sprite').slice(0, 32),
        dataUrl: sprite.dataUrl,
        placement: sprite.placement,
        scale,
      };
    }

    if (!Array.isArray(rawLayout.items) || rawLayout.items.length > 120) {
      return { ok: false, reason: 'Too many room items.' };
    }

    const sanitizedItems: PlacedRoomItem[] = rawLayout.items.map((item, idxItem) => ({
      uid: String(item.uid || `item_${idxItem}`).slice(0, 48),
      catalogId: String(item.catalogId || ''),
      i: Number(item.i),
      j: Number(item.j),
      rot: ([0, 1, 2, 3].includes(Number(item.rot)) ? Number(item.rot) : 0) as RoomRotation,
      surface: (['floor', 'tabletop', 'wall'].includes(item.surface) ? item.surface : 'floor') as RoomSurface,
    }));

    // Validate base items before tabletop items so stacking validates deterministically
    const ordered = [
      ...sanitizedItems.filter((it) => it.surface !== 'tabletop'),
      ...sanitizedItems.filter((it) => it.surface === 'tabletop'),
    ];
    const grid = new RoomGrid();
    const accepted: PlacedRoomItem[] = [];
    for (const item of ordered) {
      if (!Number.isInteger(item.i) || !Number.isInteger(item.j)) {
        return { ok: false, reason: 'Invalid item coordinates.' };
      }
      if (item.catalogId.startsWith(CUSTOM_SPRITE_PREFIX)) {
        const spriteKey = item.catalogId.slice(CUSTOM_SPRITE_PREFIX.length);
        if (!customSprites[spriteKey]) {
          return { ok: false, reason: 'Missing custom sprite definition.' };
        }
      }
      grid.applyLayout({
        houseId,
        floorStyle: rawLayout.floorStyle,
        wallStyle: rawLayout.wallStyle,
        items: accepted,
        customSprites,
      });
      const check = grid.canPlaceItem(item.catalogId, item.i, item.j, item.rot, item.surface, customSprites);
      if (!check.ok) {
        return { ok: false, reason: check.reason || 'Invalid room item placement.' };
      }
      accepted.push(item);
    }

    const nextLayout: RoomLayout = {
      houseId,
      ownerToken: house.ownerToken,
      ownerName: house.ownerName,
      floorStyle: rawLayout.floorStyle,
      wallStyle: rawLayout.wallStyle,
      items: sanitizedItems,
      customSprites,
    };
    this.rooms.set(houseId, nextLayout);
    return { ok: true, layout: this.cloneRoom(nextLayout) };
  }

  private cloneRoom(room: RoomLayout): RoomLayout {
    return {
      ...room,
      items: room.items.map((item) => ({ ...item })),
      customSprites: Object.fromEntries(
        Object.entries(room.customSprites).map(([k, v]) => [k, { ...v }])
      ),
    };
  }

  public getSnapshot(): WorldCoopSnapshot {
    const treeHits: Record<number, number> = {};
    for (const [k, v] of this.treeHits.entries()) {
      treeHits[k] = v;
    }
    const rooms: Record<string, RoomLayout> = {};
    for (const [k, v] of this.rooms.entries()) {
      rooms[k] = this.cloneRoom(v);
    }
    return {
      treeHits,
      woodDrops: Array.from(this.woodDrops.values()).map((d) => ({ ...d })),
      buildingSite: this.buildingSite ? { ...this.buildingSite } : null,
      completedHouses: this.completedHouses.map((h) => ({ ...h })),
      rooms,
    };
  }
}
