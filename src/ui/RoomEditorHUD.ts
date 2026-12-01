import * as THREE from 'three';
import type { HouseRecord } from '../world/Buildings';
import { importCustomSpriteFile } from '../world/CustomSpriteImporter';
import {
  loadCustomSpriteLibrary,
  saveCustomSpriteToLibrary,
} from '../world/LocalRoomStorage';
import {
  CUSTOM_SPRITE_PREFIX,
  FLOOR_STYLES,
  FURNITURE_CATALOG,
  ROOM_CONFIG,
  WALL_STYLES,
} from '../world/RoomCatalog';
import { getFurnitureThumbnail } from '../world/FurnitureThumbnails';
import type { RoomScene } from '../world/RoomScene';
import type {
  CustomSpriteDef,
  PlacedRoomItem,
  RoomLayout,
  RoomPlacementKind,
  RoomRotation,
  RoomSurface,
} from '../world/RoomTypes';

type EditorTab = 'furniture' | 'tabletop' | 'decor' | 'style' | 'custom';

export class RoomEditorHUD {
  public editMode = false;

  private readonly roomScene: RoomScene;
  private readonly toast: (msg: string, ms?: number) => void;
  private readonly onCommitLayout: (layout: RoomLayout) => void;
  private readonly onExitRoom: () => void;
  private readonly onClearMove: () => void;

  private readonly doorPrompt = document.getElementById('doorPrompt') as HTMLButtonElement;
  private readonly roomBar = document.getElementById('roomBar')!;
  private readonly roomTitle = document.getElementById('roomTitle')!;
  private readonly decorateBtn = document.getElementById('decorateBtn') as HTMLButtonElement;
  private readonly exitRoomBtn = document.getElementById('exitRoomBtn') as HTMLButtonElement;
  private readonly editorPanel = document.getElementById('roomEditor')!;
  private readonly catalogGrid = document.getElementById('roomCatalogGrid')!;
  private readonly rotateBrushBtn = document.getElementById('rotateBrushBtn') as HTMLButtonElement;
  private readonly closeEditorBtn = document.getElementById('closeEditorBtn') as HTMLButtonElement;
  private readonly selectionBar = document.getElementById('roomSelectionBar')!;
  private readonly selectedLabel = document.getElementById('roomSelectedLabel')!;
  private readonly moveSelectedBtn = document.getElementById('moveSelectedBtn') as HTMLButtonElement;
  private readonly rotateSelectedBtn = document.getElementById('rotateSelectedBtn') as HTMLButtonElement;
  private readonly removeSelectedBtn = document.getElementById('removeSelectedBtn') as HTMLButtonElement;

  private readonly importDialog = document.getElementById('importSpriteDialog') as HTMLDialogElement;
  private readonly importForm = document.getElementById('importSpriteForm') as HTMLFormElement;
  private readonly spriteFileInput = document.getElementById('spriteFileInput') as HTMLInputElement;
  private readonly spritePreviewImg = document.getElementById('spritePreviewImg') as HTMLImageElement;
  private readonly spriteNameInput = document.getElementById('spriteNameInput') as HTMLInputElement;
  private readonly spritePlacementInput = document.getElementById('spritePlacementInput') as HTMLSelectElement;
  private readonly spriteScaleInput = document.getElementById('spriteScaleInput') as HTMLSelectElement;

  private house: HouseRecord | null = null;
  private layout: RoomLayout | null = null;
  private isOwner = false;
  private activeTab: EditorTab = 'furniture';
  private brushCatalogId: string | null = null;
  private brushCustomSprite: CustomSpriteDef | null = null;
  private brushRot: RoomRotation = 0;
  private selectedUid: string | null = null;
  private movingUid: string | null = null;
  private doorAction: (() => void) | null = null;
  private customSpritesLib: CustomSpriteDef[] = [];
  private previewUrl: string | null = null;

  constructor(opts: {
    roomScene: RoomScene;
    toast: (msg: string, ms?: number) => void;
    onCommitLayout: (layout: RoomLayout) => void;
    onExitRoom: () => void;
    onClearMove: () => void;
  }) {
    this.roomScene = opts.roomScene;
    this.toast = opts.toast;
    this.onCommitLayout = opts.onCommitLayout;
    this.onExitRoom = opts.onExitRoom;
    this.onClearMove = opts.onClearMove;
    this.customSpritesLib = loadCustomSpriteLibrary();

    this.bindEvents();
  }

  public isModalOpen(): boolean {
    return this.importDialog.open;
  }

