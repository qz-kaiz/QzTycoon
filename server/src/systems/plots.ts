/**
 * Plot ownership rules, kept free of Colyseus so they are easy to test.
 * One plot per player. A plot whose owner disconnects is held for them for PLOT_RESERVE_MS.
 */
import {
  BUTTON_RANGE,
  PLOT_COUNT,
  PLOT_RESERVE_MS,
  isPlotIndex,
  plotLayout,
  type NoticeCode,
} from '@qztycoon/shared';

export interface PlotSlot {
  ownerId: string;
  ownerName: string;
  ownerColor: number;
  reserved: boolean;
}

export interface Claimant {
  sessionId: string;
  accountId: string;
  name: string;
  color: number;
  plot: number;
  x: number;
  z: number;
}

interface Reservation {
  accountId: string;
  until: number;
}

export type ClaimResult = { ok: true; plot: number } | { ok: false; code: NoticeCode };

export class PlotRegistry {
  private reservations = new Map<number, Reservation>();

  constructor(readonly slots: PlotSlot[]) {
    if (slots.length !== PLOT_COUNT) throw new Error(`expected ${PLOT_COUNT} plot slots`);
  }

  claim(p: Claimant, rawIndex: unknown): ClaimResult {
    if (!isPlotIndex(rawIndex)) return { ok: false, code: 'plot_invalid' };
    const index = rawIndex;
    if (p.plot >= 0) return { ok: false, code: 'plot_already_own' };
    const slot = this.slots[index]!;
    if (slot.ownerId || slot.reserved) return { ok: false, code: 'plot_taken' };
    const layout = plotLayout(index);
    if (Math.hypot(p.x - layout.x, p.z - layout.z) > BUTTON_RANGE) return { ok: false, code: 'plot_too_far' };
    this.assign(index, p);
    return { ok: true, plot: index };
  }

  /** Owner left: hold the plot for their account. Returns the plot index, or -1. */
  release(p: Pick<Claimant, 'sessionId' | 'accountId'>, now: number): number {
    const index = this.slots.findIndex((s) => s.ownerId === p.sessionId);
    if (index < 0) return -1;
    const slot = this.slots[index]!;
    slot.ownerId = '';
    slot.reserved = true;
    this.reservations.set(index, { accountId: p.accountId, until: now + PLOT_RESERVE_MS });
    return index;
  }

  /** A joining player gets back a plot held for their account. Returns the plot index, or -1. */
  restore(p: Claimant): number {
    for (const [index, r] of this.reservations) {
      if (r.accountId !== p.accountId) continue;
      this.reservations.delete(index);
      this.assign(index, p);
      return index;
    }
    return -1;
  }

  /** Account a plot is being held for, if any. */
  reservedFor(index: number): string | undefined {
    return this.reservations.get(index)?.accountId;
  }

  /**
   * Gives `p` a free plot without a position check (progress restore): `preferred` if it is free,
   * else the first free one. Returns the plot index, or -1 if every plot is taken.
   */
  autoAssign(p: Claimant, preferred: number): number {
    const free = (i: number) => !this.slots[i]!.ownerId && !this.slots[i]!.reserved;
    let index = isPlotIndex(preferred) && free(preferred) ? preferred : -1;
    if (index < 0) index = this.slots.findIndex((_, i) => free(i));
    if (index < 0) return -1;
    this.assign(index, p);
    return index;
  }

  /**
   * Free plots whose reservation ran out. Returns the freed indices. `beforeFree` runs for each one
   * while the slot still holds its owner's data, so callers can save it first.
   */
  expire(now: number, beforeFree?: (index: number, accountId: string) => void): number[] {
    const freed: number[] = [];
    for (const [index, r] of [...this.reservations]) {
      if (r.until > now) continue;
      beforeFree?.(index, r.accountId);
      this.reservations.delete(index);
      const slot = this.slots[index]!;
      slot.reserved = false;
      slot.ownerName = '';
      slot.ownerColor = 0;
      freed.push(index);
    }
    return freed;
  }

  private assign(index: number, p: Claimant): void {
    const slot = this.slots[index]!;
    slot.ownerId = p.sessionId;
    slot.ownerName = p.name;
    slot.ownerColor = p.color;
    slot.reserved = false;
  }
}
