import type { PlayerRole } from '../auth/types';
import type { TileCoord } from '../world/WorldGrid';
import { DEFAULT_HOUSE_ROOF, type HouseRoof } from '../world/HouseConstruction';
import * as THREE from 'three';
import type { WorldCoopSnapshot } from '../../server/coopWorld';
import type { PlayerData } from '../../server/multiplayerServer';
import type { HeroController } from '../entities/HeroController';
import type { NavigationGrid } from '../world/NavigationGrid';
import { getOrCreateOwnerToken } from '../world/LocalRoomStorage';
import type { RoomLayout } from '../world/RoomTypes';
import type { WorldVegetation } from '../world/Vegetation';
import type { WorldGrid } from '../world/WorldGrid';
import { RemoteTraveler } from './RemoteTraveler';

export interface MultiplayerCallbacks {
  onStatusChange?: (connected: boolean, playerCount: number) => void;
  onChatMessage?: (id: string, name: string, text: string) => void;
  onSystemMessage?: (text: string) => void;
  onToast?: (msg: string, ms?: number) => void;
  onHouseChanged?: (id: string) => void;
  onRoomUpdated?: (houseId: string, layout: RoomLayout) => void;
}

export class MultiplayerManager {
  public localId: string | null = null;
  public isConnected = false;
  public role: PlayerRole = 'player';
  public currentLocation = 'village';
  public readonly peers = new Map<string, RemoteTraveler>();
  public readonly rooms = new Map<string, RoomLayout>();

  private socket: WebSocket | null = null;
  private lastSendAt = 0;
  private readonly sendIntervalMs = 50;
  private reconnectTimer: number | null = null;

  private readonly scene: THREE.Scene;
  private readonly grid: WorldGrid;
  private activeScene: THREE.Scene;
  private activeGrid: NavigationGrid;
  private readonly vegetation: WorldVegetation;
  private readonly labelsContainer: HTMLElement;
  private readonly callbacks: MultiplayerCallbacks;
  private token: string | null;
  private hero!: HeroController;

  constructor(opts: {
    scene: THREE.Scene;
    grid: WorldGrid;
    vegetation: WorldVegetation;
    labelsContainer: HTMLElement;
    token?: string | null;
    callbacks?: MultiplayerCallbacks;
  }) {
    this.scene = opts.scene;
    this.grid = opts.grid;
    this.activeScene = opts.scene;
    this.activeGrid = opts.grid;
    this.vegetation = opts.vegetation;
    this.labelsContainer = opts.labelsContainer;
    this.token = opts.token ?? null;
    this.callbacks = opts.callbacks ?? {};
  }

  public attachHero(hero: HeroController): void {
    this.hero = hero;
  }

  public setToken(token: string | null): void {
    this.token = token;
  }

