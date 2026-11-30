import { ROOM_CONFIG } from './RoomCatalog';
import type { CustomSpriteDef, RoomPlacementKind } from './RoomTypes';

const ALLOWED_DATA_URL_RE = /^data:image\/(png|webp);base64,[A-Za-z0-9+/=]+$/;

export function computeFitDimensions(srcW: number, srcH: number, maxPx: number): { width: number; height: number } {
  if (srcW <= 0 || srcH <= 0) return { width: maxPx, height: maxPx };
  if (srcW <= maxPx && srcH <= maxPx) {
    return { width: Math.max(1, Math.round(srcW)), height: Math.max(1, Math.round(srcH)) };
  }
  const scale = maxPx / Math.max(srcW, srcH);
  return {
    width: Math.max(1, Math.round(srcW * scale)),
    height: Math.max(1, Math.round(srcH * scale)),
  };
}

export function validateCustomSpriteDataUrl(dataUrl: string): { ok: true } | { ok: false; reason: string } {
  if (!ALLOWED_DATA_URL_RE.test(dataUrl)) {
    return { ok: false, reason: 'Sprite must encode as PNG or WebP.' };
  }
  if (dataUrl.length > ROOM_CONFIG.customSpriteLimits.maxDataUrlBytes) {
    return {
      ok: false,
      reason: `Compressed sprite exceeds ${Math.round(ROOM_CONFIG.customSpriteLimits.maxDataUrlBytes / 1024)} KB limit.`,
    };
  }
  return { ok: true };
}

function loadImageFromFile(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Could not decode image file.'));
    };
    img.src = url;
  });
}

function encodeResizedSprite(img: HTMLImageElement, maxPx: number): string | null {
  const { width, height } = computeFitDimensions(img.naturalWidth || img.width, img.naturalHeight || img.height, maxPx);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);

  const webp = canvas.toDataURL('image/webp', 0.85);
  if (validateCustomSpriteDataUrl(webp).ok) return webp;

  const png = canvas.toDataURL('image/png');
  if (validateCustomSpriteDataUrl(png).ok) return png;
  return null;
}

export async function importCustomSpriteFile(
  file: File,
  opts: { name: string; placement: RoomPlacementKind; scale: number }
): Promise<{ ok: true; sprite: CustomSpriteDef } | { ok: false; reason: string }> {
  if (!file.type.startsWith('image/')) {
    return { ok: false, reason: 'Please select a PNG, WebP, GIF, or JPEG image.' };
  }
  let img: HTMLImageElement;
  try {
    img = await loadImageFromFile(file);
  } catch (err) {
    return { ok: false, reason: err instanceof Error ? err.message : 'Failed to load image.' };
  }

  const maxPx = ROOM_CONFIG.customSpriteLimits.maxSizePx;
  const candidates = [maxPx, Math.max(32, Math.floor(maxPx * 0.75)), 32];
  let dataUrl: string | null = null;
  for (const dim of candidates) {
    dataUrl = encodeResizedSprite(img, dim);
    if (dataUrl) break;
  }
  if (!dataUrl) {
    return { ok: false, reason: 'Image is too complex to fit within the 16 KB sprite sync limit.' };
  }

  const cleanName = (opts.name || file.name.replace(/\.[^.]+$/, '') || 'Custom Sprite').trim().slice(0, 32);
  const id = `spr_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  return {
    ok: true,
    sprite: {
      id,
      name: cleanName,
      dataUrl,
      placement: opts.placement,
      scale: opts.scale,
    },
  };
}
