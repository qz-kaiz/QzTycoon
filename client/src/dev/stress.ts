import * as THREE from 'three';
import { DINOS, MOBS, MOB_SPAWNS, PLOT_COUNT, PLOT_ROAM_MAX, UPGRADES, plotLayout } from '@qztycoon/shared';
import { PlayerView } from '../entities/PlayerView';
import { SnapshotBuffer } from '../net/interpolation';
import { topDinos } from '../logic/dinos';
import { MobField } from '../world/mobs';
import { Squads } from '../world/Squads';
import type { Fx } from '../world/Fx';
import type { PlotView } from '../world/PlotView';
import type { Showcase } from './showcase';

/**
 * ?preview=stress: a full 8-player server drawn client-side with no network. Every plot owns every machine and shows
 * PLOT_ROAM_MAX roaming dinos of mixed body types (big Mythics included), 8 dwarfs walk about, 4 of them with a squad of
 * 5 behind, and a crowd of mine mobs mills about the plaza. Used to measure draw calls, triangles and CPU time per frame.
 * `view=orbit` (default) is the worst case: a slow orbit over the island with every plot in view. `view=plot` stands at plot 1
 * the way a player does, with the neighbouring plots in the distance.
 */
export function createStress(scene: THREE.Scene, plotViews: readonly PlotView[], fx: Fx, view: 'orbit' | 'plot' = 'orbit'): Showcase {
  const owned = UPGRADES.map((u) => u.id);
  // Dinos: walk the species list with a stride so each plot gets a different, body-mixed set; the strongest Mythics lead plot 0.
  const mythic = DINOS.filter((d) => d.rarity === 'mythic');
  for (let i = 0; i < PLOT_COUNT; i++) {
    const view = plotViews[i]!;
    view.setState({ index: i, ownerId: `p${i}`, ownerName: `Dwarf ${i + 1}`, ownerColor: 0x44aaff + i * 0x1100, reserved: false, owned, vault: 1000, furnace: new Map() });
    const picks: [string, number][] = [];
    for (let k = 0; k < PLOT_ROAM_MAX; k++) {
      const d = k < 3 ? mythic[(i * 3 + k) % mythic.length]! : DINOS[(i * 17 + k * 7) % DINOS.length]!;
      if (!picks.some((p) => p[0] === d.id)) picks.push([d.id, 1 + ((i + k) % 11)]);
    }
    view.dinos.setDinos(topDinos(picks), false);
  }
  const squads = new Squads();
  scene.add(squads.group);
  const mobs = new MobField(fx);
  scene.add(mobs.group);
  const dwarfs: { view: PlayerView; cx: number; cz: number; r: number; a: number; speed: number; id: string }[] = [];
  for (let i = 0; i < PLOT_COUNT; i++) {
    const lay = plotLayout(i);
    const len = Math.hypot(lay.x, lay.z) || 1;
    // A walkway in front of the plot, towards the volcano.
    const cx = lay.x - (lay.x / len) * 20;
    const cz = lay.z - (lay.z / len) * 20;
    const view = new PlayerView(`Dwarf ${i + 1}`, 0x44aaff + i * 0x1100, i !== 0);
    scene.add(view.root);
    dwarfs.push({ view, cx, cz, r: 5 + (i % 3) * 2, a: i, speed: 0.35 + (i % 4) * 0.08, id: `p${i}` });
  }
  const squadIds = DINOS.filter((d) => d.rarity === 'epic' || d.rarity === 'legendary').slice(0, 5).map((d) => d.id);
  for (let i = 0; i < 4; i++) {
    squads.setSquad(dwarfs[i]!.id, squadIds, (id) => 1 + (id.length % 8));
    squads.setVisible(dwarfs[i]!.id, true);
  }
  // Mobs: the mine spawns, drawn on the surface.
  const spawns = MOB_SPAWNS.filter((s) => s.region === 'volcano_mine').slice(0, 36);
  const mobIds: string[] = [];
  spawns.forEach((sp, i) => {
    const def = MOBS[sp.kind];
    const id = `m${i}`;
    mobs.setMob({ id, kind: sp.kind, region: 'volcano', buffer: new SnapshotBuffer(100), hp: def.hp, maxHp: def.hp, alive: true, target: '', species: '' });
    mobIds.push(id);
  });
  const pose = { x: 0, z: 0, rotY: 0 };
  const poseOf = (owner: string) => {
    const d = dwarfs.find((w) => w.id === owner);
    if (!d) return null;
    const p = d.view.root.position;
    pose.x = p.x;
    pose.z = p.z;
    pose.rotY = d.view.root.rotation.y;
    return pose;
  };
  let cam = 0;
  return {
    rigs: [],
    names: [],
    update: (dt, t, camera) => {
      for (const d of dwarfs) {
        d.a += dt * d.speed;
        const x = d.cx + Math.cos(d.a) * d.r;
        const z = d.cz + Math.sin(d.a) * d.r;
        d.view.setPose(x, 0, z, Math.atan2(-Math.sin(d.a), Math.cos(d.a)));
        d.view.update(dt, 4, false);
      }
      mobIds.forEach((id, i) => {
        const sp = spawns[i]!;
        const a = t * 0.4 + i * 1.3;
        mobs.setPose(id, -30 + (i % 9) * 7 + Math.cos(a) * 2.5, -30 + Math.floor(i / 9) * 7 + Math.sin(a) * 2.5, -a);
        void sp;
      });
      mobs.update(dt, performance.now(), t, false);
      squads.update(dt, t, poseOf);
      if (view === 'plot') {
        const l0 = plotLayout(0);
        const len = Math.hypot(l0.x, l0.z) || 1;
        camera.position.set(l0.x + (l0.x / len) * 16, 11, l0.z + (l0.z / len) * 16);
        camera.lookAt(l0.x - (l0.x / len) * 2, 1.5, l0.z - (l0.z / len) * 2);
        return;
      }
      cam += dt * 0.05;
      camera.position.set(Math.sin(cam) * 85, 38, Math.cos(cam) * 85);
      camera.lookAt(0, 2, 0);
    },
  };
}
