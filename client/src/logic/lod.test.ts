import { describe, expect, it } from 'vitest';
import { LOD_BAND, isFar, lod, lodD2, setLodCamera } from './lod';
import { qualityParams } from './settings';

describe('lod', () => {
  it('switches far at the distance and back only inside the band', () => {
    expect(isFar(false, 59 * 59, 60)).toBe(false);
    expect(isFar(false, 61 * 61, 60)).toBe(true);
    // Once far, it stays far until clearly inside.
    expect(isFar(true, 58 * 58, 60)).toBe(true);
    expect(isFar(true, (60 * (1 - LOD_BAND) - 0.5) ** 2, 60)).toBe(false);
  });
  it('measures from the camera', () => {
    setLodCamera(10, -4);
    expect(lodD2(13, 0)).toBe(25);
    expect(lod.x).toBe(10);
  });
  it('reaches further at higher quality', () => {
    const l = qualityParams('low');
    const m = qualityParams('medium');
    const h = qualityParams('high');
    expect(l.dinoDetailDist).toBeLessThan(m.dinoDetailDist);
    expect(m.dinoDetailDist).toBeLessThan(h.dinoDetailDist);
    expect(l.plotLiveDist).toBeLessThan(h.plotLiveDist);
    expect(m.dwarfDetailDist).toBeLessThan(h.dwarfDetailDist);
  });
});
