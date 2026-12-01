import type { CatalogItemDef, RoomConfig, RoomLayout, RoomThemeDef } from './RoomTypes';

export const CUSTOM_SPRITE_PREFIX = 'custom:';

export const ROOM_CONFIG: RoomConfig = {
  width: 10,
  height: 8,
  doorTile: [4, 7],
  wallHeight: 2.6,
  defaultFloorStyle: 'oak',
  defaultWallStyle: 'plaster',
  customSpriteLimits: {
    maxSizePx: 64,
    maxDataUrlBytes: 16384,
    maxSpritesPerRoom: 12,
    defaultScale: 1.0,
    scales: { sm: 0.7, md: 1.0, lg: 1.4 },
  },
};

export const FLOOR_STYLES: Record<string, RoomThemeDef> = {
  oak: { id: 'oak', name: 'Warm Oak Planks', primary: '#8e5c34', secondary: '#734827', trim: '#533219' },
  cobble: { id: 'cobble', name: 'Hearthstone Cobble', primary: '#6e7278', secondary: '#555a60', trim: '#3e4248' },
  brick: { id: 'brick', name: 'Terracotta Brick', primary: '#96543d', secondary: '#7a402d', trim: '#582c1e' },
  tavern: { id: 'tavern', name: 'Tavern Checker', primary: '#b59264', secondary: '#5e4431', trim: '#3a281c' },
};

export const WALL_STYLES: Record<string, RoomThemeDef> = {
  plaster: { id: 'plaster', name: 'Timber & Plaster', primary: '#eadfc4', secondary: '#d8c9a8', trim: '#4a2e1c' },
  stone: { id: 'stone', name: 'Keep Stonework', primary: '#7c828a', secondary: '#656b73', trim: '#3b3f46' },
  panel: { id: 'panel', name: 'Cozy Cedar Panel', primary: '#a67449', secondary: '#895a33', trim: '#4b2d18' },
};

export const FURNITURE_CATALOG: Record<string, CatalogItemDef> = {
  table: {
    id: 'table',
    name: 'Oak Table',
    category: 'furniture',
    footprint: [2, 1],
    placement: 'floor_solid',
    supportsTabletop: true,
    surfaceY: 0.62,
    color: '#8f5a30',
    accent: '#643a1b',
    shape: 'table',
  },
  desk: {
    id: 'desk',
    name: 'Study Desk',
    category: 'furniture',
    footprint: [2, 1],
    placement: 'floor_solid',
    supportsTabletop: true,
    surfaceY: 0.62,
    color: '#734625',
    accent: '#c49a52',
    shape: 'desk',
  },
  chair: {
    id: 'chair',
    name: 'Wooden Chair',
    category: 'furniture',
    footprint: [1, 1],
    placement: 'floor_solid',
    color: '#9b6438',
    accent: '#b4483a',
    shape: 'chair',
  },
  bed: {
    id: 'bed',
    name: 'Traveler Bed',
    category: 'furniture',
    footprint: [1, 2],
    placement: 'floor_solid',
    color: '#6e4223',
    accent: '#9c3a32',
    shape: 'bed',
  },
  bookshelf: {
    id: 'bookshelf',
    name: 'Bookshelf',
    category: 'furniture',
    footprint: [2, 1],
    placement: 'floor_solid',
    color: '#6a4021',
    accent: '#d09b48',
    shape: 'bookshelf',
  },
  hearth: {
    id: 'hearth',
    name: 'Stone Hearth',
    category: 'furniture',
    footprint: [2, 1],
    placement: 'floor_solid',
    emitsLight: { color: 0xff8d3b, intensity: 2.2, distance: 7.5 },
    color: '#666b73',
    accent: '#ff7b29',
    shape: 'hearth',
  },
  chest: {
    id: 'chest',
    name: 'Storage Chest',
    category: 'furniture',
    footprint: [1, 1],
    placement: 'floor_solid',
    color: '#7d4c26',
    accent: '#d4af37',
    shape: 'chest',
  },
  rug_small: {
    id: 'rug_small',
    name: 'Woven Mat',
    category: 'decor',
    footprint: [1, 1],
    placement: 'floor_walkable',
    color: '#a84438',
    accent: '#e2bc6b',
    shape: 'rug',
  },
  rug_large: {
    id: 'rug_large',
    name: 'Hearth Rug',
    category: 'decor',
    footprint: [2, 2],
    placement: 'floor_walkable',
    color: '#7b3532',
    accent: '#d9b25f',
    shape: 'rug',
  },
  plant: {
    id: 'plant',
    name: 'Potted Fern',
    category: 'tabletop',
    footprint: [1, 1],
    placement: 'tabletop',
    color: '#4e8a45',
    accent: '#a85a3a',
    shape: 'plant',
  },
  lamp: {
    id: 'lamp',
    name: 'Warm Lantern',
    category: 'tabletop',
    footprint: [1, 1],
    placement: 'tabletop',
    emitsLight: { color: 0xffb35c, intensity: 1.5, distance: 5.5 },
    color: '#d89b3c',
    accent: '#ffe39b',
    shape: 'lamp',
  },
  mug: {
    id: 'mug',
    name: 'Ale Mug',
    category: 'tabletop',
    footprint: [1, 1],
    placement: 'tabletop',
    color: '#9b673c',
    accent: '#f0dfbe',
    shape: 'mug',
  },
  books: {
    id: 'books',
    name: 'Book Stack',
    category: 'tabletop',
    footprint: [1, 1],
    placement: 'tabletop',
    color: '#3e6a8c',
    accent: '#a84038',
    shape: 'books',
  },
  banner: {
    id: 'banner',
    name: 'Crest Banner',
    category: 'decor',
    footprint: [1, 1],
    placement: 'wall',
    color: '#9b3532',
    accent: '#e0bc5c',
    shape: 'banner',
  },
};

