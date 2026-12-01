import * as THREE from 'three';
import { cnv, ctex, fr, line, mergeGeos } from '../utils/canvas';

export function rockTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = cnv(16, 16);
  fr(ctx, '#a39784', 0, 0, 16, 16);

  fr(ctx, '#afa18d', 1, 2, 5, 3);
  fr(ctx, '#afa18d', 2, 1, 3);
  fr(ctx, '#b9ab94', 2, 2, 3);
  fr(ctx, '#948675', 9, 10, 6, 4);
  fr(ctx, '#948675', 10, 14, 4);
  fr(ctx, '#887a6b', 12, 12, 2);

  line(ctx, '#857768', 7, 0, 8, 4);
  line(ctx, '#857768', 8, 4, 6, 7);
  line(ctx, '#857768', 6, 7, 0, 9);
  line(ctx, '#baac96', 6, 8, 1, 10);
  line(ctx, '#928474', 8, 4, 12, 6);
  line(ctx, '#928474', 12, 6, 15, 5);
  fr(ctx, '#b9ab94', 12, 2, 2);
  fr(ctx, '#8d7f70', 3, 13, 2);

  return ctex(canvas);
}

export function rockGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-0.29, -0.27);
  shape.lineTo(0.14, -0.33);
  shape.lineTo(0.39, -0.09);
  shape.lineTo(0.31, 0.22);
  shape.lineTo(-0.04, 0.35);
  shape.lineTo(-0.38, 0.11);
  shape.closePath();

  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: 0.27,
    bevelSize: 0.1,
    bevelThickness: 0.16,
    bevelSegments: 1,
  });
  const uv = geometry.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, uv.getX(i) + 0.5, uv.getY(i) + 0.18);
  }
  return geometry.rotateX(-Math.PI / 2).translate(0, 0.16, 0);
}

export function rockClusterGeometry(): THREE.BufferGeometry {
  const core = rockGeometry();
  const shoulder = core.clone().rotateY(0.8).scale(0.58, 0.66, 0.64).translate(-0.36, 0, 0.15);
  const chip = core.clone().rotateY(-0.6).scale(0.37, 0.42, 0.44).translate(0.32, 0, 0.28);
  const cluster = mergeGeos([core, shoulder, chip]);
  core.dispose();
  shoulder.dispose();
  chip.dispose();
  return cluster.scale(0.53, 0.53, 0.53);
}
