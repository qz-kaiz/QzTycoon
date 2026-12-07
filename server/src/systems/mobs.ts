/**
 * Mob AI: idle wander, aggro, chase, melee attacks, leash and respawn. Pure over a `Mob` record
 * (the room mirrors it into schema state) with time and randomness passed in.
 */
import {
  MOBS,
  PLAYER_RADIUS,
  collideRegion,
  rollWildSpecies,
  wildDinoDef,
  type IslandId,
  type MobDef,
  type MobSpawn,
  type RegionId,
  type WildSpawn,
} from '@qztycoon/shared';

export interface Mob {
  id: string;
  def: MobDef;
  region: RegionId;
  homeX: number;
  homeZ: number;
  x: number;
  z: number;
  rotY: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  /** Session id of the chased player, or ''. */
  target: string;
  respawnAt: number;
  nextAttackAt: number;
  returning: boolean;
  wanderX: number;
  wanderZ: number;
  nextWanderAt: number;
  /** Wild dinos: the species (dino id); '' for monsters. */
  species: string;
  /** Island of a wild dino (its stats scale with it). */
  island: IslandId;
  /** Wild dinos: damage dealt per player id since the dino last healed or respawned. */
  damageBy: Map<string, number>;
}

export interface MobTarget {
  id: string;
  region: RegionId;
  x: number;
  z: number;
  ko: boolean;
}

export function createMob(spawn: MobSpawn): Mob {
  const def = MOBS[spawn.kind];
  return {
    id: spawn.id, def, region: spawn.region, homeX: spawn.x, homeZ: spawn.z, x: spawn.x, z: spawn.z, rotY: 0,
    hp: def.hp, maxHp: def.hp, alive: true, target: '', respawnAt: 0, nextAttackAt: 0, returning: false,
    wanderX: spawn.x, wanderZ: spawn.z, nextWanderAt: 0, species: '', island: 'volcano', damageBy: new Map(),
  };
}

/** A wild dino at `spawn` with a species rolled from its island's pool. */
export function createWildMob(spawn: WildSpawn, rand: () => number): Mob {
  const species = rollWildSpecies(spawn.island, rand);
  const def = wildDinoDef(species, spawn.island);
  return {
    ...createMob({ id: spawn.id, kind: 'wild_dino', region: spawn.region, x: spawn.x, z: spawn.z }),
    def, hp: def.hp, maxHp: def.hp, species, island: spawn.island,
  };
}

export const isWild = (m: Mob): boolean => m.def.kind === 'wild_dino';

/** Same spot, new random species, full health. */
function rerollWild(m: Mob, rand: () => number): void {
  m.species = rollWildSpecies(m.island, rand);
  m.def = wildDinoDef(m.species, m.island);
  m.maxHp = m.def.hp;
}


export type MobEvent =
  | { kind: 'attack'; mob: string; target: string; damage: number }
  | { kind: 'respawned'; mob: string };

const NO_EVENTS: readonly MobEvent[] = Object.freeze([]) as readonly MobEvent[];
const round2 = (n: number) => Math.round(n * 100) / 100;
const RETURN_SPEED_FACTOR = 1.5;
const HOME_EPSILON = 0.4;

function moveToward(m: Mob, tx: number, tz: number, speed: number, dt: number, stopDist: number): void {
  const dx = tx - m.x;
  const dz = tz - m.z;
  const d = Math.hypot(dx, dz);
  if (d < 1e-6) return;
  m.rotY = Math.atan2(dx, dz);
  if (d <= stopDist) return;
  const step = Math.min(speed * dt, d - stopDist);
  const c = collideRegion(m.region, m.x + (dx / d) * step, m.z + (dz / d) * step);
  m.x = round2(c.x);
  m.z = round2(c.z);
}

/** Damages a mob. Returns true when this killed it. A hit on an idle mob makes it chase the attacker. */
export function damageMob(m: Mob, damage: number, attackerId: string, now: number): boolean {
  if (!m.alive) return false;
  const dealt = Math.min(damage, m.hp);
  if (isWild(m) && dealt > 0) m.damageBy.set(attackerId, (m.damageBy.get(attackerId) ?? 0) + dealt);
  m.hp = Math.max(0, m.hp - damage);
  if (m.hp <= 0) {
    m.alive = false;
    m.target = '';
    m.returning = false;
    m.respawnAt = now + m.def.respawnMs;
    return true;
  }
  if (!m.target && !m.returning) m.target = attackerId;
  // A wild dino walking home turns around and fights whoever hits it.
  else if (m.returning && m.def.passive) {
    m.returning = false;
    m.target = attackerId;
  }
  return false;
}

/**
 * War Hammer: pushes a non-boss mob `distance` blocks straight away from (ax, az) (through the
 * region's walls) and delays its next attack until `stunMs` from now. Bosses are never moved.
 */
