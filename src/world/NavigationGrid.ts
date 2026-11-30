import type * as THREE from 'three';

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
  findPath(si: number, sj: number, gi: number, gj: number, neighbors?: Array<[number, number]>): Array<[number, number]> | null;
}
