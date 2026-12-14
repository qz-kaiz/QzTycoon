import * as THREE from 'three';
import { expect, it, vi } from 'vitest';
import { lavaDropsBetween } from '@qztycoon/shared';
import { EruptionFx } from './eruptionFx';
import { Fx } from './Fx';

vi.mock('./mine', () => ({ glowTexture: () => new THREE.Texture() }));

it.each([0.3, 1])('resumes in-flight rain once after a region change at density %s', (density) => {
  const particles = new Fx();
  const eruption = new EruptionFx(particles);
  const camera = new THREE.PerspectiveCamera();
  const landings: number[] = [];
  eruption.onLand = d => landings.push(d.i);
  eruption.density = density;
  for (const ms of [5000, 5100, 5200, 5300, 5400, 5400, 5500, 5600, 5700, 5800, 5900, 6000]) {
    eruption.update(0.1, ms / 1000, 'open', 4, ms, ms !== 5100, camera);
  }
  const expected = lavaDropsBetween(4, 5200, 6000).map(d => d.i);
  expect(expected.length).toBeGreaterThan(0);
  expect(landings).toEqual(expected);
  eruption.dispose();
  particles.dispose();
});
