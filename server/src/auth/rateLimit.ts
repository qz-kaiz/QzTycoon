/** Failure counter keyed by IP or name: too many failures in a window locks the key for a while. */
import { AUTH_FAILURE_WINDOW_MS, AUTH_LOCK_MS, AUTH_MAX_FAILURES } from '@qztycoon/shared';

interface Entry {
  failures: number[];
  lockedUntil: number;
}

export class FailureLimiter {
  private entries = new Map<string, Entry>();

  constructor(
    private readonly maxFailures = AUTH_MAX_FAILURES,
    private readonly windowMs = AUTH_FAILURE_WINDOW_MS,
    private readonly lockMs = AUTH_LOCK_MS,
  ) {}

  /** Milliseconds until the key may try again, or 0 if it may try now. */
  retryAfter(key: string, now = Date.now()): number {
    const e = this.entries.get(key);
    if (!e) return 0;
    return Math.max(0, e.lockedUntil - now);
  }

  fail(key: string, now = Date.now()): void {
    const e = this.entries.get(key) ?? { failures: [], lockedUntil: 0 };
    e.failures = e.failures.filter((t) => now - t < this.windowMs);
    e.failures.push(now);
    if (e.failures.length >= this.maxFailures) {
      e.lockedUntil = now + this.lockMs;
      e.failures = [];
    }
    this.entries.set(key, e);
    if (this.entries.size > 50_000) this.prune(now);
  }

  reset(key: string): void {
    this.entries.delete(key);
  }

  private prune(now: number): void {
    for (const [k, e] of this.entries) {
      if (e.lockedUntil < now && e.failures.every((t) => now - t >= this.windowMs)) this.entries.delete(k);
    }
  }
}

/** Sliding-window request counter (e.g. name-availability checks, sign-ups per IP). */
export class WindowLimiter {
  private hits = new Map<string, number[]>();
  constructor(
    private readonly max: number,
    private readonly windowMs: number,
  ) {}

  /** Records a hit; returns ms to wait if over the limit, else 0. */
  hit(key: string, now = Date.now()): number {
    const list = (this.hits.get(key) ?? []).filter((t) => now - t < this.windowMs);
    if (list.length >= this.max) {
      this.hits.set(key, list);
      return this.windowMs - (now - list[0]!);
    }
    list.push(now);
    this.hits.set(key, list);
    if (this.hits.size > 50_000) {
      for (const [k, l] of this.hits) if (l.every((t) => now - t >= this.windowMs)) this.hits.delete(k);
    }
    return 0;
  }
}
