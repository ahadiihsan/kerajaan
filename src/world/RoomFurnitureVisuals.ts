import * as THREE from 'three';
import { cnv, ctex, fr } from '../utils/canvas';
import { shade } from '../utils/math';
import type { CatalogItemDef, CustomSpriteDef, RoomRotation, RoomThemeDef } from './RoomTypes';

const spriteTextureCache = new Map<string, THREE.Texture>();

function getCustomTexture(dataUrl: string): THREE.Texture {
  const cached = spriteTextureCache.get(dataUrl);
  if (cached) return cached;
  const img = new Image();
  const tex = new THREE.Texture(img);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  img.onload = () => {
    tex.needsUpdate = true;
  };
  img.src = dataUrl;
  spriteTextureCache.set(dataUrl, tex);
  return tex;
}

export function createFloorTexture(theme: RoomThemeDef, widthTiles: number, heightTiles: number): THREE.CanvasTexture {
  const [c, x] = cnv(32, 32);
  fr(x, theme.primary, 0, 0, 32, 32);
  if (theme.id === 'tavern') {
    fr(x, theme.secondary, 0, 0, 16, 16);
    fr(x, theme.secondary, 16, 16, 16, 16);
    fr(x, theme.trim, 0, 0, 32, 1);
    fr(x, theme.trim, 0, 16, 32, 1);
  } else if (theme.id === 'cobble' || theme.id === 'brick') {
    for (let row = 0; row < 4; row++) {
      const y = row * 8;
      fr(x, theme.trim, 0, y, 32, 1);
      const offset = row % 2 === 0 ? 0 : 8;
      for (let col = 0; col < 2; col++) {
        const bx = (col * 16 + offset) % 32;
        fr(x, theme.secondary, bx + 1, y + 1, 14, 6);
        fr(x, theme.trim, bx, y, 1, 8);
      }
    }
  } else {
    // Oak planks
    for (let row = 0; row < 4; row++) {
      const y = row * 8;
      fr(x, row % 2 === 0 ? theme.primary : theme.secondary, 0, y, 32, 7);
      fr(x, theme.trim, 0, y + 7, 32, 1);
      const seam = (row * 11 + 5) % 32;
      fr(x, theme.trim, seam, y, 1, 7);
    }
  }
  const tex = ctex(c);
  tex.repeat.set(widthTiles / 2, heightTiles / 2);
  return tex;
}

export function createWallTexture(theme: RoomThemeDef): THREE.CanvasTexture {
  const [c, x] = cnv(32, 32);
  fr(x, theme.primary, 0, 0, 32, 32);
  if (theme.id === 'stone') {
    for (let row = 0; row < 4; row++) {
      const y = row * 8;
      fr(x, theme.trim, 0, y, 32, 1);
      const off = row % 2 ? 8 : 0;
      fr(x, theme.secondary, (off + 1) % 32, y + 1, 13, 6);
      fr(x, theme.trim, off, y, 1, 8);
      fr(x, theme.trim, (off + 16) % 32, y, 1, 8);
    }
  } else if (theme.id === 'panel') {
    for (let col = 0; col < 4; col++) {
      fr(x, col % 2 === 0 ? theme.primary : theme.secondary, col * 8, 0, 7, 32);
      fr(x, theme.trim, col * 8 + 7, 0, 1, 32);
    }
    fr(x, theme.trim, 0, 26, 32, 6);
  } else {
    // Timber & plaster
    fr(x, theme.secondary, 0, 22, 32, 10);
    fr(x, theme.trim, 0, 0, 32, 2);
    fr(x, theme.trim, 0, 21, 32, 2);
    fr(x, theme.trim, 0, 0, 2, 32);
    fr(x, theme.trim, 30, 0, 2, 32);
  }
  const tex = ctex(c);
  tex.repeat.set(3, 1);
  return tex;
}

