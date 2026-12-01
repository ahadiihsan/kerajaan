import * as THREE from 'three';
import './firebase';
import { enableRuntimeRandom, resetWorldSeed, V3 } from './utils/math';
import { world } from './core/WorldState';
import { createTextures } from './world/Textures';
import { WorldGrid } from './world/WorldGrid';
import { buildTerrain } from './world/TerrainBuilder';
import { buildBuildings, type HouseRecord } from './world/Buildings';
import { buildVegetation } from './world/Vegetation';
import { buildWildlife } from './world/Wildlife';
import { createDefaultRoomLayout, getNpcRoomLayout, ROOM_CONFIG } from './world/RoomCatalog';
import { getOrCreateOwnerToken, loadOfflineHouses, loadOfflineRoom, saveOfflineRoom } from './world/LocalRoomStorage';
import { RoomScene } from './world/RoomScene';
import type { RoomLayout } from './world/RoomTypes';
import { ParticleSystem } from './core/Particles';
import { AudioEngine } from './core/AudioEngine';
import { Environment } from './core/Environment';
import { Engine, type CameraGoal } from './core/Engine';
import { Dragon } from './entities/Dragon';
import { createVillagers } from './entities/Villager';
import { HeroController } from './entities/HeroController';
import { MultiplayerManager } from './multiplayer/MultiplayerManager';
import { HUD } from './ui/HUD';
import { RoomEditorHUD } from './ui/RoomEditorHUD';
import { AuthGate } from './auth/AuthGate';
import { authStore } from './auth/authStore';
import type { AuthSession } from './auth/types';

function bootstrap(): void {
  const canvas = document.getElementById('c') as HTMLCanvasElement | null;
  const labelsContainer = document.getElementById('worldLabels');
  if (!canvas || !labelsContainer) return;

  const sessionReady = new Promise<AuthSession>((resolve) => {
    const gate = new AuthGate((session) => {
      resolve(session);
    });
    // Backfill the stored identity (e.g. username) from the server, then reveal the gate.
    void authStore.refresh().finally(() => gate.show());
  });

  startWorld(canvas, labelsContainer, sessionReady);
}

