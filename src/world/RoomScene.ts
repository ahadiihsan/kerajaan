import * as THREE from 'three';
import type { ProceduralTextures } from './Textures';
import {
  CUSTOM_SPRITE_PREFIX,
  FLOOR_STYLES,
  FURNITURE_CATALOG,
  ROOM_CONFIG,
  WALL_STYLES,
} from './RoomCatalog';
import {
  createCustomSpriteMesh,
  createFloorTexture,
  createFurnitureMesh,
  createWallTexture,
} from './RoomFurnitureVisuals';
import { RoomGrid } from './RoomGrid';
import type { CustomSpriteDef, PlacedRoomItem, RoomLayout, RoomRotation } from './RoomTypes';

interface AnimatedGlow {
  sprite: THREE.Sprite;
  baseOpacity: number;
  phase: number;
}

export class RoomScene {
  public readonly scene: THREE.Scene;
  public readonly grid = new RoomGrid();
  public readonly floorMesh: THREE.Mesh;
  public readonly doorMatMesh: THREE.Mesh;

  private readonly TX: ProceduralTextures;
  private readonly northWallMesh: THREE.Mesh;
  private readonly westWallMesh: THREE.Mesh;
  private readonly southTrimLeft: THREE.Mesh;
  private readonly southTrimRight: THREE.Mesh;
  private readonly furnitureGroup = new THREE.Group();
  private readonly selectionRing: THREE.Mesh;
  private readonly ghost: THREE.Group;
  private readonly ghostMaterial = new THREE.MeshBasicMaterial({
    color: 0x62e68a,
    transparent: true,
    opacity: 0.45,
    depthWrite: false,
  });
  private ghostKey: string | null = null;
  private readonly gridOverlay: THREE.LineSegments;
  private readonly billboards: THREE.Object3D[] = [];
  private readonly glows: AnimatedGlow[] = [];
  private readonly itemGroups = new Map<string, THREE.Group>();

  private currentLayout: RoomLayout | null = null;
  private floorTex: THREE.CanvasTexture | null = null;
  private wallTex: THREE.CanvasTexture | null = null;
  private selectedUid: string | null = null;
  private animT = 0;

  constructor(TX: ProceduralTextures) {
    this.TX = TX;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x1b1512);

