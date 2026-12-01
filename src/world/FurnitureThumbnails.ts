import * as THREE from 'three';
import { createFurnitureMesh } from './RoomFurnitureVisuals';
import type { CatalogItemDef } from './RoomTypes';

const THUMB_SIZE = 96;
const cache = new Map<string, string | null>();
let renderer: THREE.WebGLRenderer | null = null;

function getRenderer(): THREE.WebGLRenderer | null {
  if (renderer) return renderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    renderer.setPixelRatio(1);
    renderer.setSize(THUMB_SIZE, THUMB_SIZE);
    renderer.setClearAlpha(0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    return renderer;
  } catch {
    renderer = null;
    return null;
  }
}

function disposeGroup(group: THREE.Group): void {
  group.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry) mesh.geometry.dispose();
    const material = (mesh as THREE.Mesh).material;
    if (!material) return;
    const mats = Array.isArray(material) ? material : [material];
    for (const mat of mats) {
      const map = (mat as THREE.MeshLambertMaterial).map;
      if (map) map.dispose();
      mat.dispose();
    }
  });
}

export function getFurnitureThumbnail(def: CatalogItemDef): string | null {
  if (cache.has(def.id)) return cache.get(def.id) ?? null;

  const gl = getRenderer();
  if (!gl) {
    cache.set(def.id, null);
    return null;
  }

  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xfff6e2, 0x6b5642, 1.6));
  const key = new THREE.DirectionalLight(0xffffff, 2.2);
  key.position.set(4, 7, 5);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0xbfd6ff, 0.85);
  rim.position.set(-5, 4, -4);
  scene.add(rim);

  const { group } = createFurnitureMesh(def, 0);
  const box = new THREE.Box3().setFromObject(group);
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  group.position.set(-center.x, -center.y, -center.z);
  scene.add(group);

  const maxDim = Math.max(size.x, size.y, size.z) || 1;
  const camera = new THREE.PerspectiveCamera(32, 1, 0.01, 1000);
  const viewDist = maxDim * 1.45;
  camera.position.set(viewDist * 0.7, viewDist * 0.8, viewDist * 1.0);
  camera.lookAt(0, 0, 0);

  gl.render(scene, camera);
  const url = gl.domElement.toDataURL('image/png');

  disposeGroup(group);
  scene.clear();

  cache.set(def.id, url);
  return url;
}
