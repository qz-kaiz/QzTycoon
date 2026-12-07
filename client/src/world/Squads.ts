import * as THREE from 'three';
import { DINO_BY_ID, dinoLevel } from '@qztycoon/shared';
import { DinoRig } from '../entities/dino/DinoModel';
import { formationOffset } from '../logic/combat';
import { lod, lodD2 } from '../logic/lod';

export interface OwnerPose {
  x: number;
  z: number;
  rotY: number;
}

const FOLLOW_MAX_SPEED = 13;
const TELEPORT_DIST = 24;
const LUNGE_S = 0.7;
const WIGGLE_S = 0.45;
const CELEBRATE_S = 1.1;

class Member {
  x = NaN;
  z = NaN;
  heading = 0;
  phase = 0;
  walk = 0;
  lungeT = 0;
  lungeX = 0;
  lungeZ = 0;
  wiggleT = 0;
  hopT = 0;
  constructor(
    readonly id: string,
    readonly rig: DinoRig,
    public copies: number,
  ) {}
}

interface Entry {
  members: Member[];
  visible: boolean;
}

interface Runaway {
  rig: DinoRig;
  x: number;
  z: number;
  dx: number;
  dz: number;
  t: number;
  done(x: number, z: number): void;
}

const _off = { x: 0, z: 0 };

/**
 * Squad dinos that follow their owner in a loose arc, lunge at whatever the owner is fighting and
 * hop happily after a kill. Purely cosmetic: the server decides damage. Works for the local player
 * and everyone else (owner id = session id).
 */
export class Squads {
  readonly group = new THREE.Group();
  private readonly entries = new Map<string, Entry>();
  private readonly runaways: Runaway[] = [];

  /** Make `owner`'s squad exactly `ids` (levels from `copies`). */
  setSquad(owner: string, ids: readonly string[], copies: (id: string) => number): void {
    let e = this.entries.get(owner);
    if (!e) {
      e = { members: [], visible: false };
      this.entries.set(owner, e);
    }
    const keep: Member[] = [];
    for (const m of e.members) {
      if (ids.includes(m.id)) keep.push(m);
      else m.rig.dispose();
    }
    for (const id of ids) {
      const level = dinoLevel(copies(id));
      const cur = keep.find((m) => m.id === id);
      if (cur) {
        if (dinoLevel(cur.copies) !== level) cur.rig.setLevel(level);
        cur.copies = copies(id);
        continue;
      }
      const def = DINO_BY_ID.get(id);
      if (!def) continue;
      const rig = new DinoRig(def, level);
      rig.root.visible = e.visible;
      this.group.add(rig.root);
      keep.push(new Member(id, rig, copies(id)));
    }
    // Keep squad order stable (matches the list the server sent).
    keep.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
    e.members = keep;
  }

  removeOwner(owner: string): void {
    const e = this.entries.get(owner);
    if (!e) return;
    for (const m of e.members) m.rig.dispose();
    this.entries.delete(owner);
  }

  /** Show or hide an owner's squad (hidden when the owner is elsewhere or the squad is idle on the surface). */
  setVisible(owner: string, v: boolean): void {
    const e = this.entries.get(owner);
    if (!e || e.visible === v) return;
    e.visible = v;
    for (const m of e.members) {
      m.rig.root.visible = v;
      // Snap to the owner's side the next time they show, instead of running from the old spot.
      if (v) m.x = NaN;
    }
  }

  /** `dino` lunges at a target point; the others wiggle. */
  lunge(owner: string, dino: string | undefined, tx: number, tz: number): void {
    const e = this.entries.get(owner);
    if (!e) return;
    for (const m of e.members) {
      if (m.id === dino) {
        m.lungeT = LUNGE_S;
        m.lungeX = tx;
        m.lungeZ = tz;
      } else m.wiggleT = WIGGLE_S;
    }
  }

  /** Happy hops after a kill. */
  celebrate(owner: string): void {
    const e = this.entries.get(owner);
    if (!e) return;
    for (const m of e.members) m.hopT = CELEBRATE_S + Math.random() * 0.3;
  }

  /** World position of one squad member (for effects), or null. */
  memberPosition(owner: string, id: string, out: THREE.Vector3): THREE.Vector3 | null {
    const m = this.entries.get(owner)?.members.find((x) => x.id === id);
    if (!m || Number.isNaN(m.x)) return null;
    return out.set(m.x, 0.6, m.z);
  }

  count(owner: string): number {
    return this.entries.get(owner)?.members.length ?? 0;
  }

  /** A stolen dino bolts away from (x, z) along (dx, dz), then `done` fires where it vanished. */
  runAway(id: string, copies: number, x: number, z: number, dx: number, dz: number, done: (x: number, z: number) => void): void {
    const def = DINO_BY_ID.get(id);
    if (!def) {
      done(x, z);
      return;
    }
    const rig = new DinoRig(def, dinoLevel(copies));
    rig.root.position.set(x, 0, z);
    rig.root.rotation.y = Math.atan2(dx, dz);
    this.group.add(rig.root);
    const len = Math.hypot(dx, dz) || 1;
    this.runaways.push({ rig, x, z, dx: dx / len, dz: dz / len, t: 0, done });
  }

