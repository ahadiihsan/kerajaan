import { idx, T, type WorldGrid } from './WorldGrid';

export const HOUSE_WOOD_COST = 6;
export const HOUSE_BUILD_MS = 2 * 60 * 1000;
export const HOUSE_ACCELERATION = 2;

export const HOUSE_STYLES = [
  { roof: 'thatch', label: 'Thatch cottage' },
  { roof: '#b4532f', label: 'Terracotta cottage' },
  { roof: '#56637f', label: 'Slate cottage' },
] as const;

export type HouseRoof = (typeof HOUSE_STYLES)[number]['roof'];
export const DEFAULT_HOUSE_ROOF = HOUSE_STYLES[0].roof;

export function isHouseRoof(value: unknown): value is HouseRoof {
  return HOUSE_STYLES.some(({ roof }) => roof === value);
}

export function houseFootprint(grid: WorldGrid, i: number, j: number): number[] | null {
  if (!Number.isInteger(i) || !Number.isInteger(j)) return null;
  const level = grid.H[idx(i, j)];
  const tiles: number[] = [];
  for (let z = j - 1; z <= j + 1; z++) {
    for (let x = i - 1; x <= i + 1; x++) {
      const k = idx(x, z);
      if (!grid.walkable(x, z) || grid.stairs.has(k) || grid.H[k] !== level ||
          (grid.TYPE[k] !== T.GRASS && grid.TYPE[k] !== T.FIELD)) return null;
      tiles.push(k);
    }
  }
  return tiles;
}

export function hasHouseEntrance(grid: WorldGrid, i: number, j: number): boolean {
  const k = idx(i, j + 2);
  return grid.walkable(i, j + 2) && !grid.stairs.has(k) && grid.baseLv(k) === grid.H[idx(i, j)];
}
