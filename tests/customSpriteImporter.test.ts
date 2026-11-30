import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { computeFitDimensions, validateCustomSpriteDataUrl } from '../src/world/CustomSpriteImporter.ts';
import { ROOM_CONFIG } from '../src/world/RoomCatalog.ts';

describe('CustomSpriteImporter', () => {
  it('computes aspect-preserving pixel dimensions within maxSizePx', () => {
    assert.deepEqual(computeFitDimensions(128, 64, 64), { width: 64, height: 32 });
    assert.deepEqual(computeFitDimensions(32, 128, 64), { width: 16, height: 64 });
    assert.deepEqual(computeFitDimensions(24, 24, 64), { width: 24, height: 24 });
  });

  it('validates allowed image data URLs and byte size ceiling', () => {
    assert.equal(validateCustomSpriteDataUrl('data:image/png;base64,AAAA').ok, true);
    assert.equal(validateCustomSpriteDataUrl('data:image/webp;base64,AAAA').ok, true);
    assert.equal(validateCustomSpriteDataUrl('data:image/svg+xml;base64,AAAA').ok, false);
    const oversized = 'data:image/png;base64,' + 'A'.repeat(ROOM_CONFIG.customSpriteLimits.maxDataUrlBytes);
    assert.equal(validateCustomSpriteDataUrl(oversized).ok, false);
  });
});