    const hemi = new THREE.HemisphereLight(0xfff1dc, 0x5c4636, 1.35);
    this.scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xffeed6, 1.65);
    keyLight.position.set(5.5, 9.5, 6.5);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    Object.assign(keyLight.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8, near: 1, far: 28 });
    keyLight.shadow.bias = -0.0005;
    this.scene.add(keyLight);

    const W = ROOM_CONFIG.width;
    const H = ROOM_CONFIG.height;
    const WH = ROOM_CONFIG.wallHeight;

    // Floor slab + surface
    const floorMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
    this.floorMesh = new THREE.Mesh(new THREE.PlaneGeometry(W, H), floorMat);
    this.floorMesh.rotation.x = -Math.PI / 2;
    this.floorMesh.receiveShadow = true;
    this.scene.add(this.floorMesh);

    const plinth = new THREE.Mesh(
      new THREE.BoxGeometry(W + 0.36, 0.38, H + 0.36),
      new THREE.MeshLambertMaterial({ color: 0x2e2119 })
    );
    plinth.position.y = -0.2;
    this.scene.add(plinth);

    // Cutaway walls: full height North & West walls, low trim South wall flanking doorway
    const wallMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
    this.northWallMesh = new THREE.Mesh(new THREE.BoxGeometry(W + 0.24, WH, 0.22), wallMat);
    this.northWallMesh.position.set(0, WH / 2, -H / 2 - 0.11);
    this.northWallMesh.receiveShadow = true;

    this.westWallMesh = new THREE.Mesh(new THREE.BoxGeometry(0.22, WH, H + 0.24), wallMat);
    this.westWallMesh.position.set(-W / 2 - 0.11, WH / 2, 0);
    this.westWallMesh.receiveShadow = true;

    const [doorI, doorJ] = ROOM_CONFIG.doorTile;
    const doorX = this.grid.wx(doorI);
    const doorZ = this.grid.wz(doorJ);
    const leftEdge = -W / 2;
    const rightEdge = W / 2;
    const doorHalf = 0.56;
    const leftLen = Math.max(0.2, doorX - doorHalf - leftEdge);
    const rightLen = Math.max(0.2, rightEdge - (doorX + doorHalf));

    const trimMat = new THREE.MeshLambertMaterial({ color: 0x4b3222 });
    this.southTrimLeft = new THREE.Mesh(new THREE.BoxGeometry(leftLen, 0.32, 0.18), trimMat);
    this.southTrimLeft.position.set(leftEdge + leftLen / 2, 0.16, H / 2 + 0.09);

    this.southTrimRight = new THREE.Mesh(new THREE.BoxGeometry(rightLen, 0.32, 0.18), trimMat);
    this.southTrimRight.position.set(rightEdge - rightLen / 2, 0.16, H / 2 + 0.09);

    // Window frame on north wall
    const winFrame = new THREE.Mesh(
      new THREE.BoxGeometry(1.36, 0.96, 0.08),
      new THREE.MeshLambertMaterial({ color: 0x4a2e1c })
    );
    winFrame.position.set(-1.5, 1.55, -H / 2 + 0.02);
    const winGlass = new THREE.Mesh(
      new THREE.PlaneGeometry(1.12, 0.72),
      new THREE.MeshBasicMaterial({ color: 0xffd591 })
    );
    winGlass.position.set(-1.5, 1.55, -H / 2 + 0.07);

    // Doorway exit mat
    this.doorMatMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.96, 0.04, 0.72),
      new THREE.MeshLambertMaterial({ color: 0xb7844d })
    );
    this.doorMatMesh.position.set(doorX, 0.025, doorZ + 0.1);
    this.doorMatMesh.receiveShadow = true;

    this.scene.add(
      this.northWallMesh,
      this.westWallMesh,
      this.southTrimLeft,
      this.southTrimRight,
      winFrame,
      winGlass,
      this.doorMatMesh
    );

    this.gridOverlay = this.createGridOverlay();
    this.gridOverlay.visible = false;
    this.grid.gridOverlay = this.gridOverlay;
    this.scene.add(this.gridOverlay);

    this.selectionRing = new THREE.Mesh(
      new THREE.RingGeometry(0.42, 0.54, 24),
      new THREE.MeshBasicMaterial({ color: 0xffd36a, transparent: true, opacity: 0.85, side: THREE.DoubleSide })
    );
    this.selectionRing.rotation.x = -Math.PI / 2;
    this.selectionRing.visible = false;
    this.scene.add(this.selectionRing);

    this.ghost = new THREE.Group();
    this.ghost.visible = false;
    this.scene.add(this.ghost);
    this.scene.add(this.furnitureGroup);
  }

  private createGridOverlay(): THREE.LineSegments {
    const pos: number[] = [];
    const W = ROOM_CONFIG.width;
    const H = ROOM_CONFIG.height;
    for (let i = 0; i <= W; i++) {
      const x = i - W / 2;
      pos.push(x, 0.02, -H / 2, x, 0.02, H / 2);
    }
    for (let j = 0; j <= H; j++) {
      const z = j - H / 2;
      pos.push(-W / 2, 0.02, z, W / 2, 0.02, z);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    return new THREE.LineSegments(
      geo,
      new THREE.LineBasicMaterial({ color: 0xffe4a8, transparent: true, opacity: 0.25, depthWrite: false })
    );
  }

  public loadLayout(layout: RoomLayout): void {
    this.currentLayout = layout;
    this.grid.applyLayout(layout);

    const floorStyle = FLOOR_STYLES[layout.floorStyle] ?? FLOOR_STYLES[ROOM_CONFIG.defaultFloorStyle];
    const wallStyle = WALL_STYLES[layout.wallStyle] ?? WALL_STYLES[ROOM_CONFIG.defaultWallStyle];

    this.floorTex?.dispose();
    this.floorTex = createFloorTexture(floorStyle, ROOM_CONFIG.width, ROOM_CONFIG.height);
    (this.floorMesh.material as THREE.MeshLambertMaterial).map = this.floorTex;
    (this.floorMesh.material as THREE.MeshLambertMaterial).needsUpdate = true;

    this.wallTex?.dispose();
    this.wallTex = createWallTexture(wallStyle);
    const wallMat = this.northWallMesh.material as THREE.MeshLambertMaterial;
    wallMat.map = this.wallTex;
    wallMat.needsUpdate = true;

    this.clearFurniture();

    for (const item of layout.items) {
      this.spawnItem(item, layout.customSprites);
    }
    this.refreshSelectionRing();
  }

  private clearFurniture(): void {
    while (this.furnitureGroup.children.length > 0) {
      this.furnitureGroup.remove(this.furnitureGroup.children[0]);
    }
    this.billboards.length = 0;
    this.glows.length = 0;
    this.itemGroups.clear();
  }

  private spawnItem(item: PlacedRoomItem, customSprites: Record<string, CustomSpriteDef>): void {
    const spec = this.grid.resolveSpec(item.catalogId, customSprites);
    if (!spec) return;

    let group: THREE.Group;
    if (item.catalogId.startsWith(CUSTOM_SPRITE_PREFIX)) {
      const spriteDef = customSprites[item.catalogId.slice(CUSTOM_SPRITE_PREFIX.length)];
      if (!spriteDef) return;
      group = createCustomSpriteMesh(spriteDef, item.rot);
    } else {
      const def = FURNITURE_CATALOG[item.catalogId];
      if (!def) return;
      const built = createFurnitureMesh(def, item.rot, this.TX.glow);
      group = built.group;
      if (built.glow) {
        this.glows.push({ sprite: built.glow, baseOpacity: built.glow.material.opacity, phase: Math.random() * 6.28 });
      }
    }

    const pos = this.computeItemWorldPos(item.i, item.j, item.rot, item.surface, spec.footprint);
    group.position.copy(pos);
    if (item.surface === 'wall') {
      group.rotation.y = item.j === 0 ? 0 : Math.PI / 2;
    }

    group.traverse((obj) => {
      obj.userData.itemUid = item.uid;
      if (obj.userData.billboard) this.billboards.push(obj);
    });

    this.furnitureGroup.add(group);
    this.itemGroups.set(item.uid, group);
  }

  private computeItemWorldPos(
    i: number,
    j: number,
    rot: RoomRotation,
    surface: PlacedRoomItem['surface'],
    footprint: [number, number]
  ): THREE.Vector3 {
    if (surface === 'tabletop') {
      const support = this.grid.hasTabletopSupport(i, j);
      return new THREE.Vector3(this.grid.wx(i), support.surfaceY, this.grid.wz(j));
    }
    if (surface === 'wall') {
      if (j === 0) {
        return new THREE.Vector3(this.grid.wx(i), 1.52, -ROOM_CONFIG.height / 2 + 0.03);
      }
      return new THREE.Vector3(-ROOM_CONFIG.width / 2 + 0.03, 1.52, this.grid.wz(j));
    }
    const [fw, fd] = rot % 2 === 1 ? [footprint[1], footprint[0]] : footprint;
    return new THREE.Vector3(this.grid.wx(i) + (fw - 1) * 0.5, 0, this.grid.wz(j) + (fd - 1) * 0.5);
  }

  public setEditMode(active: boolean): void {
    this.gridOverlay.visible = active;
    if (!active) {
      this.ghost.visible = false;
      this.setSelectedUid(null);
    }
  }

  public setSelectedUid(uid: string | null): void {
    this.selectedUid = uid;
    this.refreshSelectionRing();
  }

  private refreshSelectionRing(): void {
    if (!this.selectedUid || !this.currentLayout) {
      this.selectionRing.visible = false;
      return;
    }
    const group = this.itemGroups.get(this.selectedUid);
    if (!group) {
      this.selectionRing.visible = false;
      return;
    }
    this.selectionRing.position.set(group.position.x, Math.max(0.03, group.position.y + 0.03), group.position.z);
    this.selectionRing.visible = true;
  }

  public updateGhost(
    preview: {
      catalogId: string;
      i: number;
      j: number;
      rot: RoomRotation;
      surface: PlacedRoomItem['surface'];
      valid: boolean;
      customSprite?: CustomSpriteDef;
    } | null
  ): void {
    if (!preview) {
      this.ghost.visible = false;
      return;
    }
    const customMap = preview.customSprite ? { [preview.customSprite.id]: preview.customSprite } : undefined;
    const spec = this.grid.resolveSpec(preview.catalogId, customMap);
    if (!spec) {
      this.ghost.visible = false;
      return;
    }

    const key = `${preview.catalogId}:${preview.rot}:${preview.surface}`;
    if (key !== this.ghostKey) {
      this.buildGhost(preview);
      this.ghostKey = key;
    }

    const pos = this.computeItemWorldPos(preview.i, preview.j, preview.rot, preview.surface, spec.footprint);
    this.ghost.position.copy(pos);
    this.ghost.rotation.y = preview.surface === 'wall' && preview.j !== 0 ? Math.PI / 2 : 0;
    this.ghostMaterial.color.setHex(preview.valid ? 0x62e68a : 0xff5f5f);
    this.ghost.visible = true;
  }

  private buildGhost(preview: {
    catalogId: string;
    rot: RoomRotation;
    customSprite?: CustomSpriteDef;
  }): void {
    while (this.ghost.children.length > 0) {
      const child = this.ghost.children[0];
      this.ghost.remove(child);
      this.disposePreview(child);
    }

    let source: THREE.Group;
    if (preview.catalogId.startsWith(CUSTOM_SPRITE_PREFIX)) {
      if (!preview.customSprite) return;
      source = createCustomSpriteMesh(preview.customSprite, preview.rot);
    } else {
      const def = FURNITURE_CATALOG[preview.catalogId];
      if (!def) return;
      source = createFurnitureMesh(def, preview.rot).group;
    }

    source.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.isMesh) {
        mesh.material = this.ghostMaterial;
        mesh.castShadow = false;
        mesh.receiveShadow = false;
      }
    });
    this.ghost.add(source);
  }

  private disposePreview(root: THREE.Object3D): void {
    root.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.geometry) mesh.geometry.dispose();
      const material = mesh.material;
      if (!material || material === this.ghostMaterial) return;
      const mats = Array.isArray(material) ? material : [material];
      for (const mat of mats) {
        const map = (mat as THREE.MeshLambertMaterial).map;
        if (map) map.dispose();
        mat.dispose();
      }
    });
  }

  public update(dt: number, camYaw: number): void {
    this.animT += dt;
    for (const b of this.billboards) {
      b.rotation.y = camYaw;
    }
    for (const g of this.glows) {
      g.sprite.material.opacity = g.baseOpacity * (0.88 + 0.12 * Math.sin(this.animT * 5.2 + g.phase));
    }
  }

  public pickFloorPoint(raycaster: THREE.Raycaster): THREE.Vector3 | null {
    const hits = raycaster.intersectObject(this.floorMesh, false);
    return hits.length ? hits[0].point : null;
  }

  public pickPlacedItem(raycaster: THREE.Raycaster): string | null {
    const hits = raycaster.intersectObjects(this.furnitureGroup.children, true);
    for (const hit of hits) {
      const uid = hit.object.userData.itemUid;
      if (typeof uid === 'string') return uid;
    }
    return null;
  }

  public pickDoorMat(raycaster: THREE.Raycaster): boolean {
    return raycaster.intersectObject(this.doorMatMesh, false).length > 0;
  }
}
