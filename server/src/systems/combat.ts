/**
 * Combat rules, free of Colyseus and of the clock (time and randomness are passed in):
 * who may hit whom, melee range, damage, regeneration, knockout loot and dino theft, vault theft,
 * plot borders and portals. The room only wires these to messages and state.
 */
import {
  ATTACK_COOLDOWN_MS,
  BUTTON_RANGE,
  DINO_MAX_LEVEL,
  MELEE_RANGE,
  PLAYER_RADIUS,
  PLOT_COUNT,
  PLOT_SLOTS,
  PORTAL_BY_ID,
  PORTAL_RANGE,
  REGEN_DELAY_MS,
  REGEN_PER_S,
  REGIONS,
  WEAPONS,
  VAULT_THEFT_COOLDOWN_MS,
  VAULT_THEFT_SHARE,
  dustPrice,
  hasBorders,
  isOnPlot,
  plotLocalToWorld,
  squadDinoDamage,
  type NoticeCode,
  type PortalDef,
  type RegionId,
  type WeaponId,
} from '@qztycoon/shared';
import { addTo, totalOf, type NumMap } from './economy.js';

/** Extra reach allowed for network lag and float32 positions. */
export const ATTACK_RANGE_SLACK = 0.5;
/** A swing may come this much sooner than ATTACK_COOLDOWN_MS (timer jitter). */
export const ATTACK_JITTER_MS = 50;
export const PORTAL_RANGE_SLACK = 0.75;

export interface Positioned {
  region: RegionId;
  x: number;
  z: number;
  ko: boolean;
}

// ---------------------------------------------------------------------------------------------
// Who can hit whom
// ---------------------------------------------------------------------------------------------

/** Index of the plot square (x, z) is standing in, or -1. */
export function plotAt(x: number, z: number): number {
  for (let i = 0; i < PLOT_COUNT; i++) if (isOnPlot(i, x, z)) return i;
  return -1;
}

export type PvpCheck = { ok: true } | { ok: false; code: 'attack_no_pvp' | 'attack_party' | 'ignore' };

/**
 * Player vs player: same region, both up, different players; PvP everywhere in a mine, and on the
 * surface only when both stand in the same plot square whose plot has no borders. Players in the
 * same (non-empty) party are never hittable.
 * `plotHasBorders(i)` tells whether plot i has bought borders.
 */
export function canHitPlayer(
  attacker: Positioned & { id: string; party?: string },
  victim: Positioned & { id: string; party?: string },
  plotHasBorders: (plot: number) => boolean,
): PvpCheck {
  if (attacker.id === victim.id || attacker.ko || victim.ko) return { ok: false, code: 'ignore' };
  if (attacker.region !== victim.region) return { ok: false, code: 'ignore' };
  // Party members never hurt each other (attacks, bombs and squad dinos all come through here).
  if (attacker.party && attacker.party === victim.party) return { ok: false, code: 'attack_party' };
  if (REGIONS[attacker.region].pvp) return { ok: true };
  const plot = plotAt(attacker.x, attacker.z);
  if (plot < 0 || plot !== plotAt(victim.x, victim.z) || plotHasBorders(plot)) return { ok: false, code: 'attack_no_pvp' };
  return { ok: true };
}

/** Mobs can be hit by anyone in their region while alive. */
export function canHitMob(attacker: Positioned, mob: { region: string; alive: boolean }): boolean {
  return !attacker.ko && mob.alive && attacker.region === mob.region;
}

export function inMeleeRange(dist: number, targetRadius: number): boolean {
  return dist <= MELEE_RANGE + targetRadius + ATTACK_RANGE_SLACK;
}
export const PLAYER_BODY_RADIUS = PLAYER_RADIUS;

export function attackReady(now: number, lastAttackAt: number, cooldownMs: number = ATTACK_COOLDOWN_MS): boolean {
  return now - lastAttackAt >= cooldownMs - ATTACK_JITTER_MS;
}

/** In reach of `weapon` (centre distance, target radius, lag slack). */
export function inWeaponRange(weapon: WeaponId, dist: number, targetRadius: number): boolean {
  return dist <= WEAPONS[weapon].range + targetRadius + ATTACK_RANGE_SLACK;
}

// ---------------------------------------------------------------------------------------------
// Damage and regeneration
// ---------------------------------------------------------------------------------------------

/** Applies damage to an hp value; returns the new hp (never below 0) and whether it just hit 0. */
export function applyDamage(hp: number, damage: number): { hp: number; killed: boolean } {
  const next = Math.max(0, hp - Math.max(0, damage));
  return { hp: next, killed: hp > 0 && next <= 0 };
}

/** Regeneration: after REGEN_DELAY_MS without combat, REGEN_PER_S of max HP per second. */
export function regenHp(hp: number, maxHp: number, lastCombatAt: number, now: number, dtSec: number): number {
  if (hp >= maxHp || now - lastCombatAt < REGEN_DELAY_MS) return hp;
  return Math.min(maxHp, hp + REGEN_PER_S * maxHp * dtSec);
}

/** Scales current hp when max HP changes so the fraction stays the same. */
export function scaleHp(hp: number, oldMax: number, newMax: number): number {
  if (oldMax <= 0) return newMax;
  return Math.min(newMax, Math.max(1, Math.round((hp / oldMax) * newMax)));
}

