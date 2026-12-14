import * as THREE from 'three';
import { expect, it } from 'vitest';
import { bakeStatic, distantPlot, isFlaggedStatic, probeStatic } from './bake';
import { block, ghostPreview, mat } from './blocks';
import { createBorders, FENCE_HALF } from './borders';
import { Fx } from './Fx';
import { buildGrandForge } from './machines/grandForge';
import { beltRibbon } from './machines/conveyor';
import { BELT_POINTS, BELT_Y } from './machines/belt';
import { buildDropper } from './machines/dropper';

it('joins the top of the belt at each bend, facing upward with continuous travel UVs', () => {
  const ribbon = beltRibbon();
  const positions = ribbon.getAttribute('position');
  const uv = ribbon.getAttribute('uv');
  expect(positions.count).toBe(BELT_POINTS.length * 2);
  BELT_POINTS.forEach((point, i) => {
    const a = i * 2;
    expect((positions.getX(a) + positions.getX(a + 1)) / 2).toBeCloseTo(point.x);
    expect((positions.getZ(a) + positions.getZ(a + 1)) / 2).toBeCloseTo(point.z);
    expect(positions.getY(a)).toBeCloseTo(BELT_Y);
    expect(ribbon.getAttribute('normal').getY(a)).toBeCloseTo(1);
    if (i) expect(uv.getX(a)).toBeGreaterThan(uv.getX(a - 1));
  });
});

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
  const far = distantPlot(plot, bake.sources);
  const batch = far.group.children[0] as THREE.InstancedMesh;
  const matrix = new THREE.Matrix4();
  batch.getMatrixAt(0, matrix);
  expect(new THREE.Vector3().setFromMatrixPosition(matrix).toArray()).toEqual([2, 3, 4]);
  expect(batch.geometry.getAttribute('emit').getX(0)).toBe(2);
  expect(batch.count).toBe(1);
  plot.add(far.group);
  far.dispose();
  expect(far.group.parent).toBeNull();
  expect(lamp.visible).toBe(false);
  bake.dispose();
  expect(lamp.visible).toBe(true);
  expect(hidden.visible).toBe(false);
});

it('previews fence instances and an animated forge as independent, unlit silhouettes', () => {
  const border = createBorders();
  const forge = buildGrandForge();
  forge.update!(0, 0);
  for (const model of [border, forge]) {
    model.group.position.set(30, 10, 50);
    const preview = ghostPreview(model.group);
    model.dispose?.();
    expect(preview.group.children).toHaveLength(1);
    const mesh = preview.group.children[0] as THREE.Mesh;
    expect(mesh.isMesh && !mesh.castShadow).toBe(true);
    mesh.geometry.computeBoundingBox();
    const bounds = mesh.geometry.boundingBox!;
    if (model === border) {
      expect(bounds.min.x).toBeLessThan(-FENCE_HALF);
      expect(bounds.max.z).toBeGreaterThan(FENCE_HALF);
    } else {
      expect(bounds.max.y).toBeGreaterThan(12);
      expect(bounds.min.y).toBeCloseTo(0);
    }
    preview.dispose();
  }
});

it('compacts the particle draw without losing the colour of surviving bursts', () => {
  const fx = new Fx();
  const mesh = fx.group.children[0] as THREE.InstancedMesh;
  expect(mesh.visible).toBe(false);
  fx.burst(0, 0, 0, 0xff0000, 5, 1, 1, 0.1);
  fx.burst(0, 0, 0, 0x00ff00, 3, 1, 1, 1);
  fx.update(0.2);
  expect(mesh.count).toBe(3);
  const color = new THREE.Color();
  mesh.getColorAt(0, color);
  expect(color.getHex()).toBe(0x00ff00);
  fx.update(2);
  expect(mesh.visible).toBe(false);
  fx.dispose();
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
