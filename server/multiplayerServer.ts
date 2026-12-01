import type { IncomingMessage } from 'node:http';
import { WebSocket, WebSocketServer } from 'ws';
import { TRAVELER_FRAME_COUNT } from '../src/entities/TravelerFrames';
import { CoopWorldStore } from './coopWorld';
import { resolveToken, type PlayerIdentity } from './auth/authService';
import { createGuestName } from './auth/guestToken';

export interface PlayerData {
  id: string;
  name: string;
  x: number;
  z: number;
  face: 1 | -1;
  frame: number;
  crouch: number;
  swing: number;
  location: string;
  lastUpdate: number;
}

const PLAZA_SPAWN_TILES: Array<[number, number]> = [
  [22, 25],
  [22, 24],
  [24, 24],
  [24, 26],
  [21, 25],
  [23, 27],
];

const wx = (i: number): number => i - 22 + 0.5;
const wz = (j: number): number => j - 22 + 0.5;

const LOCATION_RE = /^(village|room:house_\d+_\d+(?:_[\w-]+)?)$/;

export class MultiplayerServer {
  public wss: WebSocketServer;
  private players: Map<string, PlayerData> = new Map();
  private principals = new Map<string, string>();
  private sockets: Map<string, WebSocket> = new Map();
  private broadcastInterval: NodeJS.Timeout | null = null;
  private nextPlayerNumber = 1;
  private readonly coop: CoopWorldStore;

  constructor(serverOptions?: { noServer?: boolean; port?: number }, private readonly now = Date.now) {
    this.coop = new CoopWorldStore(now);
    this.wss = new WebSocketServer({ ...(serverOptions || { noServer: true }), maxPayload: 262144 });
    this.setupListeners();
    this.startBroadcastLoop();
  }

  private setupListeners(): void {
    this.wss.on('connection', (ws: WebSocket, req: IncomingMessage) => {
      void this.handleConnection(ws, req);
    });
  }

  private async handleConnection(ws: WebSocket, req: IncomingMessage): Promise<void> {
    const { identity, owner, accountToken } = await this.resolveIdentity(req);
    const playerId = `player_${Math.random().toString(36).substring(2, 9)}`;
    const principal = owner ?? playerId;
    const index = this.nextPlayerNumber - 1;
    this.nextPlayerNumber++;

    const [si, sj] = PLAZA_SPAWN_TILES[index % PLAZA_SPAWN_TILES.length];

    const newPlayer: PlayerData = {
      id: playerId,
      name: identity.name,
      x: wx(si),
      z: wz(sj),
      face: 1,
      frame: 0,
      crouch: 0,
      swing: 0,
      location: 'village',
      lastUpdate: Date.now(),
    };

    this.players.set(playerId, newPlayer);
    this.sockets.set(playerId, ws);
    this.principals.set(playerId, principal);

    console.log(`[Multiplayer] 🎮 ${newPlayer.name} (${playerId}) connected. Total: ${this.players.size}`);

    const existingList = Array.from(this.players.values()).filter((p) => p.id !== playerId);
    ws.send(
      JSON.stringify({
        type: 'welcome',
        id: playerId,
        player: newPlayer,
        role: identity.role,
        existingPlayers: existingList,
        worldState: this.coop.getSnapshot(),
        serverTime: this.now(),
        ownedHouseIds: this.coop.ownedHouseIds(principal),
        canDestroyBlueprint: this.coop.canDestroyBlueprint(principal),
      })
    );

    this.broadcast(
      {
        type: 'player_joined',
        player: newPlayer,
      },
      playerId
    );

    ws.on('message', (data: string | Buffer) => {
      try {
        const msg = JSON.parse(data.toString());
        this.handleClientMessage(playerId, principal, msg, ws, accountToken);
      } catch (err) {
        console.error('[Multiplayer] Invalid message format:', err);
      }
    });

    ws.on('close', () => {
      console.log(`[Multiplayer] 🚪 ${newPlayer.name} (${playerId}) disconnected.`);
      this.players.delete(playerId);
      this.sockets.delete(playerId);
      this.principals.delete(playerId);
      this.broadcast({
        type: 'player_left',
        id: playerId,
      });
    });

    ws.on('error', (err) => {
      console.error(`[Multiplayer] Socket error for ${playerId}:`, err);
    });
  }