function box(
  w: number,
  h: number,
  d: number,
  color: string,
  castShadow = true
): THREE.Mesh {
  const m = new THREE.Mesh(
    new THREE.BoxGeometry(w, h, d),
    new THREE.MeshLambertMaterial({ color })
  );
  m.castShadow = castShadow;
  m.receiveShadow = true;
  return m;
}

export function createFurnitureMesh(
  def: CatalogItemDef,
  rot: RoomRotation,
  glowTex?: THREE.Texture
): { group: THREE.Group; light?: THREE.PointLight; glow?: THREE.Sprite } {
  const g = new THREE.Group();
  let light: THREE.PointLight | undefined;
  let glow: THREE.Sprite | undefined;

  const mainCol = def.color;
  const accentCol = def.accent ?? shade(def.color, -0.2);
  const darkCol = shade(mainCol, -0.3);

  switch (def.shape) {
    case 'table':
    case 'desk': {
      const top = box(1.86, 0.12, 0.86, mainCol);
      top.position.y = 0.56;
      g.add(top);
      if (def.shape === 'desk') {
        const trim = box(1.88, 0.06, 0.88, accentCol);
        trim.position.y = 0.5;
        g.add(trim);
        const drawer = box(0.65, 0.24, 0.72, darkCol);
        drawer.position.set(0.52, 0.34, 0);
        g.add(drawer);
      }
      for (const lx of [-0.78, 0.78]) {
        for (const lz of [-0.32, 0.32]) {
          const leg = box(0.11, 0.52, 0.11, darkCol);
          leg.position.set(lx, 0.26, lz);
          g.add(leg);
        }
      }
      break;
    }

    case 'chair': {
      const seat = box(0.56, 0.09, 0.56, mainCol);
      seat.position.y = 0.4;
      const cushion = box(0.48, 0.05, 0.48, accentCol);
      cushion.position.y = 0.46;
      const back = box(0.56, 0.52, 0.09, darkCol);
      back.position.set(0, 0.68, -0.23);
      g.add(seat, cushion, back);
      for (const lx of [-0.21, 0.21]) {
        for (const lz of [-0.21, 0.21]) {
          const leg = box(0.08, 0.38, 0.08, darkCol);
          leg.position.set(lx, 0.19, lz);
          g.add(leg);
        }
      }
      break;
    }

    case 'bed': {
      const frame = box(0.88, 0.24, 1.84, mainCol);
      frame.position.y = 0.18;
      const head = box(0.9, 0.68, 0.12, darkCol);
      head.position.set(0, 0.38, -0.86);
      const sheet = box(0.8, 0.12, 1.32, accentCol);
      sheet.position.set(0, 0.34, 0.18);
      const pillow = box(0.62, 0.12, 0.34, '#f3ebd8');
      pillow.position.set(0, 0.36, -0.62);
      g.add(frame, head, sheet, pillow);
      break;
    }

    case 'bookshelf': {
      const body = box(1.82, 1.56, 0.52, mainCol);
      body.position.y = 0.78;
      g.add(body);
      const colors = ['#a83e36', '#3c6b92', '#528046', '#c9963a', '#734a87'];
      for (let shelf = 0; shelf < 3; shelf++) {
        const y = 0.34 + shelf * 0.44;
        const recess = box(1.64, 0.32, 0.14, '#2c1a0e', false);
        recess.position.set(0, y, 0.21);
        g.add(recess);
        for (let b = 0; b < 6; b++) {
          const bk = box(0.14, 0.24 + ((b + shelf) % 2) * 0.05, 0.14, colors[(b + shelf * 2) % colors.length]);
          bk.position.set(-0.62 + b * 0.24, y - 0.02, 0.24);
          g.add(bk);
        }
      }
      break;
    }

    case 'hearth': {
      const base = box(1.82, 1.32, 0.74, mainCol);
      base.position.y = 0.66;
      const chimney = box(1.12, 1.25, 0.56, shade(mainCol, -0.1));
      chimney.position.set(0, 1.9, -0.06);
      const mantle = box(1.92, 0.12, 0.82, '#694024');
      mantle.position.y = 1.34;
      const firebox = box(1.06, 0.66, 0.3, '#1f1614', false);
      firebox.position.set(0, 0.36, 0.24);
      const ember = new THREE.Mesh(
        new THREE.BoxGeometry(0.74, 0.24, 0.2),
        new THREE.MeshBasicMaterial({ color: accentCol })
      );
      ember.position.set(0, 0.22, 0.3);
      g.add(base, chimney, mantle, firebox, ember);
      if (def.emitsLight) {
        light = new THREE.PointLight(def.emitsLight.color, def.emitsLight.intensity, def.emitsLight.distance, 2);
        light.position.set(0, 0.55, 0.65);
        g.add(light);
      }
      if (glowTex) {
        glow = new THREE.Sprite(
          new THREE.SpriteMaterial({
            map: glowTex,
            color: 0xff9a44,
            transparent: true,
            opacity: 0.72,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
          })
        );
        glow.scale.setScalar(1.6);
        glow.position.set(0, 0.36, 0.45);
        g.add(glow);
      }
      break;
    }

    case 'chest': {
      const body = box(0.72, 0.46, 0.52, mainCol);
      body.position.y = 0.23;
      const band = box(0.74, 0.1, 0.54, accentCol);
      band.position.y = 0.36;
      const lock = box(0.12, 0.14, 0.08, accentCol);
      lock.position.set(0, 0.34, 0.28);
      g.add(body, band, lock);
      break;
    }

    case 'rug': {
      const [fw, fd] = def.footprint;
      const w = fw * 0.92;
      const d = fd * 0.92;
      const outer = box(w, 0.025, d, mainCol, false);
      outer.position.y = 0.014;
      const inner = box(w - 0.18, 0.028, d - 0.18, accentCol, false);
      inner.position.y = 0.016;
      const center = box(w - 0.36, 0.03, d - 0.36, shade(mainCol, 0.1), false);
      center.position.y = 0.018;
      g.add(outer, inner, center);
      break;
    }

    case 'plant': {
      const pot = new THREE.Mesh(
        new THREE.CylinderGeometry(0.18, 0.13, 0.24, 7),
        new THREE.MeshLambertMaterial({ color: accentCol })
      );
      pot.position.y = 0.12;
      pot.castShadow = true;
      g.add(pot);
      for (let k = 0; k < 5; k++) {
        const leaf = box(0.16, 0.28, 0.07, k % 2 === 0 ? mainCol : shade(mainCol, 0.15));
        const a = (k / 5) * Math.PI * 2;
        leaf.position.set(Math.cos(a) * 0.1, 0.34, Math.sin(a) * 0.1);
        leaf.rotation.y = a;
        leaf.rotation.x = 0.35;
        g.add(leaf);
      }
      break;
    }

    case 'lamp': {
      const base = box(0.24, 0.08, 0.24, darkCol);
      base.position.y = 0.04;
      const glass = new THREE.Mesh(
        new THREE.BoxGeometry(0.18, 0.26, 0.18),
        new THREE.MeshBasicMaterial({ color: accentCol })
      );
      glass.position.y = 0.21;
      const cap = box(0.26, 0.06, 0.26, mainCol);
      cap.position.y = 0.37;
      g.add(base, glass, cap);
      if (def.emitsLight) {
        light = new THREE.PointLight(def.emitsLight.color, def.emitsLight.intensity, def.emitsLight.distance, 2);
        light.position.set(0, 0.32, 0);
        g.add(light);
      }
      if (glowTex) {
        glow = new THREE.Sprite(
          new THREE.SpriteMaterial({
            map: glowTex,
            color: 0xffc86a,
            transparent: true,
            opacity: 0.65,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
          })
        );
        glow.scale.setScalar(1.0);
        glow.position.y = 0.24;
        g.add(glow);
      }
      break;
    }

    case 'mug': {
      const cup = new THREE.Mesh(
        new THREE.CylinderGeometry(0.1, 0.11, 0.22, 8),
        new THREE.MeshLambertMaterial({ color: mainCol })
      );
      cup.position.y = 0.11;
      cup.castShadow = true;
      const foam = new THREE.Mesh(
        new THREE.CylinderGeometry(0.09, 0.09, 0.04, 8),
        new THREE.MeshLambertMaterial({ color: accentCol })
      );
      foam.position.y = 0.23;
      g.add(cup, foam);
      break;
    }

    case 'books': {
      const b1 = box(0.34, 0.09, 0.26, mainCol);
      b1.position.y = 0.045;
      const b2 = box(0.3, 0.08, 0.24, accentCol);
      b2.position.set(0.02, 0.13, 0);
      b2.rotation.y = 0.25;
      const b3 = box(0.28, 0.07, 0.22, '#6d9a54');
      b3.position.set(-0.02, 0.205, 0.01);
      b3.rotation.y = -0.18;
      g.add(b1, b2, b3);
      break;
    }

    case 'banner': {
      const pole = box(0.76, 0.06, 0.06, '#5c381c');
      pole.position.set(0, 0.45, 0.04);
      const cloth = box(0.58, 0.88, 0.04, mainCol);
      cloth.position.set(0, -0.02, 0.03);
      const crest = box(0.24, 0.3, 0.05, accentCol);
      crest.position.set(0, 0.04, 0.04);
      g.add(pole, cloth, crest);
      break;
    }
  }

  g.rotation.y = rot * (Math.PI / 2);
  return { group: g, light, glow };
}

