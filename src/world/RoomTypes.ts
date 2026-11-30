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