  private async resolveIdentity(req: IncomingMessage): Promise<{ identity: PlayerIdentity; owner?: string; accountToken?: string }> {
    let token: string | null = null;
    try {
      token = new URL(req.url ?? '/', 'http://localhost').searchParams.get('token');
    } catch {
      token = null;
    }
    try {
      const identity = await resolveToken(token);
      if (identity) {
        return {
          identity,
          owner: identity.accountId ?? token ?? undefined,
          accountToken: identity.kind === 'account' ? token ?? undefined : undefined,
        };
      }
    } catch (err) {
      console.error('[Multiplayer] Failed to resolve token:', (err as Error).message);
    }
    return {
      identity: { kind: 'guest', role: 'player', name: createGuestName() },
    };
  }

  private handleClientMessage(playerId: string, principal: string, msg: any, ws: WebSocket, accountToken?: string): void {
    const player = this.players.get(playerId);
    if (!player) return;

    switch (msg.type) {
      case 'update': {
        if (Number.isFinite(msg.x)) player.x = Math.max(-24, Math.min(52, msg.x));
        if (Number.isFinite(msg.z)) player.z = Math.max(-24, Math.min(52, msg.z));
        player.face = msg.face === -1 ? -1 : 1;
        player.frame = Number.isFinite(msg.frame) ? Math.max(0, Math.min(TRAVELER_FRAME_COUNT - 1, Math.floor(msg.frame))) : 0;
        player.crouch = Number.isFinite(msg.crouch) ? Math.max(0, Math.min(1, msg.crouch)) : 0;
        player.swing = Number.isFinite(msg.swing) ? Math.max(-1, Math.min(1, msg.swing)) : 0;
        if (typeof msg.location === 'string' && LOCATION_RE.test(msg.location)) {
          player.location = msg.location;
        }
        player.lastUpdate = Date.now();
        break;
      }

      case 'set_location': {
        if (typeof msg.location === 'string' && LOCATION_RE.test(msg.location)) {
          player.location = msg.location;
          player.lastUpdate = Date.now();
        }
        break;
      }

      case 'chat': {
        const text = String(msg.text || '')
          .replace(/[\x00-\x1f\x7f]/g, '')
          .trim()
          .substring(0, 120);
        if (text.length > 0) {
          console.log(`[Chat] <${player.name}>: ${text}`);
          this.broadcast({
            type: 'player_chat',
            id: playerId,
            name: player.name,
            text,
          });
        }
        break;
      }

      case 'set_name': {
        const sanitized = String(msg.name || '')
          .replace(/[\x00-\x1f\x7f]/g, '')
          .trim()
          .substring(0, 20);
        if (sanitized.length > 0) {
          player.name = sanitized;
          this.broadcast({
            type: 'player_renamed',
            id: playerId,
            name: sanitized,
          });
        }
        break;
      }

      case 'tree_hit': {
        const treeIndex = Number(msg.treeIndex);
        const tileI = Number(msg.i);
        const tileJ = Number(msg.j);
        if (!Number.isInteger(tileI) || !Number.isInteger(tileJ)) return;
        const result = this.coop.hitTree(treeIndex, tileI, tileJ);
        if (!result.ok) return;
        this.broadcast({
          type: 'tree_updated',
          treeIndex,
          hits: result.hits,
          drop: result.drop ?? null,
          playerId,
        });
        break;
      }

      case 'wood_loot': {
        const dropId = String(msg.dropId || '');
        const drop = this.coop.lootDrop(dropId);
        if (!drop) return;
        this.broadcast({
          type: 'wood_looted',
          dropId: drop.id,
          playerId,
          playerName: player.name,
          quantity: drop.quantity,
        });
        break;
      }

      case 'blueprint_place': {
        const i = Number(msg.i);
        const j = Number(msg.j);
        const ownerToken = typeof msg.ownerToken === 'string' ? msg.ownerToken : undefined;
        const res = this.coop.placeBlueprint(i, j, ownerToken, player.name, msg.roof, principal);
        if (!res.ok) {
          ws.send(JSON.stringify({ type: 'action_rejected', action: 'blueprint_place', message: res.reason }));
          return;
        }
        this.broadcast({
          type: 'blueprint_placed',
          id: res.site.id,
          i: res.site.i,
          j: res.site.j,
          roof: res.site.roof,
          playerId,
          playerName: player.name,
        });
        break;
      }

      case 'blueprint_destroy': {
        const res = this.coop.destroyBlueprint(msg.id, principal);
        if (!res.ok) {
          ws.send(JSON.stringify({ type: 'action_rejected', action: 'blueprint_destroy', message: res.reason }));
          return;
        }
        this.broadcast({ type: 'blueprint_destroyed', id: res.id, drop: res.drop });
        break;
      }

      case 'wood_deposit': {
        const amount = Number(msg.amount);
        const res = this.coop.depositWood(amount, msg.siteId);
        if (!res.ok) {
          ws.send(JSON.stringify({ type: 'action_rejected', action: 'wood_deposit', message: res.reason }));
          return;
        }
        this.broadcast({
          type: 'wood_deposited',
          playerId,
          playerName: player.name,
          accepted: res.accepted,
          stored: res.stored,
          completesAt: res.completesAt,
          serverTime: this.now(),
        });
        break;
      }

      case 'construction_speed_up': {
        void this.speedUpConstruction(ws, accountToken, msg.siteId);
        break;
      }

      case 'house_move':
      case 'house_destroy': {
        const id = typeof msg.id === 'string' ? msg.id : '';
        const destination: [number, number] | undefined = msg.type === 'house_move' ? [msg.i, msg.j] : undefined;
        const result = this.coop.changeHouse(id, principal, this.players.values(), player, destination);
        if (!result.ok) {
          ws.send(JSON.stringify({ type: 'action_rejected', action: msg.type, message: result.reason }));
          return;
        }
        this.broadcast(destination
          ? { type: 'house_moved', id, i: destination[0], j: destination[1] }
          : { type: 'house_destroyed', id });
        break;
      }

      case 'room_update': {
        const houseId = String(msg.houseId || '');
        const ownerToken = typeof msg.ownerToken === 'string' ? msg.ownerToken : undefined;
        const res = this.coop.updateRoom(houseId, ownerToken, msg.layout);
        if (!res.ok) {
          ws.send(JSON.stringify({ type: 'action_rejected', action: 'room_update', message: res.reason }));
          return;
        }
        this.broadcast({
          type: 'room_updated',
          houseId,
          layout: res.layout,
          playerId,
        });
        break;
      }
    }
  }