  public connect(): void {
    if (this.socket && (this.socket.readyState === WebSocket.OPEN || this.socket.readyState === WebSocket.CONNECTING)) {
      return;
    }

    let wsUrl: string;
    const params = new URLSearchParams(window.location.search);
    const customServer = params.get('server');
    if (customServer) {
      try {
        const parsed = new URL(customServer, window.location.href);
        if (parsed.protocol !== 'ws:' && parsed.protocol !== 'wss:') return;
        wsUrl = parsed.toString();
      } catch {
        return;
      }
    } else if (import.meta.env.DEV) {
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      wsUrl = `${protocol}//${window.location.host}/ws`;
    } else {
      wsUrl = 'wss://empire.ahadiihsan.com/ws';
    }

    try {
      this.socket = new WebSocket(this.token ? `${wsUrl}?token=${encodeURIComponent(this.token)}` : wsUrl);
      this.socket.onopen = () => {
        this.isConnected = true;
        this.callbacks.onStatusChange?.(true, this.peers.size + 1);
      };
      this.socket.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          this.handleMessage(msg);
        } catch (err) {
          console.error('[Multiplayer] Failed to parse server message:', err);
        }
      };
      this.socket.onclose = () => {
        this.isConnected = false;
        this.role = 'player';
        this.hero?.resolveWoodDeposit();
        this.clearPeers();
        this.callbacks.onStatusChange?.(false, 1);
        if (this.reconnectTimer !== null) window.clearTimeout(this.reconnectTimer);
        this.reconnectTimer = window.setTimeout(() => this.connect(), 3000);
      };
      this.socket.onerror = () => {
        // Silently handled by onclose reconnect + offline fallback.
      };
    } catch {
      // Offline mode fallback.
    }
  }

  private send(payload: object): void {
    if (this.socket?.readyState === WebSocket.OPEN) {
      this.socket.send(JSON.stringify(payload));
    }
  }

  public sendChat(text: string): void {
    this.send({ type: 'chat', text });
  }

  public sendName(name: string): void {
    this.send({ type: 'set_name', name });
  }

  public sendTreeHit(treeIndex: number): void {
    const tree = this.vegetation.trees[treeIndex];
    if (!tree) return;
    this.send({ type: 'tree_hit', treeIndex, i: tree.i, j: tree.j });
  }

  public sendWoodLoot(dropId: string): void {
    this.send({ type: 'wood_loot', dropId });
  }

  public sendBlueprintPlace(i: number, j: number, roof: HouseRoof): void {
    this.send({ type: 'blueprint_place', i, j, roof, ownerToken: getOrCreateOwnerToken() });
  }

  public sendBlueprintDestroy(id: string): void {
    this.send({ type: 'blueprint_destroy', id });
  }

  public speedUpConstruction(): void {
    const site = this.hero.buildingSite;
    if (!this.isConnected || this.role !== 'admin' || !site?.shared?.id ||
        site.completesAt === undefined || site.accelerated) return;
    this.send({ type: 'construction_speed_up', siteId: site.shared.id });
  }

  public sendHouseAction(id: string, destination?: TileCoord): void {
    this.send(destination
      ? { type: 'house_move', id, i: destination[0], j: destination[1] }
      : { type: 'house_destroy', id });
  }

  public sendWoodDeposit(amount: number, siteId?: string): void {
    this.send({ type: 'wood_deposit', amount, siteId });
  }

  public setLocation(location: string, scene: THREE.Scene, grid: NavigationGrid): void {
    this.currentLocation = location;
    this.activeScene = scene;
    this.activeGrid = grid;
    this.send({ type: 'set_location', location });
  }

  public sendRoomUpdate(houseId: string, ownerToken: string, layout: RoomLayout): void {
    this.send({ type: 'room_update', houseId, ownerToken, layout });
  }

  public getRoomLayout(houseId: string): RoomLayout | undefined {
    return this.rooms.get(houseId);
  }

  public update(dt: number, camYaw: number): void {
    for (const peer of this.peers.values()) {
      const visible = peer.location === this.currentLocation;
      if (visible) peer.attachToScene(this.activeScene);
      peer.update(dt, camYaw, this.activeGrid, visible);
    }

    if (this.isConnected && this.hero) {
      const now = performance.now();
      if (now - this.lastSendAt >= this.sendIntervalMs) {
        this.lastSendAt = now;
        this.send({
          type: 'update',
          x: this.hero.x,
          z: this.hero.z,
          face: this.hero.face,
          frame: this.hero.frame,
          crouch: this.hero.crouch,
          swing: this.hero.swing,
          location: this.currentLocation,
        });
      }
    }
  }

  private handleMessage(msg: any): void {
    switch (msg.type) {
      case 'welcome': {
        const isFirstWelcome = this.localId === null;
        this.localId = msg.id;
        this.role = msg.role === 'admin' ? 'admin' : 'player';
        if (msg.player) {
          if (isFirstWelcome) {
            this.hero.setSpawnTile(msg.player.x, msg.player.z);
          }
          if (msg.player.name) {
            this.hero.name = msg.player.name;
            this.callbacks.onSystemMessage?.(`Connected as ${msg.player.name}.`);
          }
        }
        this.clearPeers();
        if (Array.isArray(msg.existingPlayers)) {
          for (const p of msg.existingPlayers as PlayerData[]) {
            this.spawnPeer(p);
          }
        }
        if (msg.worldState) {
          this.hydrateWorldState(msg.worldState as WorldCoopSnapshot, msg.serverTime, msg.canDestroyBlueprint === true, new Set<string>(msg.ownedHouseIds));
        }
        this.callbacks.onStatusChange?.(true, this.peers.size + 1);
        break;
      }

      case 'player_joined': {
        if (msg.player && msg.player.id !== this.localId) {
          this.spawnPeer(msg.player as PlayerData);
          this.callbacks.onStatusChange?.(true, this.peers.size + 1);
          this.callbacks.onSystemMessage?.(`${msg.player.name} joined Kerajaan.`);
        }
        break;
      }

      case 'player_left': {
        const peer = this.peers.get(msg.id);
        if (peer) {
          this.callbacks.onSystemMessage?.(`${peer.name} left.`);
          peer.destroy(this.scene);
          this.peers.delete(msg.id);
          this.callbacks.onStatusChange?.(true, this.peers.size + 1);
        }
        break;
      }

      case 'state_sync': {
        if (!Array.isArray(msg.players)) break;
        for (const p of msg.players as PlayerData[]) {
          if (p.id === this.localId) continue;
          const peer = this.peers.get(p.id);
          if (peer) peer.applyState(p);
          else this.spawnPeer(p);
        }
        break;
      }

      case 'player_chat': {
        if (msg.id !== this.localId) {
          this.peers.get(msg.id)?.showChat(msg.text);
        }
        this.callbacks.onChatMessage?.(msg.id, msg.name, msg.text);
        break;
      }

      case 'player_renamed': {
        if (msg.id === this.localId) {
          this.hero.name = msg.name;
        } else {
          this.peers.get(msg.id)?.setName(msg.name);
        }
        this.callbacks.onSystemMessage?.(`Traveler is now known as ${msg.name}.`);
        break;
      }

      case 'tree_updated': {
        const drop = msg.drop;
        this.hero.applyTreeHitVisualAndFX(msg.treeIndex, msg.hits, false);
        if (drop) {
          this.hero.spawnWoodDrop(drop.id, drop.i, drop.j, drop.quantity);
          if (msg.playerId === this.localId) {
            this.callbacks.onToast?.('Click or tap the logs to collect wood.', 2000);
          }
        }
        break;
      }

      case 'wood_looted': {
        this.hero.removeWoodDrop(msg.dropId);
        if (msg.playerId === this.localId) {
          this.hero.wood += msg.quantity;
          this.hero.onBuildStatusChange?.();
          this.callbacks.onToast?.(`+${msg.quantity} wood`, 1600);
        }
        break;
      }

      case 'blueprint_placed': {
        this.hero.applyBlueprintLocal(
          msg.i,
          msg.j,
          msg.roof ?? DEFAULT_HOUSE_ROOF,
          true,
          msg.playerId === this.localId ? undefined : msg.playerName,
          { id: msg.id, canDestroy: msg.playerId === this.localId }
        );
        break;
      }

      case 'blueprint_destroyed': {
        const site = this.hero.buildingSite;
        if (site?.shared && site.shared.id === msg.id) this.hero.removeBlueprint(site);
        if (msg.drop) this.hero.spawnWoodDrop(msg.drop.id, msg.drop.i, msg.drop.j, msg.drop.quantity);
        this.callbacks.onToast?.('Blueprint destroyed.');
        break;
      }

      case 'wood_deposited': {
        if (msg.playerId === this.localId) {
          this.hero.resolveWoodDeposit(msg.accepted);
        }
        this.hero.applyWoodDepositLocal(
          msg.stored,
          msg.accepted,
          true,
          msg.playerId === this.localId ? undefined : msg.playerName,
          this.localDeadline(msg.completesAt, msg.serverTime)
        );
        break;
      }

      case 'role_updated': {
        this.role = msg.role === 'admin' ? 'admin' : 'player';
        this.hero.onBuildStatusChange?.();
        break;
      }

      case 'construction_accelerated': {
        const site = this.hero.buildingSite;
        const deadline = this.localDeadline(msg.completesAt, msg.serverTime);
        if (site?.shared?.id && site.shared.id === msg.siteId && deadline !== undefined) {
          this.hero.applyWoodDepositLocal(site.stored, 0, false, undefined, deadline, true);
        }
        this.callbacks.onToast?.('Construction is now running at double speed.');
        break;
      }

      case 'house_completed': {
        this.hero.applyHouseCompletedLocal(
          msg.i,
          msg.j,
          msg.roof ?? 'thatch',
          true,
          msg.playerId === this.localId ? undefined : msg.playerName,
          { id: msg.id, ownerToken: msg.ownerToken, ownerName: msg.ownerName, shared: true, canManage: msg.canManage }
        );
        if (msg.room && msg.id) {
          this.rooms.set(msg.id, msg.room as RoomLayout);
        }
        break;
      }

      case 'house_moved':
      case 'house_destroyed': {
        const house = this.hero.findHouse(msg.id);
        const moved = msg.type === 'house_moved';
        if (house?.shared) {
          this.callbacks.onHouseChanged?.(house.id);
          this.hero.applyHouseChanged(house, moved ? [msg.i, msg.j] : undefined);
        }
        if (!moved) this.rooms.delete(msg.id);
        this.callbacks.onToast?.(moved ? 'House moved.' : 'House destroyed.');
        break;
      }

      case 'room_updated': {
        if (msg.houseId && msg.layout) {
          this.rooms.set(msg.houseId, msg.layout as RoomLayout);
          this.callbacks.onRoomUpdated?.(msg.houseId, msg.layout as RoomLayout);
        }
        break;
      }

      case 'action_rejected': {
        if (msg.action === 'wood_deposit') this.hero.resolveWoodDeposit();
        if (msg.message) this.callbacks.onToast?.(msg.message, 2500);
        break;
      }
    }
  }

  private localDeadline(completesAt?: number, serverTime?: number): number | undefined {
    return completesAt === undefined || serverTime === undefined
      ? undefined
      : Date.now() + completesAt - serverTime;
  }

  private hydrateWorldState(snapshot: WorldCoopSnapshot, serverTime: number | undefined, canDestroy: boolean, ownedHouses: Set<string>): void {
    for (const [indexStr, hits] of Object.entries(snapshot.treeHits)) {
      const idxNum = Number(indexStr);
      if (hits > 0) this.vegetation.setTreeHitVisual(idxNum, hits);
    }
    for (const drop of snapshot.woodDrops) {
      this.hero.spawnWoodDrop(drop.id, drop.i, drop.j, drop.quantity);
    }
    this.rooms.clear();
    if (snapshot.rooms) {
      for (const [houseId, layout] of Object.entries(snapshot.rooms)) {
        this.rooms.set(houseId, layout);
      }
    }
    const site = snapshot.buildingSite;
    const current = this.hero.buildingSite;
    if (current?.shared) {
      if (site && current.shared.id === site.id) {
        current.shared.canDestroy = canDestroy;
      } else {
        const completedId = current.shared.id
          ? `house_${current.i}_${current.j}_${current.shared.id}`
          : `house_${current.i}_${current.j}`;
        if (!snapshot.completedHouses.some((house) =>
          house.id === completedId && house.i === current.i && house.j === current.j
        )) this.hero.removeBlueprint(current);
      }
    }
    const housesById = new Map(snapshot.completedHouses.map((house) => [house.id, house]));
    for (const house of this.hero.sharedHouses()) {
      const remote = housesById.get(house.id);
      if (!remote || remote.i !== house.i || remote.j !== house.j) {
        this.callbacks.onHouseChanged?.(house.id);
        this.hero.applyHouseChanged(house);
      }
    }
    for (const house of snapshot.completedHouses) {
      this.hero.applyHouseCompletedLocal(house.i, house.j, house.roof, false, undefined, {
        id: house.id,
        ownerToken: house.ownerToken,
        ownerName: house.ownerName,
        shared: true,
        canManage: ownedHouses.has(house.id),
      });
    }
    if (site) {
      this.hero.applyBlueprintLocal(site.i, site.j, site.roof, false, undefined, { id: site.id, canDestroy });
      if (site.stored > 0) {
        this.hero.applyWoodDepositLocal(
          site.stored, site.stored, false, undefined, this.localDeadline(site.completesAt, serverTime), site.accelerated
        );
      }
    }
  }

  private spawnPeer(data: PlayerData): void {
    if (this.peers.has(data.id)) return;
    const peer = new RemoteTraveler(data, this.activeScene, this.labelsContainer);
    this.peers.set(data.id, peer);
  }

  private clearPeers(): void {
    for (const peer of this.peers.values()) {
      peer.destroy(this.scene);
    }
    this.peers.clear();
  }
}