export const NPC_HOUSE_LABELS: Record<string, string> = {
  house_15_20: "Blacksmith's Cottage",
  house_19_19: "Merchant's Quarters",
  house_23_18: "Town Guard's Barracks",
  house_15_29: "Bard's Parlor",
  house_30_27: "Weaver's Home",
  house_23_32: "Baker's Cottage",
  house_29_32: "Elder's Study",
  house_32_24: "Carpenter's House",
  house_2_19: "River Farmer's Homestead",
};

type PresetLayout = Omit<RoomLayout, 'houseId'>;

export const NPC_ROOM_PRESETS: Record<string, PresetLayout> = {
  house_15_20: {
    floorStyle: 'cobble',
    wallStyle: 'stone',
    customSprites: {},
    items: [
      { uid: 'npc_hearth', catalogId: 'hearth', i: 4, j: 0, rot: 0, surface: 'floor' },
      { uid: 'npc_table', catalogId: 'table', i: 2, j: 3, rot: 0, surface: 'floor' },
      { uid: 'npc_mug', catalogId: 'mug', i: 2, j: 3, rot: 0, surface: 'tabletop' },
      { uid: 'npc_lamp', catalogId: 'lamp', i: 3, j: 3, rot: 0, surface: 'tabletop' },
      { uid: 'npc_chair', catalogId: 'chair', i: 2, j: 4, rot: 2, surface: 'floor' },
      { uid: 'npc_chest', catalogId: 'chest', i: 8, j: 1, rot: 0, surface: 'floor' },
      { uid: 'npc_bed', catalogId: 'bed', i: 8, j: 5, rot: 0, surface: 'floor' },
    ],
  },
  house_19_19: {
    floorStyle: 'tavern',
    wallStyle: 'plaster',
    customSprites: {},
    items: [
      { uid: 'npc_rug', catalogId: 'rug_large', i: 4, j: 3, rot: 0, surface: 'floor' },
      { uid: 'npc_desk', catalogId: 'desk', i: 2, j: 1, rot: 0, surface: 'floor' },
      { uid: 'npc_books', catalogId: 'books', i: 2, j: 1, rot: 0, surface: 'tabletop' },
      { uid: 'npc_lamp', catalogId: 'lamp', i: 3, j: 1, rot: 0, surface: 'tabletop' },
      { uid: 'npc_shelf', catalogId: 'bookshelf', i: 6, j: 0, rot: 0, surface: 'floor' },
      { uid: 'npc_chest', catalogId: 'chest', i: 1, j: 5, rot: 0, surface: 'floor' },
      { uid: 'npc_banner', catalogId: 'banner', i: 4, j: 0, rot: 0, surface: 'wall' },
    ],
  },
  house_23_18: {
    floorStyle: 'cobble',
    wallStyle: 'stone',
    customSprites: {},
    items: [
      { uid: 'npc_bed', catalogId: 'bed', i: 1, j: 1, rot: 0, surface: 'floor' },
      { uid: 'npc_table', catalogId: 'table', i: 5, j: 2, rot: 0, surface: 'floor' },
      { uid: 'npc_lamp', catalogId: 'lamp', i: 5, j: 2, rot: 0, surface: 'tabletop' },
      { uid: 'npc_chair1', catalogId: 'chair', i: 5, j: 3, rot: 2, surface: 'floor' },
      { uid: 'npc_chest', catalogId: 'chest', i: 8, j: 1, rot: 0, surface: 'floor' },
      { uid: 'npc_banner', catalogId: 'banner', i: 3, j: 0, rot: 0, surface: 'wall' },
    ],
  },
  house_15_29: {
    floorStyle: 'oak',
    wallStyle: 'panel',
    customSprites: {},
    items: [
      { uid: 'npc_rug', catalogId: 'rug_large', i: 4, j: 3, rot: 0, surface: 'floor' },
      { uid: 'npc_hearth', catalogId: 'hearth', i: 4, j: 0, rot: 0, surface: 'floor' },
      { uid: 'npc_table', catalogId: 'table', i: 1, j: 3, rot: 0, surface: 'floor' },
      { uid: 'npc_mug', catalogId: 'mug', i: 2, j: 3, rot: 0, surface: 'tabletop' },
      { uid: 'npc_plant', catalogId: 'plant', i: 8, j: 1, rot: 0, surface: 'floor' },
      { uid: 'npc_bed', catalogId: 'bed', i: 8, j: 4, rot: 0, surface: 'floor' },
    ],
  },
  house_30_27: {
    floorStyle: 'oak',
    wallStyle: 'plaster',
    customSprites: {},
    items: [
      { uid: 'npc_rug', catalogId: 'rug_large', i: 3, j: 2, rot: 0, surface: 'floor' },
      { uid: 'npc_desk', catalogId: 'desk', i: 6, j: 1, rot: 0, surface: 'floor' },
      { uid: 'npc_plant', catalogId: 'plant', i: 6, j: 1, rot: 0, surface: 'tabletop' },
      { uid: 'npc_lamp', catalogId: 'lamp', i: 7, j: 1, rot: 0, surface: 'tabletop' },
      { uid: 'npc_chair', catalogId: 'chair', i: 6, j: 2, rot: 2, surface: 'floor' },
      { uid: 'npc_bed', catalogId: 'bed', i: 1, j: 1, rot: 0, surface: 'floor' },
    ],
  },
  house_23_32: {
    floorStyle: 'brick',
    wallStyle: 'plaster',
    customSprites: {},
    items: [
      { uid: 'npc_hearth', catalogId: 'hearth', i: 2, j: 0, rot: 0, surface: 'floor' },
      { uid: 'npc_table', catalogId: 'table', i: 4, j: 3, rot: 0, surface: 'floor' },
      { uid: 'npc_mug', catalogId: 'mug', i: 4, j: 3, rot: 0, surface: 'tabletop' },
      { uid: 'npc_lamp', catalogId: 'lamp', i: 5, j: 3, rot: 0, surface: 'tabletop' },
      { uid: 'npc_chair', catalogId: 'chair', i: 3, j: 3, rot: 1, surface: 'floor' },
      { uid: 'npc_chest', catalogId: 'chest', i: 8, j: 1, rot: 0, surface: 'floor' },
    ],
  },
  house_29_32: {
    floorStyle: 'oak',
    wallStyle: 'panel',
    customSprites: {},
    items: [
      { uid: 'npc_shelf1', catalogId: 'bookshelf', i: 1, j: 0, rot: 0, surface: 'floor' },
      { uid: 'npc_shelf2', catalogId: 'bookshelf', i: 6, j: 0, rot: 0, surface: 'floor' },
      { uid: 'npc_desk', catalogId: 'desk', i: 4, j: 2, rot: 0, surface: 'floor' },
      { uid: 'npc_books', catalogId: 'books', i: 4, j: 2, rot: 0, surface: 'tabletop' },
      { uid: 'npc_lamp', catalogId: 'lamp', i: 5, j: 2, rot: 0, surface: 'tabletop' },
      { uid: 'npc_chair', catalogId: 'chair', i: 4, j: 3, rot: 2, surface: 'floor' },
    ],
  },
  house_32_24: {
    floorStyle: 'oak',
    wallStyle: 'panel',
    customSprites: {},
    items: [
      { uid: 'npc_table', catalogId: 'table', i: 2, j: 2, rot: 0, surface: 'floor' },
      { uid: 'npc_lamp', catalogId: 'lamp', i: 2, j: 2, rot: 0, surface: 'tabletop' },
      { uid: 'npc_chest', catalogId: 'chest', i: 6, j: 1, rot: 0, surface: 'floor' },
      { uid: 'npc_bed', catalogId: 'bed', i: 8, j: 2, rot: 0, surface: 'floor' },
      { uid: 'npc_rug', catalogId: 'rug_small', i: 4, j: 5, rot: 0, surface: 'floor' },
    ],
  },
  house_2_19: {
    floorStyle: 'brick',
    wallStyle: 'plaster',
    customSprites: {},
    items: [
      { uid: 'npc_hearth', catalogId: 'hearth', i: 4, j: 0, rot: 0, surface: 'floor' },
      { uid: 'npc_bed', catalogId: 'bed', i: 1, j: 1, rot: 0, surface: 'floor' },
      { uid: 'npc_table', catalogId: 'table', i: 6, j: 3, rot: 0, surface: 'floor' },
      { uid: 'npc_plant', catalogId: 'plant', i: 6, j: 3, rot: 0, surface: 'tabletop' },
      { uid: 'npc_chair', catalogId: 'chair', i: 6, j: 4, rot: 2, surface: 'floor' },
      { uid: 'npc_rug', catalogId: 'rug_large', i: 3, j: 3, rot: 0, surface: 'floor' },
    ],
  },
};