  private async speedUpConstruction(ws: WebSocket, token: string | undefined, siteId: unknown): Promise<void> {
    const reject = (message: string): void => {
      ws.send(JSON.stringify({ type: 'action_rejected', action: 'construction_speed_up', message }));
    };
    let identity: PlayerIdentity | null;
    try {
      identity = await resolveToken(token);
    } catch {
      if (ws.readyState === WebSocket.OPEN) reject('Could not verify your role.');
      return;
    }
    if (ws.readyState !== WebSocket.OPEN) return;
    if (identity?.kind !== 'account' || identity.role !== 'admin') {
      ws.send(JSON.stringify({ type: 'role_updated', role: 'player' }));
      reject('Only admins can speed up construction.');
      return;
    }

    const result = this.coop.accelerateConstruction(siteId);
    if (!result.ok) {
      reject(result.reason);
      return;
    }
    this.broadcast({
      type: 'construction_accelerated', siteId: result.id, completesAt: result.completesAt, serverTime: result.serverTime,
    });
  }

  private startBroadcastLoop(): void {
    this.broadcastInterval = setInterval(() => {
      const completed = this.coop.completeHouse();
      if (completed) {
        for (const [playerId, ws] of this.sockets) {
          if (ws.readyState !== WebSocket.OPEN) continue;
          const principal = this.principals.get(playerId);
          const canManage = principal !== undefined && this.coop.ownsHouse(completed.house.id, principal);
          ws.send(JSON.stringify({ type: 'house_completed', ...completed.house, room: completed.room, canManage }));
        }
      }
      if (this.players.size === 0) return;
      const payload = JSON.stringify({
        type: 'state_sync',
        players: Array.from(this.players.values()),
        timestamp: Date.now(),
      });
      for (const [, ws] of this.sockets) {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(payload);
        }
      }
    }, 50);
  }

  public broadcast(data: object, excludeId?: string): void {
    const payload = JSON.stringify(data);
    for (const [id, ws] of this.sockets) {
      if (excludeId && id === excludeId) continue;
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(payload);
      }
    }
  }

  public stop(): void {
    if (this.broadcastInterval) clearInterval(this.broadcastInterval);
    for (const ws of this.sockets.values()) {
      ws.terminate();
    }
    this.sockets.clear();
    this.principals.clear();
    this.players.clear();
    this.wss.close();
  }
}