  /** `poseOf(owner)` returns the owner's current pose, or null when they are not around. */
  update(dt: number, time: number, poseOf: (owner: string) => OwnerPose | null): void {
    for (let i = this.runaways.length - 1; i >= 0; i--) {
      const r = this.runaways[i]!;
      r.t += dt;
      r.x += r.dx * 11 * dt;
      r.z += r.dz * 11 * dt;
      r.rig.root.position.set(r.x, 0, r.z);
      r.rig.pose({ walk: 1, phase: r.t * 22, time, look: 0, hop: 0 });
      if (r.t > 1.1) {
        r.done(r.x, r.z);
        r.rig.dispose();
        this.runaways.splice(i, 1);
      }
    }
    for (const [owner, e] of this.entries) {
      if (!e.visible) continue;
      const pose = poseOf(owner);
      if (!pose) {
        for (const m of e.members) m.rig.root.visible = false;
        continue;
      }
      const n = e.members.length;
      const c = Math.cos(pose.rotY);
      const s = Math.sin(pose.rotY);
      for (let i = 0; i < n; i++) {
        const m = e.members[i]!;
        m.rig.root.visible = true;
        formationOffset(i, n, _off);
        const wx = pose.x + _off.x * c + _off.z * s;
        const wz = pose.z - _off.x * s + _off.z * c;
        if (Number.isNaN(m.x) || Math.hypot(wx - m.x, wz - m.z) > TELEPORT_DIST) {
          m.x = wx;
          m.z = wz;
          m.heading = pose.rotY;
        }
        const dx = wx - m.x;
        const dz = wz - m.z;
        const dist = Math.hypot(dx, dz);
        const speed = dist > 0.25 ? Math.min(FOLLOW_MAX_SPEED, dist * 3.5 + 1) : 0;
        let moveX = 0;
        let moveZ = 0;
        if (speed > 0) {
          const step = Math.min(dist, speed * dt);
          moveX = (dx / dist) * step;
          moveZ = (dz / dist) * step;
        }
        m.x += moveX;
        m.z += moveZ;
        const actual = dt > 0 ? Math.hypot(moveX, moveZ) / dt : 0;
        let px = m.x;
        let pz = m.z;
        let hop = 0;
        let faceX = moveX;
        let faceZ = moveZ;
        let walk = Math.min(1, actual / 5);
        if (m.lungeT > 0) {
          m.lungeT = Math.max(0, m.lungeT - dt);
          const k = 1 - m.lungeT / LUNGE_S;
          // Dash out fast, bite, and come back.
          const b = k < 0.4 ? k / 0.4 : 1 - (k - 0.4) / 0.6;
          const tx = m.lungeX;
          const tz = m.lungeZ;
          const len = Math.hypot(tx - m.x, tz - m.z) || 1;
          const reach = Math.max(0, len - 1.2);
          px = m.x + ((tx - m.x) / len) * reach * b;
          pz = m.z + ((tz - m.z) / len) * reach * b;
          faceX = tx - m.x;
          faceZ = tz - m.z;
          hop = Math.sin(Math.min(1, k * 2.2) * Math.PI) * 0.45;
          walk = 1;
        } else if (m.wiggleT > 0) {
          m.wiggleT = Math.max(0, m.wiggleT - dt);
          hop = Math.abs(Math.sin((1 - m.wiggleT / WIGGLE_S) * Math.PI * 2)) * 0.22;
        }
        if (m.hopT > 0) {
          m.hopT = Math.max(0, m.hopT - dt);
          hop = Math.max(hop, Math.abs(Math.sin(m.hopT * 11)) * 0.7);
        }
        if (Math.abs(faceX) + Math.abs(faceZ) > 1e-4) {
          const want = Math.atan2(faceX, faceZ);
          let d = want - m.heading;
          d = Math.atan2(Math.sin(d), Math.cos(d));
          m.heading += d * (1 - Math.exp(-dt * 12));
        } else {
          let d = pose.rotY - m.heading;
          d = Math.atan2(Math.sin(d), Math.cos(d));
          m.heading += d * (1 - Math.exp(-dt * 4));
        }
        m.walk += (walk - m.walk) * (1 - Math.exp(-dt * 12));
        m.phase += (actual + (m.lungeT > 0 ? 6 : 0)) * dt * 1.8;
        m.rig.root.position.set(px, 0, pz);
        m.rig.root.rotation.y = m.heading;
        m.rig.lod(lodD2(m.x, m.z), lod.dinoDist);
        m.rig.pose({ walk: m.walk, phase: m.phase, time: time + i, look: 0, hop });
      }
    }
  }

  clear(): void {
    for (const r of this.runaways) r.rig.dispose();
    this.runaways.length = 0;
    for (const owner of [...this.entries.keys()]) this.removeOwner(owner);
  }

  dispose(): void {
    this.clear();
    this.group.removeFromParent();
  }
}