export function createCustomSpriteMesh(def: CustomSpriteDef, rot: RoomRotation): THREE.Group {
  const g = new THREE.Group();
  const tex = getCustomTexture(def.dataUrl);
  const scale = def.scale || 1;
  const mat = new THREE.MeshLambertMaterial({
    map: tex,
    transparent: true,
    alphaTest: 0.45,
    side: THREE.DoubleSide,
  });

  if (def.placement === 'floor_walkable') {
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(0.92 * scale, 0.92 * scale), mat);
    plane.rotation.x = -Math.PI / 2;
    plane.rotation.z = rot * (Math.PI / 2);
    plane.position.y = 0.02;
    plane.receiveShadow = true;
    g.add(plane);
    return g;
  }

  if (def.placement === 'wall') {
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(0.85 * scale, 0.85 * scale), mat);
    plane.position.set(0, 0, 0.04);
    g.add(plane);
    return g;
  }

  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(0.28 * scale, 14),
    new THREE.MeshBasicMaterial({ color: 0x160f0c, transparent: true, opacity: 0.28, depthWrite: false })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.012;
  g.add(shadow);

  const size = (def.placement === 'tabletop' ? 0.56 : 0.88) * scale;
  const billboard = new THREE.Mesh(new THREE.PlaneGeometry(size, size), mat);
  billboard.position.y = size / 2 + 0.02;
  billboard.castShadow = true;
  billboard.userData.billboard = true;
  if (rot === 1 || rot === 2) {
    billboard.scale.x = -1;
  }
  g.add(billboard);

  return g;
}

export function createPlacementGhost(): THREE.Group {
  const g = new THREE.Group();
  const base = new THREE.Mesh(
    new THREE.BoxGeometry(0.94, 0.06, 0.94),
    new THREE.MeshBasicMaterial({ color: 0x62e68a, transparent: true, opacity: 0.45, depthWrite: false })
  );
  base.position.y = 0.03;
  const pillar = new THREE.Mesh(
    new THREE.BoxGeometry(0.54, 0.54, 0.54),
    new THREE.MeshBasicMaterial({ color: 0x62e68a, transparent: true, opacity: 0.28, depthWrite: false })
  );
  pillar.position.y = 0.3;
  g.add(base, pillar);
  g.visible = false;
  return g;
}
