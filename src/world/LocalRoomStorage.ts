import type { CompletedHouseState } from '../../server/coopWorld';
import { createDefaultRoomLayout } from './RoomCatalog';
import type { CustomSpriteDef, RoomLayout } from './RoomTypes';

const OWNER_TOKEN_KEY = 'kerajaan_owner_token_v1';
const OFFLINE_HOUSES_KEY = 'kerajaan_offline_houses_v1';
const OFFLINE_ROOMS_KEY = 'kerajaan_rooms_v1';
const CUSTOM_SPRITES_KEY = 'kerajaan_custom_sprites_v1';

function safeStorage(): Storage | null {
  try {
    return typeof window !== 'undefined' && window.localStorage ? window.localStorage : null;
  } catch {
    return null;
  }
}

function readJson<T>(key: string, fallback: T): T {
  const store = safeStorage();
  if (!store) return fallback;
  try {
    const raw = store.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown): void {
  const store = safeStorage();
  if (!store) return;
  try {
    store.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota / private-mode errors gracefully
  }
}

export function getOrCreateOwnerToken(): string {
  const store = safeStorage();
  if (!store) return 'local_owner';
  try {
    const existing = store.getItem(OWNER_TOKEN_KEY);
    if (existing) return existing;
    const token =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `own_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
    store.setItem(OWNER_TOKEN_KEY, token);
    return token;
  } catch {
    return 'local_owner';
  }
}

export function loadOfflineHouses(): CompletedHouseState[] {
  return readJson<CompletedHouseState[]>(OFFLINE_HOUSES_KEY, []);
}

export function saveOfflineHouse(house: CompletedHouseState): void {
  const houses = loadOfflineHouses();
  writeJson(OFFLINE_HOUSES_KEY, [...houses.filter((h) => h.id !== house.id), house]);
  if (!loadOfflineRoom(house.id)) {
    saveOfflineRoom(createDefaultRoomLayout(house.id, house.ownerToken, house.ownerName));
  }
}

export function moveOfflineHouse(id: string, i: number, j: number): void {
  writeJson(OFFLINE_HOUSES_KEY, loadOfflineHouses().map((house) =>
    house.id === id ? { ...house, i, j } : house
  ));
}

export function removeOfflineHouse(id: string): void {
  writeJson(OFFLINE_HOUSES_KEY, loadOfflineHouses().filter((house) => house.id !== id));
  const rooms = readJson<Record<string, RoomLayout>>(OFFLINE_ROOMS_KEY, {});
  delete rooms[id];
  writeJson(OFFLINE_ROOMS_KEY, rooms);
}

export function loadOfflineRoom(houseId: string): RoomLayout | null {
  const rooms = readJson<Record<string, RoomLayout>>(OFFLINE_ROOMS_KEY, {});
  return rooms[houseId] ?? null;
}

export function saveOfflineRoom(layout: RoomLayout): void {
  const rooms = readJson<Record<string, RoomLayout>>(OFFLINE_ROOMS_KEY, {});
  rooms[layout.houseId] = layout;
  writeJson(OFFLINE_ROOMS_KEY, rooms);
}

export function loadCustomSpriteLibrary(): CustomSpriteDef[] {
  return readJson<CustomSpriteDef[]>(CUSTOM_SPRITES_KEY, []);
}

export function saveCustomSpriteToLibrary(sprite: CustomSpriteDef): CustomSpriteDef[] {
  const list = loadCustomSpriteLibrary().filter((s) => s.id !== sprite.id);
  list.unshift(sprite);
  const trimmed = list.slice(0, 24);
  writeJson(CUSTOM_SPRITES_KEY, trimmed);
  return trimmed;
}
