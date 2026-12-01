import { N, ORIGIN, T, WorldGrid, idx, inGrid, wx, wz } from '../world/WorldGrid';
import type { WorldVegetation } from '../world/Vegetation';
import type { WorldBuildings } from '../world/Buildings';
import type { HeroController } from '../entities/HeroController';
import type { Engine } from '../core/Engine';
import type { MultiplayerManager } from '../multiplayer/MultiplayerManager';

const TILE_PX = 4;
const SIZE = N * TILE_PX;

const TILE_COLORS: Record<number, [number, number, number]> = {
  [T.GRASS]: [96, 156, 74],
  [T.COBBLE]: [186, 165, 126],
  [T.FIELD]: [201, 178, 86],
  [T.DIRT]: [156, 123, 82],
  [T.RIVER]: [47, 122, 160],
  [T.BRIDGE]: [128, 84, 48],
};

const ROOF_COLORS = ['#b4532f', '#56637f', '#8a3b2e', '#6f7d3c'];

interface MinimapOptions {
  canvas: HTMLCanvasElement;
  grid: WorldGrid;
  vegetation: WorldVegetation;
  buildings: WorldBuildings;
  hero: HeroController;
  engine: Engine;
  multiplayer: MultiplayerManager;
  onTravel: () => void;
}

const hash = (i: number, j: number): number => {
  const n = Math.sin(i * 127.1 + j * 311.7) * 43758.5453;
  return n - Math.floor(n);
};

export class Minimap {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly base = document.createElement('canvas');
  private readonly grid: WorldGrid;
  private readonly vegetation: WorldVegetation;
  private readonly hero: HeroController;
  private readonly engine: Engine;
  private readonly multiplayer: MultiplayerManager;
  private readonly onTravel: () => void;

  constructor(opts: MinimapOptions) {
    this.canvas = opts.canvas;
    this.grid = opts.grid;
    this.vegetation = opts.vegetation;
    this.hero = opts.hero;
    this.engine = opts.engine;
    this.multiplayer = opts.multiplayer;
    this.onTravel = opts.onTravel;

    this.base.width = this.base.height = SIZE;
    this.canvas.width = this.canvas.height = SIZE;
    this.ctx = this.canvas.getContext('2d')!;
    this.ctx.imageSmoothingEnabled = false;

    this.paintTerrain();
    this.paintBuildings(opts.buildings);
    this.bindTravel();
    this.update();
  }

  private paintTerrain(): void {
    const ctx = this.base.getContext('2d')!;
    const img = ctx.createImageData(SIZE, SIZE);
    const data = img.data;
    for (let j = 0; j < N; j++) {
      for (let i = 0; i < N; i++) {
        const k = idx(i, j);
        const [r, g, b] = TILE_COLORS[this.grid.TYPE[k]] ?? TILE_COLORS[T.GRASS];
        const water = this.grid.isWater(k);
        const shade = water ? 0.92 + hash(i, j) * 0.08 : 0.8 + this.grid.H[k] * 0.09 + hash(i, j) * 0.07;
        const cr = Math.min(255, r * shade);
        const cg = Math.min(255, g * shade);
        const cb = Math.min(255, b * shade);
        for (let y = 0; y < TILE_PX; y++) {
          let p = ((j * TILE_PX + y) * SIZE + i * TILE_PX) * 4;
          for (let x = 0; x < TILE_PX; x++) {
            data[p++] = cr;
            data[p++] = cg;
            data[p++] = cb;
            data[p++] = 255;
          }
        }
      }
    }
    ctx.putImageData(img, 0, 0);

    ctx.fillStyle = 'rgba(22, 38, 22, 0.4)';
    for (let j = 0; j < N; j++) {
      for (let i = 0; i < N; i++) {
        const k = idx(i, j);
        if (this.grid.isWater(k)) continue;
        const h = this.grid.H[k];
        if (i < N - 1 && !this.grid.isWater(idx(i + 1, j)) && this.grid.H[idx(i + 1, j)] !== h) {
          ctx.fillRect((i + 1) * TILE_PX - 1, j * TILE_PX, 1, TILE_PX);
        }
        if (j < N - 1 && !this.grid.isWater(idx(i, j + 1)) && this.grid.H[idx(i, j + 1)] !== h) {
          ctx.fillRect(i * TILE_PX, (j + 1) * TILE_PX - 1, TILE_PX, 1);
        }
      }
    }
  }