export function knockBackMob(m: Mob, ax: number, az: number, distance: number, stunMs: number, now: number): boolean {
  if (!m.alive || m.def.boss) return false;
  if (distance > 0) {
    let dx = m.x - ax;
    let dz = m.z - az;
    let d = Math.hypot(dx, dz);
    if (d < 1e-6) {
      dx = 1;
      dz = 0;
      d = 1;
    }
    const c = collideRegion(m.region, m.x + (dx / d) * distance, m.z + (dz / d) * distance);
    m.x = round2(c.x);
    m.z = round2(c.z);
  }
  if (stunMs > 0) m.nextAttackAt = Math.max(m.nextAttackAt, now + stunMs);
  return true;
}

/** Highest damager of a wild dino that is still a valid target (up, same region, within its leash of home). */
function nextDamager(m: Mob, players: readonly MobTarget[]): MobTarget | undefined {
  let best: MobTarget | undefined;
  let bestDamage = 0;
  for (const p of players) {
    const dmg = m.damageBy.get(p.id) ?? 0;
    if (dmg <= 0 || p.ko || p.region !== m.region) continue;
    if (Math.hypot(p.x - m.homeX, p.z - m.homeZ) > m.def.leashRange) continue;
    if (dmg > bestDamage) {
      best = p;
      bestDamage = dmg;
    }
  }
  return best;
}

/** Advances one mob by `dt` seconds. `players` are everyone who could be a target. */
export function tickMob(m: Mob, players: readonly MobTarget[], now: number, dt: number, rand: () => number): readonly MobEvent[] {
  let events: readonly MobEvent[] = NO_EVENTS;
  if (!m.alive) {
    if (m.respawnAt > 0 && now >= m.respawnAt) {
      if (isWild(m)) rerollWild(m, rand);
      m.alive = true;
      m.hp = m.maxHp;
      m.damageBy.clear();
      m.x = m.homeX;
      m.z = m.homeZ;
      m.target = '';
      m.returning = false;
      m.respawnAt = 0;
      events = [{ kind: 'respawned', mob: m.id }];
    }
    return events;
  }
  const def = m.def;

  // Heading home: ignore players until there.
  if (m.returning) {
    m.target = '';
    moveToward(m, m.homeX, m.homeZ, def.speed * RETURN_SPEED_FACTOR, dt, 0);
    if (Math.hypot(m.x - m.homeX, m.z - m.homeZ) <= HOME_EPSILON) {
      m.x = m.homeX;
      m.z = m.homeZ;
      m.hp = m.maxHp;
      m.damageBy.clear();
      m.returning = false;
    }
    return events;
  }

  // Keep the current target while it stays valid, else look for the nearest valid player in aggro range.
  let target: MobTarget | undefined;
  if (m.target) {
    for (const p of players) {
      if (p.id === m.target && !p.ko && p.region === m.region) {
        target = p;
        break;
      }
    }
  }
  if (!target) {
    m.target = '';
    // Passive mobs (wild dinos) never pick a fight; one that lost its attacker switches to the next damager, else heals at home.
    if (def.passive) {
      target = nextDamager(m, players);
      if (target) m.target = target.id;
      else if (m.hp < m.maxHp) m.returning = true;
    } else {
      let best = Infinity;
      for (const p of players) {
        if (p.ko || p.region !== m.region) continue;
        const d = Math.hypot(p.x - m.x, p.z - m.z);
        if (d <= def.aggroRange && d < best) {
          best = d;
          target = p;
        }
      }
      if (target) m.target = target.id;
    }
  }

  // Too far from home: give up and walk back.
  if (Math.hypot(m.x - m.homeX, m.z - m.homeZ) > def.leashRange) {
    m.target = '';
    m.returning = true;
    return events;
  }

  if (target) {
    const d = Math.hypot(target.x - m.x, target.z - m.z);
    if (d > def.reach * 0.8) moveToward(m, target.x, target.z, def.speed, dt, def.reach * 0.8);
    else m.rotY = Math.atan2(target.x - m.x, target.z - m.z);
    if (d <= def.reach + PLAYER_RADIUS && now >= m.nextAttackAt) {
      m.nextAttackAt = now + def.attackMs;
      events = [{ kind: 'attack', mob: m.id, target: target.id, damage: def.damage }];
    }
    return events;
  }

  // Idle: wander a little around home.
  if (now >= m.nextWanderAt) {
    m.nextWanderAt = now + 3000 + rand() * 3000;
    const a = rand() * Math.PI * 2;
    const r = rand() * def.wanderRadius;
    m.wanderX = m.homeX + Math.cos(a) * r;
    m.wanderZ = m.homeZ + Math.sin(a) * r;
  }
  if (Math.hypot(m.wanderX - m.x, m.wanderZ - m.z) > 0.2) moveToward(m, m.wanderX, m.wanderZ, def.speed * 0.4, dt, 0);
  return events;
}
