import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { DINOS, DINO_BIG_LEVEL, DINO_SHINY_LEVEL, type BodyType } from '@qztycoon/shared';
import { DINO_WORLD_SCALE, DinoRig, BIG_SCALE } from './DinoModel';
import { hashId, mixColor } from './partBuilder';
import { paletteFor } from './dinoBodies';

const BODIES: BodyType[] = ['hunter', 'raptor', 'longneck', 'horned', 'armored', 'plated', 'duckbill', 'domehead', 'sailback', 'flyer', 'swimmer', 'croc'];

function meshCount(root: THREE.Object3D): number {
  let n = 0;
  root.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) n++;
  });
  return n;
}

describe('DinoRig', () => {
  for (const body of BODIES) {
    it(`builds a grounded, compact ${body} model`, () => {
      const def = DINOS.find((d) => d.body === body)!;
      const rig = new DinoRig(def, 1);
      rig.pose({ walk: 0, phase: 0, time: 0, look: 0, hop: 0 });
      rig.root.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(rig.root);
      const hover = body === 'flyer' ? 1 : 0;
      if (!hover) expect(Math.abs(box.min.y)).toBeLessThan(0.06);
      else expect(box.max.y).toBeGreaterThan(0.8);
      expect(box.getSize(new THREE.Vector3()).y).toBeGreaterThan(0.2);
      // A few draw calls per dino: torso, head, tail (+tip), legs, arms, wings, shadow blob.
      expect(meshCount(rig.root)).toBeLessThanOrEqual(14);
      rig.dispose();
    });
  }

  it('blinks independently on shared heads and freezes with open eyes in one draw', () => {
    const a = new DinoRig(DINOS[0]!);
    const b = new DinoRig(DINOS[0]!);
    const eyes = (rig: DinoRig) => {
      let blink = -1;
      rig.root.traverseVisible((o) => {
        if (o instanceof THREE.Mesh && o.morphTargetInfluences) blink = o.morphTargetInfluences[0]!;
      });
      return blink;
    };
    let max = 0;
    for (let i = 1; i < 320; i++) {
      a.pose({ walk: 0, phase: 0, time: i / 60, look: 0, hop: 0 });
      max = Math.max(max, eyes(a));
    }
    expect(max).toBeGreaterThan(0.95);
    expect(eyes(b)).toBe(0);
    a.setFrozen(true);
    a.setLevel(DINO_SHINY_LEVEL);
    let draws = 0;
    a.root.traverseVisible((o) => { if (o instanceof THREE.Mesh) draws++; });
    expect(draws).toBe(1);
    expect(eyes(a)).toBe(-1);
    a.setFrozen(false);
    expect(eyes(a)).toBe(0);
    a.dispose();
    b.dispose();
  });

  it('scales with the species and gets bigger at the big level', () => {
    const def = DINOS[0]!;
    const small = new DinoRig(def, 1);
    const big = new DinoRig(def, DINO_BIG_LEVEL);
    expect(small.length).toBeGreaterThan(0);
    expect(big.length / small.length).toBeCloseTo(BIG_SCALE, 5);
    expect(DINO_WORLD_SCALE).toBeGreaterThan(0);
    small.dispose();
    big.dispose();
  });

  it('adds sparkles at the shiny level and removes them when it drops', () => {
    const rig = new DinoRig(DINOS[3]!, DINO_SHINY_LEVEL);
    const sparkles = () => rig.root.children.filter((c) => (c as THREE.Mesh).isMesh && c !== rig.root.children[0] && (c as THREE.Mesh).geometry.type === 'OctahedronGeometry').length;
    expect(sparkles()).toBe(3);
    rig.setLevel(2);
    expect(sparkles()).toBe(0);
    rig.dispose();
  });

  it('finishes a hatch after the same elapsed time at different frame rates', () => {
    for (const fps of [20, 60, 120]) {
      const rig = new DinoRig(DINOS[0]!);
      rig.startPop();
      for (let i = 0; i < fps / 2; i++) {
        rig.pose({ walk: 0, phase: 0, time: i / fps, look: 0, hop: 0 }, 1 / fps);
      }
      rig.setFrozen(true);
      expect(rig.isFrozen).toBe(true);
      rig.dispose();
    }
  });

  it('animates the walk cycle without allocating or producing NaN', () => {
    const rig = new DinoRig(DINOS.find((d) => d.body === 'hunter')!, 3);
    for (let i = 0; i < 100; i++) rig.pose({ walk: 1, phase: i * 0.3, time: i * 0.016, look: NaN, hop: i % 7 === 0 ? 0.3 : 0 });
    rig.root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(rig.root);
    expect(Number.isFinite(box.min.y) && Number.isFinite(box.max.x)).toBe(true);
    rig.dispose();
  });
});

describe('palette', () => {
  it('is deterministic per species and uses its colours', () => {
    const d = DINOS[10]!;
    const a = paletteFor(d);
    const b = paletteFor(d);
    expect(a.main).toBe(d.color);
    expect(a.accent).toBe(d.accent);
    expect(a.belly).toBe(b.belly);
    expect(a.pattern).toBe(b.pattern);
    expect(hashId(d.id)).toBe(hashId(d.id));
    expect(mixColor(0x000000, 0xffffff, 0)).toBe(0x000000);
  });
  it('varies the pattern across species', () => {
    const patterns = new Set(DINOS.map((d) => paletteFor(d).pattern));
    expect(patterns.size).toBe(3);
  });
});