  private paintBuildings(buildings: WorldBuildings): void {
    const ctx = this.base.getContext('2d')!;
    buildings.houses.forEach((house, n) => {
      ctx.fillStyle = '#2a1a0e';
      this.block(ctx, house.i, house.j, 3.4);
      ctx.fillStyle = ROOF_COLORS[n % ROOF_COLORS.length];
      this.block(ctx, house.i, house.j, 2.6);
    });
    const doors = [buildings.chapel.door, buildings.mosque.door, buildings.mill.door];
    ctx.fillStyle = '#2a1a0e';
    for (const [i, j] of doors) this.block(ctx, i, j, 2.8);
    ctx.fillStyle = '#f2cf74';
    for (const [i, j] of doors) this.block(ctx, i, j, 1.6);
  }

  private paintTrees(): void {
    const ctx = this.ctx;
    ctx.fillStyle = '#2c6130';
    for (const tree of this.vegetation.trees) {
      if (tree.chopped) continue;
      const x = Math.round((tree.x + ORIGIN) * TILE_PX);
      const y = Math.round((tree.z + ORIGIN) * TILE_PX);
      ctx.fillRect(x - 1, y - 1, 2, 2);
    }
  }

  private bindTravel(): void {
    this.canvas.closest('button')?.addEventListener('click', (event) => {
      const rect = this.canvas.getBoundingClientRect();
      const u = (event.clientX - rect.left) / rect.width - 0.5;
      const v = (event.clientY - rect.top) / rect.height - 0.5;
      if (Math.hypot(u, v) > 0.5) return;
      const i = Math.floor((u + 0.5) * N);
      const j = Math.floor((v + 0.5) * N);
      if (!inGrid(i, j)) return;
      const x = wx(i);
      const z = wz(j);
      this.engine.goal.target.set(x, this.grid.groundY(x, z) + 0.75, z);
      this.onTravel();
    });
  }

  public update(): void {
    const { ctx } = this;
    ctx.clearRect(0, 0, SIZE, SIZE);
    ctx.drawImage(this.base, 0, 0);
    this.paintTrees();
    this.drawActors();
  }

  private drawActors(): void {
    const { ctx } = this;
    for (const peer of this.multiplayer.peers.values()) {
      this.dot(peer.mesh.position.x, peer.mesh.position.z, '#9cf5b2', 2);
    }
    const x = (this.hero.x + ORIGIN) * TILE_PX;
    const y = (this.hero.z + ORIGIN) * TILE_PX;
    const dx = -Math.sin(this.engine.cam.yaw);
    const dy = -Math.cos(this.engine.cam.yaw);
    ctx.fillStyle = '#2a1a0e';
    ctx.beginPath();
    ctx.arc(x, y, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffe08b';
    ctx.beginPath();
    ctx.arc(x, y, 2.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ffe08b';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + dx * 10, y + dy * 10);
    ctx.stroke();
  }

  private dot(x: number, z: number, color: string, radius: number): void {
    const { ctx } = this;
    const cx = (x + ORIGIN) * TILE_PX;
    const cy = (z + ORIGIN) * TILE_PX;
    ctx.fillStyle = '#2a1a0e';
    ctx.beginPath();
    ctx.arc(cx, cy, radius + 1, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.fill();
  }

  private block(ctx: CanvasRenderingContext2D, i: number, j: number, tiles: number): void {
    const size = tiles * TILE_PX;
    ctx.fillRect((i + 0.5) * TILE_PX - size / 2, (j + 0.5) * TILE_PX - size / 2, size, size);
  }
}