  private bindEvents(): void {
    this.doorPrompt.addEventListener('click', () => this.doorAction?.());
    this.exitRoomBtn.addEventListener('click', () => this.onExitRoom());
    this.decorateBtn.addEventListener('click', () => {
      if (!this.isOwner) return;
      this.setEditMode(!this.editMode);
    });
    this.closeEditorBtn.addEventListener('click', () => this.setEditMode(false));

    this.rotateBrushBtn.addEventListener('click', () => this.rotateActive());
    this.rotateSelectedBtn.addEventListener('click', () => this.rotateSelectedItem());
    this.moveSelectedBtn.addEventListener('click', () => this.beginMoveSelected());
    this.removeSelectedBtn.addEventListener('click', () => {
      if (this.selectedUid) this.removeItem(this.selectedUid);
    });

    document.querySelectorAll<HTMLButtonElement>('.roomTab').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tab = btn.dataset.tab as EditorTab;
        if (!tab) return;
        this.activeTab = tab;
        document.querySelectorAll<HTMLButtonElement>('.roomTab').forEach((t) => {
          t.setAttribute('aria-selected', String(t === btn));
        });
        this.renderCatalog();
      });
    });

    document.getElementById('cancelImportSprite')!.addEventListener('click', () => {
      this.importDialog.close();
    });

    this.spriteFileInput.addEventListener('change', () => {
      const file = this.spriteFileInput.files?.[0];
      if (this.previewUrl) {
        URL.revokeObjectURL(this.previewUrl);
        this.previewUrl = null;
      }
      if (!file) {
        this.spritePreviewImg.hidden = true;
        return;
      }
      this.previewUrl = URL.createObjectURL(file);
      this.spritePreviewImg.src = this.previewUrl;
      this.spritePreviewImg.hidden = false;
      if (!this.spriteNameInput.value.trim()) {
        this.spriteNameInput.value = file.name.replace(/\.[^.]+$/, '').slice(0, 32);
      }
    });

    this.importForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const file = this.spriteFileInput.files?.[0];
      if (!file) return;
      const result = await importCustomSpriteFile(file, {
        name: this.spriteNameInput.value,
        placement: this.spritePlacementInput.value as RoomPlacementKind,
        scale: Number(this.spriteScaleInput.value) || 1,
      });
      if (!result.ok) {
        this.toast(result.reason, 2800);
        return;
      }
      this.customSpritesLib = saveCustomSpriteToLibrary(result.sprite);
      this.importDialog.close();
      this.importForm.reset();
      this.spritePreviewImg.hidden = true;
      this.selectBrush(`${CUSTOM_SPRITE_PREFIX}${result.sprite.id}`, result.sprite);
      this.activeTab = 'custom';
      document.querySelectorAll<HTMLButtonElement>('.roomTab').forEach((t) => {
        t.setAttribute('aria-selected', String(t.dataset.tab === 'custom'));
      });
      this.renderCatalog();
      this.toast(`Imported "${result.sprite.name}"! Click a tile to place it.`);
    });
  }

  public setDoorPrompt(text: string | null, onClick: (() => void) | null): void {
    this.doorAction = onClick;
    if (!text) {
      this.doorPrompt.classList.add('hide');
      return;
    }
    this.doorPrompt.textContent = text;
    this.doorPrompt.classList.remove('hide');
  }

  public setRoomContext(ctx: { house: HouseRecord; layout: RoomLayout; isOwner: boolean } | null): void {
    if (!ctx) {
      this.house = null;
      this.layout = null;
      this.isOwner = false;
      this.setEditMode(false);
      this.roomBar.classList.add('hide');
      return;
    }
    this.house = ctx.house;
    this.layout = this.cloneLayout(ctx.layout);
    this.isOwner = ctx.isOwner;
    this.roomTitle.textContent = ctx.isOwner ? ctx.house.label : `${ctx.house.label} · Visiting`;
    this.decorateBtn.hidden = !ctx.isOwner;
    this.roomBar.classList.remove('hide');
    this.setEditMode(false);
  }

  public updateLayout(layout: RoomLayout): void {
    if (!this.house || layout.houseId !== this.house.id) return;
    this.layout = this.cloneLayout(layout);
    if (this.selectedUid && !this.layout.items.some((i) => i.uid === this.selectedUid)) {
      this.setSelectedItem(null);
    }
    if (this.editMode) this.renderCatalog();
  }

  public setEditMode(active: boolean): void {
    this.editMode = active && this.isOwner;
    this.roomScene.setEditMode(this.editMode);
    this.editorPanel.classList.toggle('hide', !this.editMode);
    this.decorateBtn.textContent = this.editMode ? 'Editing Room' : 'Decorate';
    if (!this.editMode) {
      this.brushCatalogId = null;
      this.brushCustomSprite = null;
      this.movingUid = null;
      this.setSelectedItem(null);
    } else {
      this.onClearMove();
      this.renderCatalog();
    }
  }

  private selectBrush(catalogId: string | null, customSprite: CustomSpriteDef | null = null): void {
    this.brushCatalogId = this.brushCatalogId === catalogId && !this.movingUid ? null : catalogId;
    this.brushCustomSprite = this.brushCatalogId ? customSprite : null;
    this.movingUid = null;
    this.setSelectedItem(null);
    if (!this.brushCatalogId) this.roomScene.updateGhost(null);
    this.renderCatalog();
  }

  private setSelectedItem(uid: string | null): void {
    this.selectedUid = uid;
    this.roomScene.setSelectedUid(uid);
    if (!uid || !this.layout) {
      this.selectionBar.classList.add('hide');
      return;
    }
    const item = this.layout.items.find((x) => x.uid === uid);
    if (!item) {
      this.selectionBar.classList.add('hide');
      return;
    }
    const label = item.catalogId.startsWith(CUSTOM_SPRITE_PREFIX)
      ? this.layout.customSprites[item.catalogId.slice(CUSTOM_SPRITE_PREFIX.length)]?.name ?? 'Custom Sprite'
      : FURNITURE_CATALOG[item.catalogId]?.name ?? item.catalogId;
    this.selectedLabel.textContent = label;
    this.selectionBar.classList.remove('hide');
  }

  private renderCatalog(): void {
    this.catalogGrid.innerHTML = '';
    if (!this.layout) return;

    if (this.activeTab === 'style') {
      for (const style of Object.values(FLOOR_STYLES)) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `btn roomCatalogBtn${this.layout.floorStyle === style.id ? ' active' : ''}`;
        const sw = document.createElement('span');
        sw.className = 'roomCatalogSwatch';
        sw.style.background = `linear-gradient(135deg, ${style.primary}, ${style.secondary})`;
        btn.append(sw, document.createTextNode(`Floor: ${style.name}`));
        btn.addEventListener('click', () => {
          if (!this.layout) return;
          this.commit({ ...this.cloneLayout(this.layout), floorStyle: style.id });
        });
        this.catalogGrid.append(btn);
      }
      for (const style of Object.values(WALL_STYLES)) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `btn roomCatalogBtn${this.layout.wallStyle === style.id ? ' active' : ''}`;
        const sw = document.createElement('span');
        sw.className = 'roomCatalogSwatch';
        sw.style.background = `linear-gradient(135deg, ${style.primary}, ${style.trim})`;
        btn.append(sw, document.createTextNode(`Wall: ${style.name}`));
        btn.addEventListener('click', () => {
          if (!this.layout) return;
          this.commit({ ...this.cloneLayout(this.layout), wallStyle: style.id });
        });
        this.catalogGrid.append(btn);
      }
      return;
    }

    if (this.activeTab === 'custom') {
      const addBtn = document.createElement('button');
      addBtn.type = 'button';
      addBtn.className = 'btn roomCatalogBtn';
      addBtn.textContent = '+ Import Sprite';
      addBtn.addEventListener('click', () => {
        this.onClearMove();
        this.importDialog.showModal();
      });
      this.catalogGrid.append(addBtn);

      for (const sprite of this.customSpritesLib) {
        const catId = `${CUSTOM_SPRITE_PREFIX}${sprite.id}`;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `btn roomCatalogBtn${this.brushCatalogId === catId ? ' active' : ''}`;
        const img = document.createElement('img');
        img.src = sprite.dataUrl;
        img.alt = sprite.name;
        btn.append(img, document.createTextNode(sprite.name));
        btn.addEventListener('click', () => this.selectBrush(catId, sprite));
        this.catalogGrid.append(btn);
      }
      return;
    }

    const items = Object.values(FURNITURE_CATALOG).filter((def) => def.category === this.activeTab);
    for (const def of items) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `btn roomCatalogBtn${this.brushCatalogId === def.id ? ' active' : ''}`;
      const thumb = getFurnitureThumbnail(def);
      if (thumb) {
        const img = document.createElement('img');
        img.className = 'roomCatalogThumb';
        img.src = thumb;
        img.alt = def.name;
        btn.append(img, document.createTextNode(def.name));
      } else {
        const sw = document.createElement('span');
        sw.className = 'roomCatalogSwatch';
        sw.style.background = def.accent ? `linear-gradient(135deg, ${def.color}, ${def.accent})` : def.color;
        btn.append(sw, document.createTextNode(def.name));
      }
      btn.addEventListener('click', () => this.selectBrush(def.id, null));
      this.catalogGrid.append(btn);
    }
  }

  private resolveTargetPlacement(
    raycaster: THREE.Raycaster,
    catalogId: string,
    customSprite?: CustomSpriteDef | null
  ): { i: number; j: number; surface: RoomSurface; valid: boolean; reason?: string } | null {
    const pt = this.roomScene.pickFloorPoint(raycaster);
    if (!pt) return null;
    const i = Math.max(0, Math.min(ROOM_CONFIG.width - 1, this.roomScene.grid.ti(pt.x)));
    const j = Math.max(0, Math.min(ROOM_CONFIG.height - 1, this.roomScene.grid.tj(pt.z)));

    const customMap = customSprite ? { [customSprite.id]: customSprite } : this.layout?.customSprites;
    const spec = this.roomScene.grid.resolveSpec(catalogId, customMap);
    if (!spec) return null;

    let surface: RoomSurface = 'floor';
    if (spec.placement === 'wall') {
      surface = 'wall';
    } else if (spec.placement === 'tabletop' && this.roomScene.grid.hasTabletopSupport(i, j).supported) {
      surface = 'tabletop';
    }

    const check = this.roomScene.grid.canPlaceItem(
      catalogId,
      i,
      j,
      this.brushRot,
      surface,
      customMap,
      this.movingUid ?? undefined
    );
    return { i, j, surface, valid: check.ok, reason: check.reason };
  }

  public handleRoomHover(raycaster: THREE.Raycaster): { cursor: string } {
    if (!this.editMode) {
      if (this.roomScene.pickDoorMat(raycaster)) return { cursor: 'pointer' };
      return { cursor: '' };
    }
    if (this.brushCatalogId) {
      const target = this.resolveTargetPlacement(raycaster, this.brushCatalogId, this.brushCustomSprite);
      if (!target) {
        this.roomScene.updateGhost(null);
        return { cursor: '' };
      }
      this.roomScene.updateGhost({
        catalogId: this.brushCatalogId,
        i: target.i,
        j: target.j,
        rot: this.brushRot,
        surface: target.surface,
        valid: target.valid,
        customSprite: this.brushCustomSprite ?? undefined,
      });
      return { cursor: target.valid ? 'crosshair' : 'not-allowed' };
    }
    this.roomScene.updateGhost(null);
    return { cursor: this.roomScene.pickPlacedItem(raycaster) ? 'pointer' : '' };
  }

  public handleRoomClick(raycaster: THREE.Raycaster, button = 0): boolean {
    if (!this.editMode || !this.layout) return false;

    if (button === 2) {
      if (this.brushCatalogId) {
        this.selectBrush(null);
        return true;
      }
      const hitUid = this.roomScene.pickPlacedItem(raycaster);
      if (hitUid) {
        this.removeItem(hitUid);
        return true;
      }
      return false;
    }

    if (this.brushCatalogId) {
      const target = this.resolveTargetPlacement(raycaster, this.brushCatalogId, this.brushCustomSprite);
      if (!target) return true;
      if (!target.valid) {
        if (target.reason) this.toast(target.reason, 1800);
        return true;
      }
      this.placeOrMoveItem(target.i, target.j, target.surface);
      return true;
    }

    const hitUid = this.roomScene.pickPlacedItem(raycaster);
    this.setSelectedItem(hitUid);
    return true;
  }

  public handleKeyDown(e: KeyboardEvent): boolean {
    if (!this.editMode) return false;
    if (e.code === 'KeyR' && !e.repeat) {
      e.preventDefault();
      if (this.brushCatalogId) this.rotateActive();
      else if (this.selectedUid) this.rotateSelectedItem();
      return true;
    }
    if ((e.code === 'Delete' || e.code === 'Backspace') && !e.repeat && this.selectedUid) {
      e.preventDefault();
      this.removeItem(this.selectedUid);
      return true;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      if (this.brushCatalogId || this.movingUid) {
        this.brushCatalogId = null;
        this.brushCustomSprite = null;
        this.movingUid = null;
        this.roomScene.updateGhost(null);
        this.renderCatalog();
      } else if (this.selectedUid) {
        this.setSelectedItem(null);
      } else {
        this.setEditMode(false);
      }
      return true;
    }
    return false;
  }

  private rotateActive(): void {
    this.brushRot = ((this.brushRot + 1) % 4) as RoomRotation;
    if (this.selectedUid && !this.brushCatalogId) this.rotateSelectedItem();
  }

  private beginMoveSelected(): void {
    if (!this.selectedUid || !this.layout) return;
    const item = this.layout.items.find((x) => x.uid === this.selectedUid);
    if (!item) return;
    this.movingUid = item.uid;
    this.brushCatalogId = item.catalogId;
    this.brushRot = item.rot;
    this.brushCustomSprite = item.catalogId.startsWith(CUSTOM_SPRITE_PREFIX)
      ? this.layout.customSprites[item.catalogId.slice(CUSTOM_SPRITE_PREFIX.length)] ?? null
      : null;
    this.setSelectedItem(null);
    this.toast('Click a new tile to move this item.');
  }

  private rotateSelectedItem(): void {
    if (!this.selectedUid || !this.layout) return;
    const next = this.cloneLayout(this.layout);
    const item = next.items.find((x) => x.uid === this.selectedUid);
    if (!item) return;
    const nextRot = ((item.rot + 1) % 4) as RoomRotation;
    const check = this.roomScene.grid.canPlaceItem(
      item.catalogId,
      item.i,
      item.j,
      nextRot,
      item.surface,
      next.customSprites,
      item.uid
    );
    if (!check.ok) {
      this.toast(check.reason || 'Cannot rotate item here.', 1800);
      return;
    }
    item.rot = nextRot;
    this.commit(next);
  }

  private placeOrMoveItem(i: number, j: number, surface: RoomSurface): void {
    if (!this.layout || !this.brushCatalogId) return;
    const next = this.cloneLayout(this.layout);

    if (this.brushCustomSprite) {
      if (
        !next.customSprites[this.brushCustomSprite.id] &&
        Object.keys(next.customSprites).length >= ROOM_CONFIG.customSpriteLimits.maxSpritesPerRoom
      ) {
        this.toast(`Room limit reached (${ROOM_CONFIG.customSpriteLimits.maxSpritesPerRoom} custom sprites).`, 2400);
        return;
      }
      next.customSprites[this.brushCustomSprite.id] = { ...this.brushCustomSprite };
    }

    if (this.movingUid) {
      const idxItem = next.items.findIndex((x) => x.uid === this.movingUid);
      if (idxItem >= 0) {
        next.items[idxItem] = {
          ...next.items[idxItem],
          i,
          j,
          rot: this.brushRot,
          surface,
        };
      }
      this.movingUid = null;
      this.brushCatalogId = null;
      this.brushCustomSprite = null;
      this.roomScene.updateGhost(null);
    } else {
      const placed: PlacedRoomItem = {
        uid: `it_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        catalogId: this.brushCatalogId,
        i,
        j,
        rot: this.brushRot,
        surface,
      };
      next.items.push(placed);
    }

    this.commit(next);
  }

  private removeItem(uid: string): void {
    if (!this.layout) return;
    const next = this.cloneLayout(this.layout);
    const target = next.items.find((x) => x.uid === uid);
    if (!target) return;

    const spec = this.roomScene.grid.resolveSpec(target.catalogId, next.customSprites);
    const supportTiles =
      target.surface === 'floor' && spec?.supportsTabletop
        ? this.roomScene.grid.getFootprintTiles(spec.footprint, target.i, target.j, target.rot)
        : [];

    next.items = next.items.filter((item) => {
      if (item.uid === uid) return false;
      if (
        item.surface === 'tabletop' &&
        supportTiles.some(([tx, tz]) => tx === item.i && tz === item.j)
      ) {
        return false;
      }
      return true;
    });

    // Garbage-collect unused custom sprite definitions from room layout
    const usedCustomIds = new Set(
      next.items
        .filter((item) => item.catalogId.startsWith(CUSTOM_SPRITE_PREFIX))
        .map((item) => item.catalogId.slice(CUSTOM_SPRITE_PREFIX.length))
    );
    for (const id of Object.keys(next.customSprites)) {
      if (!usedCustomIds.has(id)) delete next.customSprites[id];
    }

    this.setSelectedItem(null);
    this.commit(next);
  }

  private commit(next: RoomLayout): void {
    this.layout = next;
    this.roomScene.loadLayout(next);
    this.renderCatalog();
    this.onCommitLayout(next);
  }

  private cloneLayout(layout: RoomLayout): RoomLayout {
    return {
      ...layout,
      items: layout.items.map((item) => ({ ...item })),
      customSprites: Object.fromEntries(
        Object.entries(layout.customSprites).map(([k, v]) => [k, { ...v }])
      ),
    };
  }
}