export function isValidFloorStyle(id: string): boolean {
  return Object.prototype.hasOwnProperty.call(FLOOR_STYLES, id);
}

export function isValidWallStyle(id: string): boolean {
  return Object.prototype.hasOwnProperty.call(WALL_STYLES, id);
}

export function getNpcRoomLayout(houseId: string): RoomLayout {
  const preset = NPC_ROOM_PRESETS[houseId];
  if (!preset) {
    return createDefaultRoomLayout(houseId);
  }
  return {
    houseId,
    floorStyle: preset.floorStyle,
    wallStyle: preset.wallStyle,
    items: preset.items.map((item) => ({ ...item })),
    customSprites: {},
  };
}

export function createDefaultRoomLayout(houseId: string, ownerToken?: string, ownerName?: string): RoomLayout {
  return {
    houseId,
    ownerToken,
    ownerName,
    floorStyle: ROOM_CONFIG.defaultFloorStyle,
    wallStyle: ROOM_CONFIG.defaultWallStyle,
    customSprites: {},
    items: [
      { uid: 'starter_desk', catalogId: 'desk', i: 4, j: 2, rot: 0, surface: 'floor' },
      { uid: 'starter_lamp', catalogId: 'lamp', i: 5, j: 2, rot: 0, surface: 'tabletop' },
      { uid: 'starter_chair', catalogId: 'chair', i: 4, j: 3, rot: 2, surface: 'floor' },
      { uid: 'starter_rug', catalogId: 'rug_large', i: 3, j: 3, rot: 0, surface: 'floor' },
    ],
  };
}
