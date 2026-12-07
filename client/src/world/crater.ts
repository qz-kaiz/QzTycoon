import * as THREE from 'three';
import { CRATER_ORIGIN, CRATER_RADIUS, REGIONS } from '@qztycoon/shared';
import { block, mat } from './blocks';
import { glowTexture, lavaTexture, rng, type Mine } from './mine';

const WALL_H = 20;
const HOT = 0xffb347;
const BASALT = 0x2f2630;
const BASALT_LIGHT = 0x50384a;
const FLOW: readonly [string, string, string] = ['#ff3d00', '#ffc04d', '#8a1204'];

/**
 * The Crater Depths (Phase 6): a round basalt bowl with glowing lava cracks, a magma pillar with
 * lava running down it, four bubbling lava pools, lava falls down the walls, floating embers and a
 * warm red light. The Magma Core rocks come from the RockField. Local coordinates, placed at CRATER_ORIGIN;
 * `crater_out` is a tunnel up at local (0, -23.5).
 */
export function createCrater(): Mine {
  const R = REGIONS.crater;
  const group = new THREE.Group();
  group.position.set(CRATER_ORIGIN.x, 0, CRATER_ORIGIN.z);
  const colliders: THREE.Object3D[] = [];
  const disposables: { dispose(): void }[] = [];
  const track = <T extends { dispose(): void }>(d: T): T => {
    disposables.push(d);
    return d;
  };
  const rand = rng(6161);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const s = new THREE.Vector3();
  const p = new THREE.Vector3();
  const e = new THREE.Euler();
  const col = new THREE.Color();

  // ---- Lights: warm red from the middle and a lantern that follows the player
  const hemi = new THREE.HemisphereLight(0xffe0cc, 0x2a1418, 1.25);
  const centerGlow = new THREE.PointLight(0xff5a1c, 150, 60, 1.3);
  centerGlow.position.set(0, 8, 0);
  const lantern = new THREE.PointLight(0xffb888, 60, 30, 1.4);
  lantern.position.set(0, 3, -15);
  group.add(hemi, centerGlow, lantern);

  // ---- Floor: a thick disc, varied tiles and glowing radial cracks
  const floor = new THREE.Mesh(track(new THREE.CylinderGeometry(CRATER_RADIUS + 3, CRATER_RADIUS + 3, 1, 28)), track(new THREE.MeshStandardMaterial({ color: 0x262230, flatShading: true, roughness: 1 })));
  floor.position.y = -0.5;
  floor.receiveShadow = true;
  group.add(floor);
  const TILES = 150;
  const tiles = new THREE.InstancedMesh(track(new THREE.CylinderGeometry(1, 1, 0.1, 6)), track(new THREE.MeshStandardMaterial({ flatShading: true, roughness: 0.95 })), TILES);
  for (let i = 0; i < TILES; i++) {
    const a = rand() * Math.PI * 2;
    const r = Math.sqrt(rand()) * (CRATER_RADIUS - 1);
    const k = 1.6 + rand() * 1.6;
    p.set(Math.cos(a) * r, 0.04 + rand() * 0.04, Math.sin(a) * r);
    q.setFromEuler(e.set(0, rand() * 3, 0));
    tiles.setMatrixAt(i, m.compose(p, q, s.set(k, 1, k)));
    tiles.setColorAt(i, col.setHex(0x4c4256).lerp(new THREE.Color(0x2c2634), rand()));
  }
  group.add(tiles);
  const crackMat = track(new THREE.MeshBasicMaterial({ color: HOT }));
  const CRACKS = 55;
  const cracks = new THREE.InstancedMesh(track(new THREE.BoxGeometry(1, 0.05, 0.09)), crackMat, CRACKS);
  for (let i = 0; i < CRACKS; i++) {
    const a = rand() * Math.PI * 2;
    const r = 5 + rand() * (CRATER_RADIUS - 8);
    const len = 1.4 + rand() * 4;
    p.set(Math.cos(a) * r, 0.11, Math.sin(a) * r);
    q.setFromEuler(e.set(0, -a + (rand() - 0.5) * 1.2, 0));
    cracks.setMatrixAt(i, m.compose(p, q, s.set(len, 1, 1)));
  }
  group.add(cracks);

  // ---- Round bowl wall (the camera collides with its inside) and jagged rocks on it
  const wallMat = track(new THREE.MeshStandardMaterial({ color: BASALT, flatShading: true, roughness: 1, side: THREE.BackSide }));
  const wall = new THREE.Mesh(track(new THREE.CylinderGeometry(CRATER_RADIUS + 3.5, CRATER_RADIUS + 2.5, WALL_H, 26, 1, true)), wallMat);
  wall.position.y = WALL_H / 2 - 1;
  group.add(wall);
  colliders.push(wall);
  const JAG = 120;
  const jag = new THREE.InstancedMesh(track(new THREE.DodecahedronGeometry(1, 0)), track(new THREE.MeshStandardMaterial({ flatShading: true, roughness: 1 })), JAG);
  for (let i = 0; i < JAG; i++) {
    const a = (i / JAG) * Math.PI * 2 + rand() * 0.1;
    const sz = 1.4 + rand() * 1.8;
    const r = CRATER_RADIUS + 3.4 - rand() * 0.8;
    p.set(Math.cos(a) * r, sz * 0.4 + rand() * 11, Math.sin(a) * r);
    q.setFromEuler(e.set(rand() * 3, rand() * 3, rand() * 3));
    jag.setMatrixAt(i, m.compose(p, q, s.set(sz * 1.3, sz * (0.8 + rand() * 0.8), sz * 1.3)));
    jag.setColorAt(i, col.setHex(BASALT).lerp(new THREE.Color(BASALT_LIGHT), rand()));
  }
  group.add(jag);

  // ---- Lava textures (scrolling) shared by the pillar flow, the pools and the wall falls
  const lavaTex = track(lavaTexture(FLOW));
  lavaTex.repeat.set(1, 2);
  const flowMat = track(new THREE.MeshStandardMaterial({ map: lavaTex, emissive: 0xffffff, emissiveMap: lavaTex, emissiveIntensity: 1.2, roughness: 0.6 }));
  const poolTex = track(lavaTex.clone());
  poolTex.needsUpdate = true;
  poolTex.repeat.set(1.5, 1.5);
  const poolMat = track(new THREE.MeshStandardMaterial({ map: poolTex, emissive: 0xffffff, emissiveMap: poolTex, emissiveIntensity: 1.25, roughness: 0.6 }));

  // ---- Magma pillar in the middle (radius 4) with lava running down it
  const PILLAR_H = 14;
  const pillarRock = new THREE.Mesh(track(new THREE.CylinderGeometry(3.8, 3.8, PILLAR_H, 10)), track(new THREE.MeshStandardMaterial({ color: 0x5a4458, flatShading: true, roughness: 1 })));
  pillarRock.position.y = PILLAR_H / 2;
  pillarRock.castShadow = true;
  // The pillar fades out while it stands between the camera and the dwarf.
  const pillar = new THREE.Group();
  pillar.add(pillarRock);
  group.add(pillar);
  const FLOWS = 7;
  for (let i = 0; i < FLOWS; i++) {
    const a = (i / FLOWS) * Math.PI * 2 + 0.3;
    const w = 0.7 + rand() * 0.5;
    const strip = new THREE.Mesh(track(new THREE.BoxGeometry(w, PILLAR_H * 0.95, 0.35)), flowMat);
    const rr = 3.82;
    strip.position.set(Math.cos(a) * rr, PILLAR_H / 2, Math.sin(a) * rr);
    strip.rotation.y = -a + Math.PI / 2;
    pillar.add(strip);
  }
  const topGlow = new THREE.Mesh(track(new THREE.CylinderGeometry(3.85, 3.85, 0.5, 10)), poolMat);
  topGlow.position.y = PILLAR_H + 0.1;
  pillar.add(topGlow);
  // Splash ring of lava where the flow meets the floor.
  const basin = new THREE.Mesh(track(new THREE.RingGeometry(3.8, 5.6, 18)), poolMat);
  basin.rotation.x = -Math.PI / 2;
  basin.position.y = 0.08;
  group.add(basin);

  // ---- Four lava pools on the diagonals, with rims and rising bubbles
  const pools = R.obstacles.slice(1).map((o) => ({ x: o.x - CRATER_ORIGIN.x, z: o.z - CRATER_ORIGIN.z, r: o.r }));
  const rimMat = mat(0x4a3038);
  for (const o of pools) {
    const pool = new THREE.Mesh(track(new THREE.CircleGeometry(o.r + 0.2, 12)), poolMat);
    pool.rotation.x = -Math.PI / 2;
    pool.position.set(o.x, 0.09, o.z);
    group.add(pool);
    const rim = new THREE.Mesh(track(new THREE.TorusGeometry(o.r + 0.3, 0.45, 5, 12)), rimMat);
    rim.rotation.x = Math.PI / 2;
    rim.position.set(o.x, 0.14, o.z);
    group.add(rim);
    const l = new THREE.PointLight(0xff5a1a, 18, 12, 1.6);
    l.position.set(o.x, 1.6, o.z);
    group.add(l);
  }
  const BUBBLES = pools.length * 5;
  const bubbleMat = track(new THREE.MeshBasicMaterial({ color: HOT }));
  const bubbles = new THREE.InstancedMesh(track(new THREE.SphereGeometry(0.28, 6, 5)), bubbleMat, BUBBLES);
  bubbles.frustumCulled = false;
  const bubbleInfo = Array.from({ length: BUBBLES }, (_, i) => {
    const o = pools[i % pools.length]!;
    const a = rand() * Math.PI * 2;
    const rr = Math.sqrt(rand()) * (o.r - 0.4);
    return { x: o.x + Math.cos(a) * rr, z: o.z + Math.sin(a) * rr, phase: rand() * 6, rate: 0.5 + rand() * 0.8, size: 0.6 + rand() * 0.8 };
  });
  group.add(bubbles);

  // ---- Lava falls down the wall
  const FALLS = 6;
  for (let i = 0; i < FALLS; i++) {
    const a = (i / FALLS) * Math.PI * 2 + 0.55;
    const fall = new THREE.Mesh(track(new THREE.PlaneGeometry(2.2, WALL_H - 1)), flowMat);
    const rr = CRATER_RADIUS + 2.4;
    fall.position.set(Math.cos(a) * rr, (WALL_H - 1) / 2 + 0.2, Math.sin(a) * rr);
    fall.lookAt(0, fall.position.y, 0);
    group.add(fall);
    const gl = new THREE.PointLight(0xff4a14, 22, 18, 1.6);
    gl.position.set(Math.cos(a) * (rr - 3), 4, Math.sin(a) * (rr - 3));
    group.add(gl);
  }

  // ---- The way out: a tunnel up, in the wall south of the spawn (portal crater_out at z = -23.5)
  const tz = -(CRATER_RADIUS + 0.6);
  // The arch sits in the wall, behind the exit button; the camera collides with it instead of ending up inside it.
  for (const x of [-2.6, 2.6]) {
    const jamb = block(1.5, 6.6, 1.6, mat(BASALT_LIGHT), x, 3.3, tz - 0.6, 0.15);
    group.add(jamb);
    colliders.push(jamb);
  }
  const lintel = block(6.8, 1.3, 1.6, mat(BASALT_LIGHT), 0, 6.9, tz - 0.6, 0.15);
  group.add(lintel);
  colliders.push(lintel);
  const dark = block(3.8, 6, 0.6, mat(0x120a0c), 0, 3, tz - 1.6, 0.05);
  group.add(dark);
  colliders.push(dark);
  const shaftMat = track(new THREE.MeshBasicMaterial({ color: 0xffe9b8, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  const shaft = new THREE.Mesh(track(new THREE.CylinderGeometry(1.5, 1.9, 16, 10, 1, true)), shaftMat);
  shaft.position.set(0, 8, tz - 0.8);
  group.add(shaft);
  const chevMat = track(new THREE.MeshBasicMaterial({ color: 0xfff1c9, transparent: true, opacity: 0.9 }));
  const chevrons: THREE.Mesh[] = [];
  for (let i = 0; i < 3; i++) {
    const chev = new THREE.Group();
    for (const side of [-1, 1]) {
      const arm = new THREE.Mesh(track(new THREE.BoxGeometry(1.1, 0.22, 0.2)), chevMat);
      arm.position.x = side * 0.5;
      arm.rotation.z = -side * 0.55;
      chev.add(arm);
    }
    chev.position.set(0, 2, tz + 0.25);
    group.add(chev);
    chevrons.push(chev as unknown as THREE.Mesh);
  }
  const exitLight = new THREE.PointLight(0xfff0c8, 22, 14, 1.8);
  exitLight.position.set(0, 4.5, tz + 2.2);
  group.add(exitLight);

  // ---- Floating embers
  const glowTex = track(glowTexture());
  const EMBERS = 220;
  const emberPos = new Float32Array(EMBERS * 3);
  const emberSpd = new Float32Array(EMBERS);
  for (let i = 0; i < EMBERS; i++) {
    const a = rand() * Math.PI * 2;
    const r = Math.sqrt(rand()) * CRATER_RADIUS;
    emberPos[i * 3] = Math.cos(a) * r;
    emberPos[i * 3 + 1] = rand() * 18;
    emberPos[i * 3 + 2] = Math.sin(a) * r;
    emberSpd[i] = 0.8 + rand() * 1.6;
  }
  const emberGeo = track(new THREE.BufferGeometry());
  const emberAttr = new THREE.BufferAttribute(emberPos, 3);
  emberGeo.setAttribute('position', emberAttr);
  const embers = new THREE.Points(emberGeo, track(new THREE.PointsMaterial({ map: glowTex, color: 0xff7a2a, size: 0.7, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })));
  embers.frustumCulled = false;
  group.add(embers);

  group.visible = false;
  const dummy = new THREE.Object3D();
  let lastTime = 0;
  return {
    group,
    colliders,
    background: new THREE.Color(0x1c0806),
    fog: new THREE.Fog(0x1c0806, 28, 95),
    update(time, camera, player) {
      const dt = Math.min(0.1, Math.max(0, time - lastTime));
      lastTime = time;
      lavaTex.offset.y = -time * 0.09;
      poolTex.offset.set(time * 0.03, -time * 0.04);
      const pulse = Math.sin(time * 1.9);
      flowMat.emissiveIntensity = 1.15 + pulse * 0.2;
      poolMat.emissiveIntensity = 1.2 + Math.sin(time * 1.5) * 0.2;
      centerGlow.intensity = 140 + Math.sin(time * 2.3) * 25;
      crackMat.color.setHex(HOT).multiplyScalar(0.75 + Math.sin(time * 3) * 0.25);
      shaftMat.opacity = 0.28 + Math.sin(time * 2) * 0.08;
      chevrons.forEach((c, i) => {
        const k = ((time * 0.7 + i / 3) % 1);
        c.position.y = 1.2 + k * 5;
        chevMat.opacity = Math.sin(k * Math.PI) * 0.9;
      });
      bubbleInfo.forEach((b, i) => {
        const k = (time * b.rate + b.phase) % 2;
        const grow = k < 1 ? k : Math.max(0, 1.4 - k) * 2.5;
        const sc = Math.max(0.001, b.size * grow);
        dummy.position.set(b.x, 0.2 + (k < 1 ? k * 0.4 : 0), b.z);
        dummy.scale.setScalar(sc);
        dummy.updateMatrix();
        bubbles.setMatrixAt(i, dummy.matrix);
      });
      bubbles.instanceMatrix.needsUpdate = true;
      for (let i = 0; i < EMBERS; i++) {
        emberPos[i * 3 + 1]! += emberSpd[i]! * dt;
        emberPos[i * 3]! += Math.sin(time * 0.8 + i) * 0.4 * dt;
        if (emberPos[i * 3 + 1]! > 19) emberPos[i * 3 + 1] = 0;
      }
      emberAttr.needsUpdate = true;
      if (player) {
        // Hide the pillar when the line from the camera to the dwarf passes through it (2D segment vs circle).
        const ax = camera.position.x - CRATER_ORIGIN.x;
        const az = camera.position.z - CRATER_ORIGIN.z;
        const dx = player.x - CRATER_ORIGIN.x - ax;
        const dz = player.z - CRATER_ORIGIN.z - az;
        const len2 = dx * dx + dz * dz || 1;
        const t = Math.max(0, Math.min(1, -(ax * dx + az * dz) / len2));
        const ex = ax + dx * t;
        const ez = az + dz * t;
        const lineY = camera.position.y + (player.y + 1.3 - camera.position.y) * t;
        pillar.visible = !(ex * ex + ez * ez < 4.6 * 4.6 && lineY < PILLAR_H + 1);
      }
      if (player) lantern.position.set(player.x - CRATER_ORIGIN.x, 3.2, player.z - CRATER_ORIGIN.z);
    },
    dispose() {
      group.removeFromParent();
      for (const d of disposables) d.dispose();
      tiles.dispose();
      cracks.dispose();
      jag.dispose();
      bubbles.dispose();
    },
  };
}