/** Total damage of one squad attack round. */
export function squadDamage(squad: readonly string[], dinos: NumMap): number {
  return squad.reduce((sum, id) => sum + squadDinoDamage(id, dinos.get(id) ?? 0), 0);
}

// ---------------------------------------------------------------------------------------------
// Knockout loot
// ---------------------------------------------------------------------------------------------

/**
 * Moves the victim's carried ore to the killer's backpack (up to `room` units; the rest is lost),
 * or just empties it when there is no killer player. Returns the total the victim had.
 */
export function transferOre(victim: NumMap, killer: NumMap | null, room: number): number {
  const total = totalOf(victim);
  let left = Math.max(0, room);
  const entries: [string, number][] = [];
  victim.forEach((v, k) => entries.push([k, v]));
  for (const [ore, n] of entries) {
    if (killer && left > 0) {
      const take = Math.min(n, left);
      addTo(killer, ore, take);
      left -= take;
    }
    victim.delete(ore);
  }
  return total;
}

export interface DinoTheft {
  id: string;
  copies: number;
  /** Copies that did not fit under DINO_MAX_LEVEL and became bone dust. */
  overflow: number;
  dust: number;
}

/**
 * Removes a random squad dino species from the victim (dinos and squad) and gives its copies to the
 * killer, capped at DINO_MAX_LEVEL; copies over the cap turn into dust at dustPrice each.
 * Returns null when the squad is empty.
 */
export function stealDino(victimDinos: NumMap, victimSquad: string[], killerDinos: NumMap, rand: () => number): DinoTheft | null {
  if (victimSquad.length === 0) return null;
  const idx = Math.min(victimSquad.length - 1, Math.floor(rand() * victimSquad.length));
  const id = victimSquad[idx]!;
  const copies = victimDinos.get(id) ?? 0;
  victimDinos.delete(id);
  victimSquad.splice(idx, 1);
  if (copies <= 0) return { id, copies: 0, overflow: 0, dust: 0 };
  const have = killerDinos.get(id) ?? 0;
  const fit = Math.max(0, Math.min(copies, DINO_MAX_LEVEL - have));
  if (fit > 0) addTo(killerDinos, id, fit);
  const overflow = copies - fit;
  return { id, copies, overflow, dust: overflow * dustPrice(id) };
}

// ---------------------------------------------------------------------------------------------
// Vault theft and plot borders
// ---------------------------------------------------------------------------------------------

export interface VaultStealInput {
  region: RegionId;
  ko: boolean;
  x: number;
  z: number;
  thiefPlot: number;
  plot: unknown;
  /** Does this plot have an owner (online or reserved)? */
  hasOwner: (plot: number) => boolean;
  owned: (plot: number) => Iterable<string>;
  vault: (plot: number) => number;
  lastStolenAt: (plot: number) => number;
  now: number;
}

export type VaultStealResult =
  | { ok: true; plot: number; amount: number }
  | { ok: false; code: NoticeCode | 'ignore' };

export function vaultStealAmount(vault: number): number {
  return Math.floor(VAULT_THEFT_SHARE * vault);
}

export function checkVaultSteal(i: VaultStealInput): VaultStealResult {
  const plot = i.plot;
  if (typeof plot !== 'number' || !Number.isInteger(plot) || plot < 0 || plot >= PLOT_COUNT) return { ok: false, code: 'ignore' };
  if (i.ko || i.region !== 'volcano' || i.thiefPlot === plot) return { ok: false, code: 'ignore' };
  const slot = PLOT_SLOTS.vault!;
  const w = plotLocalToWorld(plot, slot.x, slot.z);
  if (Math.hypot(i.x - w.x, i.z - w.z) > BUTTON_RANGE) return { ok: false, code: 'vault_steal_too_far' };
  if (!i.hasOwner(plot)) return { ok: false, code: 'ignore' };
  if (hasBorders(i.owned(plot))) return { ok: false, code: 'vault_steal_protected' };
  const last = i.lastStolenAt(plot);
  if (last > 0 && i.now - last < VAULT_THEFT_COOLDOWN_MS) return { ok: false, code: 'vault_steal_cooldown' };
  const amount = vaultStealAmount(i.vault(plot));
  if (amount <= 0) return { ok: false, code: 'vault_empty' };
  return { ok: true, plot, amount };
}

/** True when a non-owner may not stand at (x, z): the plot there has borders and is not theirs. */
export function borderBlocks(x: number, z: number, ownPlot: number, plotHasBorders: (plot: number) => boolean): boolean {
  const plot = plotAt(x, z);
  return plot >= 0 && plot !== ownPlot && plotHasBorders(plot);
}

// ---------------------------------------------------------------------------------------------
// Portals
// ---------------------------------------------------------------------------------------------

export type PortalResult = { ok: true; portal: PortalDef } | { ok: false; code: NoticeCode | 'ignore' };

export function checkPortal(p: Positioned, id: unknown): PortalResult {
  if (typeof id !== 'string' || p.ko) return { ok: false, code: 'ignore' };
  const portal = PORTAL_BY_ID.get(id);
  if (!portal || portal.region !== p.region) return { ok: false, code: 'ignore' };
  if (Math.hypot(p.x - portal.x, p.z - portal.z) > PORTAL_RANGE + PORTAL_RANGE_SLACK) return { ok: false, code: 'portal_too_far' };
  return { ok: true, portal };
}