function startWorld(canvas: HTMLCanvasElement, labelsContainer: HTMLElement, sessionReady: Promise<AuthSession>): void {
  // Deterministic seed for all world textures, terrain, buildings, vegetation, and initial villagers
  resetWorldSeed(20261019);

  const { TX, MAT, roofMat } = createTextures();
  const grid = new WorldGrid();

  // Create Engine (scene, camera, renderer, post-processing)
  const tempTint = new V3(1, 1, 1);
  const engine = new Engine(canvas, tempTint, new V3(0, 1.2, 0));

  const mapSurfaces = buildTerrain(engine.scene, grid, MAT);
  const buildings = buildBuildings(engine.scene, grid, TX, MAT, roofMat, mapSurfaces);
  const vegetation = buildVegetation(engine.scene, grid, buildings.nearDoor, MAT);
  const wildlife = buildWildlife(engine.scene, grid);
  grid.computeReachability();
  grid.createGridOverlay(engine.scene);

  const particles = new ParticleSystem(engine.scene);
  const env = new Environment(engine.scene, grid);
  tempTint.copy(env.tint);

  const audio = new AudioEngine(() => ({
    x: engine.cam.target.x,
    z: engine.cam.target.z,
    dist: engine.cam.dist,
  }));

  const dragon = new Dragon(engine.scene);

  let villagers: ReturnType<typeof createVillagers> = [];
  villagers = createVillagers(buildings.houses, buildings.chapel.door, buildings.mosque.door, {
    scene: engine.scene,
    grid,
    buildings,
    fxAdd: particles.fxAdd,
    fxNorm: particles.fxNorm,
    audio,
    camRight: engine.camRight,
    getCamYaw: () => engine.cam.yaw,
    getDragonState: () => dragon,
    getVillagerCount: () => villagers.length,
  });

  // Wire MultiplayerManager + HeroController + RoomScene + HUD
  let hud: HUD | undefined;
  const roomScene = new RoomScene(TX);
  let activeHouse: HouseRecord | null = null;
  let mapTransitioning = false;
  let offlineHydrated = false;
  let savedVillageState: { i: number; j: number; cam: CameraGoal } | null = null;
  const mapFade = document.getElementById('mapFade');

  const multiplayer = new MultiplayerManager({
    scene: engine.scene,
    grid,
    vegetation,
    labelsContainer,
    callbacks: {
      onStatusChange: (connected, count) => {
        hud?.setMultiplayerStatus(connected, count);
        if (!connected && !offlineHydrated) {
          offlineHydrated = true;
          for (const h of loadOfflineHouses()) {
            hero.applyHouseCompletedLocal(h.i, h.j, h.roof, false, h.ownerName, {
              id: h.id,
              shared: false,
              ownerToken: h.ownerToken,
              ownerName: h.ownerName,
            });
          }
        }
      },
      onChatMessage: (_id, name, text) => hud?.appendChatMessage(name, text),
      onSystemMessage: (text) => hud?.appendChatMessage('System', text, true),
      onToast: (msg, ms) => hud?.toast(msg, ms),
      onHouseChanged: (houseId) => {
        if (activeHouse?.id === houseId) exitHouse();
      },
      onRoomUpdated: (houseId, layout) => {
        if (activeHouse?.id === houseId) {
          roomScene.loadLayout(layout);
          roomEditor.updateLayout(layout);
        }
      },
    },
  });

  const hero = new HeroController({
    scene: engine.scene,
    grid,
    buildings,
    vegetation,
    wildlife,
    audio,
    TX,
    MAT,
    fxNorm: particles.fxNorm,
    villagers,
    toast: (msg, ms) => hud?.toast(msg, ms),
    focusHero: () => hud?.focusHero(),
    coop: {
      isConnected: () => multiplayer.isConnected,
      sendTreeHit: (idx) => multiplayer.sendTreeHit(idx),
      sendWoodLoot: (id) => multiplayer.sendWoodLoot(id),
      sendBlueprintPlace: (i, j, roof) => multiplayer.sendBlueprintPlace(i, j, roof),
      sendWoodDeposit: (amount, siteId) => multiplayer.sendWoodDeposit(amount, siteId),
      sendBlueprintDestroy: (id) => multiplayer.sendBlueprintDestroy(id),
      sendHouseAction: (id, destination) => multiplayer.sendHouseAction(id, destination),
    },
  });
  multiplayer.attachHero(hero);

  const runFadeTransition = async (swap: () => void): Promise<void> => {
    if (mapTransitioning) return;
    mapTransitioning = true;
    mapFade?.classList.add('active');
    await new Promise((r) => setTimeout(r, 180));
    swap();
    await new Promise((r) => setTimeout(r, 40));
    mapFade?.classList.remove('active');
    mapTransitioning = false;
  };

  const resolveRoomLayout = (house: HouseRecord): RoomLayout => {
    if (house.kind === 'npc') return getNpcRoomLayout(house.id);
    if (house.shared) {
      return (
        multiplayer.getRoomLayout(house.id) ??
        createDefaultRoomLayout(house.id, house.ownerToken)
      );
    }
    return loadOfflineRoom(house.id) ?? createDefaultRoomLayout(house.id, house.ownerToken, hero.name);
  };

  const exitHouse = (): void => {
    const roomHud = hud;
    if (!roomHud || !activeHouse || mapTransitioning) return;
    const saved = savedVillageState;
    const door = activeHouse.door;
    void runFadeTransition(() => {
      activeHouse = null;
      roomEditor.setRoomContext(null);
      const returnI = saved?.i ?? door[0];
      const returnJ = saved?.j ?? door[1];
      hero.setActiveMap(engine.scene, grid, { i: returnI, j: returnJ, facingDX: 0, facingDZ: 1 }, 'village');
      engine.setActiveScene(engine.scene);
      multiplayer.setLocation('village', engine.scene, grid);
      if (saved) {
        engine.cam.yaw = engine.goal.yaw = saved.cam.yaw;
        engine.cam.pitch = engine.goal.pitch = saved.cam.pitch;
        engine.cam.dist = engine.goal.dist = saved.cam.dist;
        engine.cam.target.copy(saved.cam.target);
        engine.goal.target.copy(saved.cam.target);
      }
      roomHud.followHero = true;
      roomHud.focusHero();
      savedVillageState = null;
    });
  };

  const enterHouse = (house: HouseRecord): void => {
    const roomHud = hud;
    if (!roomHud || activeHouse || mapTransitioning || buildings.findHouseById(house.id) !== house) return;
    const layout = resolveRoomLayout(house);
    const ownerToken = getOrCreateOwnerToken();
    const isOwner = house.kind === 'player' && (!house.ownerToken || house.ownerToken === ownerToken);

    savedVillageState = {
      i: house.door[0],
      j: house.door[1],
      cam: {
        yaw: engine.cam.yaw,
        pitch: engine.cam.pitch,
        dist: engine.cam.dist,
        fov: engine.cam.fov,
        target: engine.cam.target.clone(),
      },
    };

    void runFadeTransition(() => {
      if (buildings.findHouseById(house.id) !== house) return;
      savedVillageState!.i = house.door[0];
      savedVillageState!.j = house.door[1];
      activeHouse = house;
      roomScene.loadLayout(layout);
      const [doorI, doorJ] = ROOM_CONFIG.doorTile;
      const roomLoc = `room:${house.id}`;
      hero.setActiveMap(roomScene.scene, roomScene.grid, { i: doorI, j: doorJ, facingDX: 0, facingDZ: -1 }, roomLoc);
      engine.setActiveScene(roomScene.scene);
      multiplayer.setLocation(roomLoc, roomScene.scene, roomScene.grid);
      roomHud.select(null);
      roomHud.followHero = true;
      engine.cam.yaw = engine.goal.yaw = 0.48;
      engine.cam.pitch = engine.goal.pitch = 0.72;
      engine.cam.dist = engine.goal.dist = 13.5;
      engine.cam.target.set(hero.x, 0.75, hero.z);
      engine.goal.target.copy(engine.cam.target);
      roomEditor.setRoomContext({ house, layout, isOwner });
    });
  };

  const roomEditor = new RoomEditorHUD({
    roomScene,
    toast: (msg, ms) => hud?.toast(msg, ms),
    onCommitLayout: (nextLayout) => {
      if (activeHouse?.shared) {
        multiplayer.rooms.set(nextLayout.houseId, nextLayout);
        multiplayer.sendRoomUpdate(nextLayout.houseId, getOrCreateOwnerToken(), nextLayout);
      } else {
        saveOfflineRoom(nextLayout);
      }
    },
    onExitRoom: exitHouse,
    onClearMove: () => hero.clearMovement(),
  });

  // Align camera target with hero spawn
  engine.cam.target.set(hero.x, grid.groundY(hero.x, hero.z) + 0.75, hero.z);
  engine.goal.target.copy(engine.cam.target);

  const onResize = () =>
    engine.resize((pr) => {
      particles.fxAdd.mat.uniforms.pr.value =
        particles.fxNorm.mat.uniforms.pr.value =
        env.fireflies.m.uniforms.pr.value =
          pr;
    });
  window.addEventListener('resize', onResize);
  onResize();

  // World generation complete — switch to runtime randomness
  enableRuntimeRandom();
  void sessionReady.then((session) => {
    hero.name = session.identity.name;
    multiplayer.setToken(session.token);
    multiplayer.connect();
    hud = new HUD({
      engine,
      grid,
      buildings,
      vegetation,
      wildlife,
      mapSurfaces,
      TX,
      fxNorm: particles.fxNorm,
      audio,
      dragon,
      villagers,
      hero,
      multiplayer,
      roomScene,
      roomEditor,
      onEnterHouse: enterHouse,
      onExitRoom: exitHouse,
      identity: session.identity,
      onRename: async (name) => (await authStore.rename(name)).identity,
      onSignOut: async () => {
        await authStore.logout();
        window.location.reload();
      },
    });
  });

  let last = performance.now();
  function frame(now: number): void {
    requestAnimationFrame(frame);
    const real = Math.min(0.5, (now - last) / 1000);
    const dt = Math.min(0.05, real);
    last = now;
    world.T += dt;

    engine.updateTweens(real);
    if (world.flow) world.time = (world.time + dt * 0.08) % 24;
    if (hud && world.raid && (world.raidT += dt) > 34) hud.endRaid();

    env.applyEnvironment(dt, engine.scene, buildings, MAT, audio);
    tempTint.copy(env.tint);

    hero.update(dt, engine.cam.yaw, engine.camRight);
    multiplayer.update(dt, engine.cam.yaw);
    wildlife.update(world.T, dt);

    const inRoom = activeHouse !== null;
    const activeGrid = inRoom ? roomScene.grid : grid;
    engine.updateCamera(dt, {
      followHero: hud?.followHero ?? true,
      followSelected: !inRoom && (hud?.follow ?? false),
      heroPos: { x: hero.x, y: activeGrid.groundY(hero.x, hero.z), z: hero.z },
      selectedPos: !inRoom && hud?.selected
        ? {
            x: hud.selected.x,
            y: grid.groundY(hud.selected.x, hud.selected.z),
            z: hud.selected.z,
            hidden: hud.selected.hidden,
          }
        : null,
      skyGroup: env.skyGroup,
      sun: env.sun,
      sunDir: env.sunDir,
      rainCenter: env.rain.m.uniforms.center.value,
    });

    if (inRoom) {
      roomScene.update(dt, engine.cam.yaw);
      hero.mat.color.setHex(0xffffff);
      for (const peer of multiplayer.peers.values()) {
        peer.mat.color.setHex(0xffffff);
      }
      if (hud) hud.selRing.visible = hud.selArrow.visible = false;
    } else {
      for (const v of villagers) {
        v.update(dt);
        env.tintActor(v, buildings.lightSources, particles.fires);
      }
      env.tintActor(hero, buildings.lightSources, particles.fires);
      for (const peer of multiplayer.peers.values()) {
        env.tintActor(peer, buildings.lightSources, particles.fires);
      }

      dragon.update(dt, {
        camYaw: engine.cam.yaw,
        camRight: engine.camRight,
        grid,
        villagers,
        particles,
        audio,
      });
      dragon.mat.color.copy(env.spriteTint).addScalar(dragon.flash * 0.25);

      buildings.mill.wheel.rotation.x -= dt * 0.9;
      TX.water.offset.set(Math.sin(world.T * 0.3) * 0.05, world.T * 0.12);
      TX.falls.offset.y = world.T * 0.9;
      env.fireflies.m.uniforms.time.value = env.rain.m.uniforms.time.value = world.T;

      particles.update(dt, {
        grid,
        buildings,
        camTarget: engine.cam.target,
        bonLight: env.bonLight,
        fireLight: env.fireLight,
        dragonFlash: dragon.flash,
        dragonBreathing: dragon.breathing,
        dragonTarget: dragon.target,
        audio,
        onStrike: () => env.strike(audio),
        bolt: env.bolt,
      });

      if (hud?.selected && !hud.selected.hidden) {
        const y = grid.groundY(hud.selected.x, hud.selected.z);
        hud.selRing.visible = hud.selArrow.visible = true;
        hud.selRing.position.set(hud.selected.x, y + 0.04, hud.selected.z);
        (hud.selRing.material as THREE.MeshBasicMaterial).opacity = 0.6 + 0.4 * Math.sin(world.T * 6);
        hud.selArrow.position.set(
          hud.selected.x,
          y + 1.5 * hud.selected.sc + 0.45 + Math.sin(world.T * 5) * 0.08,
          hud.selected.z
        );
      } else if (hud) {
        hud.selRing.visible = hud.selArrow.visible = false;
      }
    }

    hud?.updateUI(dt);
    engine.render();
    hud?.updateNameLabels(now);
  }

  requestAnimationFrame(frame);
}

window.addEventListener('DOMContentLoaded', bootstrap);
