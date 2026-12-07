/**
 * APPROXIMATION (fights): a fight is resolved from damage per second, not simulated hit by hit.
 * The player swings their best weapon (pickaxe, War Hammer or Crossbow, damage from the real
 * weaponHitDamage) at its cooldown, and the squad adds its real squad damage once a second; the
 * total is scaled by FIGHT_EFFICIENCY for missed swings and chasing. Every engaged monster hits at
 * its damage / attackMs the whole time it is alive (no dodging, kiting, knockback, stun or bombs).
 * Monsters are killed most dangerous first. Health regenerates per the real rule (REGEN_PER_S of max
 * HP per second after REGEN_DELAY_MS without combat).
 */
import {
  SQUAD_ATTACK_MS,
  WEAPONS,
  maxHp,
  ownedWeapons,
  pickaxeDamage,
  squadDinoDamage,
  squadPower,
  weaponHitDamage,
  type MobDef,
} from '@qztycoon/shared';

/** Share of the ideal damage per second a player actually lands. */
export const FIGHT_EFFICIENCY = 0.8;
/** Seconds to close in on a fight, plus this much per extra monster. */
export const FIGHT_OVERHEAD_S = 1;
export const FIGHT_EXTRA_S = 0.3;
/** Never start a fight expected to cost more than this share of current HP. */
export const RISK = 0.7;

export interface CombatStats {
  /** Damage per second landed (player + squad, after FIGHT_EFFICIENCY). */
  dps: number;
  maxHp: number;
  squadPower: number;
}

export function combatStats(owned: readonly string[], squad: readonly string[], dinos: ReadonlyMap<string, number>): CombatStats {
  const sp = squadPower(squad, dinos);
  const pick = pickaxeDamage(owned);
  let weaponDps = 0;
  for (const w of ownedWeapons(owned)) {
    weaponDps = Math.max(weaponDps, weaponHitDamage(w, pick, sp) / (WEAPONS[w].cooldownMs / 1000));
  }
  let squadDps = 0;
  for (const id of squad) squadDps += squadDinoDamage(id, dinos.get(id) ?? 0);
  squadDps /= SQUAD_ATTACK_MS / 1000;
  return { dps: (weaponDps + squadDps) * FIGHT_EFFICIENCY, maxHp: maxHp(sp), squadPower: sp };
}

export function mobDps(def: MobDef): number {
  return def.damage / (def.attackMs / 1000);
}

export interface FightResult {
  /** Seconds the fight lasts (until all are dead, or until the knockout). */
  time: number;
  /** Damage taken. */
  damage: number;
  /** False when the player is knocked out first. */
  won: boolean;
  /** How many of the monsters died (in fight order: `order`). */
  killed: number;
  order: MobDef[];
}

/** All of `defs` engage at once; the player kills them one by one, most dangerous first. */
export function fight(defs: readonly MobDef[], stats: CombatStats, hpNow: number): FightResult {
  const order = [...defs].sort((a, b) => mobDps(b) / b.hp - mobDps(a) / a.hp);
  let alive = order.reduce((s, d) => s + mobDps(d), 0);
  let t = defs.length > 0 ? FIGHT_OVERHEAD_S + FIGHT_EXTRA_S * (defs.length - 1) : 0;
  let damage = 0;
  let killed = 0;
  for (const d of order) {
    const tk = d.hp / Math.max(1e-9, stats.dps);
    const inc = alive * tk;
    if (damage + inc >= hpNow) {
      const left = hpNow - damage;
      return { time: t + (alive > 0 ? left / alive : tk), damage: hpNow, won: false, killed, order };
    }
    damage += inc;
    t += tk;
    alive -= mobDps(d);
    killed += 1;
  }
  return { time: t, damage, won: true, killed, order };
}

/** Would a careful player start this fight with `hpNow` HP? */
export function safeFight(r: FightResult, hpNow: number): boolean {
  return r.won && r.damage <= RISK * hpNow;
}
