import * as THREE from 'three';
import { DINOS, type BodyType, type DinoDef } from '@qztycoon/shared';
import { DinoRig, tickShiny } from '../entities/dino/DinoModel';

/**
 * Dev-only art review scene (no server or login needed).
 *   ?dinos=all     one species per body type, in a row near spawn
 *   ?dinos=every   all species in a grid (to review colours, scales and variations)
 *   ?dinos=<body>  every species of one body type
 * Optional: &lvl=5|10 (big / shiny), &walk=1 (walk cycle), &cam=x,y,z,tx,ty,tz, &species=id,id
 */
export interface Showcase {
  update(dt: number, time: number, camera: THREE.PerspectiveCamera): void;
  readonly rigs: DinoRig[];
  readonly names: string[];
}

const ORIGIN = { x: 400, z: 400 };

export function createShowcase(scene: THREE.Scene, params: URLSearchParams): Showcase {
  const mode = params.get('dinos') ?? 'all';
  const level = Number(params.get('lvl') ?? 1);
  const walking = params.get('walk') === '1';
  let defs: DinoDef[];
  const ids = params.get('species');
  if (ids) defs = ids.split(',').map((id) => DINOS.find((d) => d.id === id)!).filter(Boolean);
  else if (mode === 'every') defs = [...DINOS];
  else if (mode === 'all') {
    // The species of each body type whose scale is closest to 1.9 (a typical dino).
    const best = new Map<BodyType, DinoDef>();
    for (const d of DINOS) {
      const cur = best.get(d.body);
      if (!cur || Math.abs(d.scale - 1.9) < Math.abs(cur.scale - 1.9)) best.set(d.body, d);
    }
    defs = [...best.values()];
  } else defs = DINOS.filter((d) => d.body === mode);

  const cols = mode === 'all' || ids ? Math.min(6, Math.max(1, defs.length)) : mode === 'every' ? 22 : 8;
  const spacing = mode === 'every' ? 6.5 : 6;
  const ground = new THREE.Mesh(new THREE.CircleGeometry(400, 48).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x8fb25a, flatShading: true }));
  ground.position.set(ORIGIN.x, -0.02, ORIGIN.z);
  ground.receiveShadow = true;
  scene.add(ground);
  const rigs: DinoRig[] = [];
  const names: string[] = [];
  defs.forEach((def, i) => {
    const rig = new DinoRig(def, level);
    const c = i % cols;
    const r = Math.floor(i / cols);
    rig.root.position.set(ORIGIN.x + (c - (cols - 1) / 2) * spacing, 0, ORIGIN.z + r * spacing);
    rig.root.rotation.y = params.get('back') ? Math.PI : 0.5;
    scene.add(rig.root);
    rigs.push(rig);
    names.push(`${def.name} (${def.body})`);
  });

  const cam = params.get('cam')?.split(',').map(Number);
  const rows = Math.ceil(defs.length / cols);
  const span = Math.max(8, cols * spacing);
  return {
    rigs,
    names,
    update(dt, time, camera) {
      tickShiny(time);
      rigs.forEach((rig, i) => {
        const walk = walking || i % 3 === 0 ? 1 : 0;
        rig.pose({ walk, phase: time * 5 + i, time, look: NaN, hop: i % 5 === 0 ? Math.max(0, Math.sin(time * 4)) * 0.4 : 0 });
        if (walk) rig.root.rotation.y = 0.5 + Math.sin(time * 0.3 + i) * 0.3;
      });
      void dt;
      if (cam && cam.length >= 6) {
        camera.position.set(cam[0]!, cam[1]!, cam[2]!);
        camera.lookAt(cam[3]!, cam[4]!, cam[5]!);
      } else {
        camera.position.set(ORIGIN.x, 2.5 + span * 0.07 + rows, ORIGIN.z + (rows - 1) * spacing * 0.5 + Math.max(7, span * 0.3));
        camera.lookAt(ORIGIN.x, 0.9, ORIGIN.z + (rows - 1) * spacing * 0.5);
      }
    },
  };
}
