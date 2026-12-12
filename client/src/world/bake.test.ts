import * as THREE from 'three';
import { expect, it } from 'vitest';
import { bakeStatic, isFlaggedStatic, probeStatic } from './bake';
import { block, mat } from './blocks';
import { buildDropper } from './machines/dropper';

it('keeps moving children of a piston live even when they share static materials', () => {
  const machine = buildDropper('stone', 1);
  const base = probeStatic(machine);
  const baked = bakeStatic(machine.group, (mesh) => base.has(mesh) || isFlaggedStatic(mesh))!;
  expect(baked.sources.length).toBeGreaterThan(4);
  const piston = machine.group.children.find((o) => o instanceof THREE.Group)!;
  const initial = piston.position.y;
  machine.update!(0.1, 0.18);
  expect(piston.position.y).toBeLessThan(initial);
  expect(piston.children.some((o) => o.visible)).toBe(true);
  expect(baked.sources.every((o) => !o.visible && !o.matrixAutoUpdate)).toBe(true);
  baked.dispose();
  expect(baked.sources.every((o) => o.visible && o.matrixAutoUpdate)).toBe(true);
  machine.dispose?.();
});

it('preserves the transform, emissive color and visibility of reusable plot decor', () => {
  const plot = new THREE.Group();
  plot.position.set(50, 0, 10);
  plot.rotation.y = 1;
  const lamp = block(1, 1, 1, mat(0xff0000, 2), 2, 3, 4);
  const hidden = block(2, 2, 2, mat(0xffffff));
  hidden.visible = false;
  plot.add(lamp, hidden);
  const bake = bakeStatic(plot, isFlaggedStatic)!;
  const geo = (bake.group.children[0] as THREE.Mesh).geometry;
  expect(geo.boundingSphere!.center.toArray()).toEqual([2, 3, 4]);
  expect(geo.getAttribute('emit').getX(0)).toBe(2);
  bake.dispose();
  expect(lamp.visible).toBe(true);
  expect(hidden.visible).toBe(false);
});

it('keeps per-vertex markings and material tints when freezing distant actors', () => {
  const geometry = new THREE.PlaneGeometry(1, 1);
  const colors = new THREE.BufferAttribute(new Float32Array(12), 3);
  colors.setXYZ(1, 0.5, 1, 0.25);
  geometry.setAttribute('color', colors);
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, color: new THREE.Color(1, 0.5, 0.25) });
  const actor = new THREE.Group().add(new THREE.Mesh(geometry, material));
  const bake = bakeStatic(actor, () => true)!;
  const tint = (bake.group.children[0] as THREE.Mesh).geometry.getAttribute('color');
  expect(new THREE.Vector3().fromBufferAttribute(tint, 1).toArray()).toEqual([0.5, 0.5, 0.0625]);
  bake.dispose();
  expect(colors.getY(1)).toBe(1);
  geometry.dispose();
  material.dispose();
});
