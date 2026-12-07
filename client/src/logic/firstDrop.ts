/**
 * "First ore of a new dropper": a dropper bought this session celebrates its first block once (sparkles and a
 * floating "+1 Copper!"). Droppers that were already there when you joined never celebrate.
 */
export class FirstDropTracker {
  private readonly fresh = new Set<string>();

  /** A dropper was just bought and built (its model popped in). */
  markFresh(id: string): void {
    this.fresh.add(id);
  }

  /** The dropper drops a block now. True exactly once per fresh dropper. */
  take(id: string): boolean {
    return this.fresh.delete(id);
  }

  /** The machine went away (Reforge, plot reset). */
  forget(id: string): void {
    this.fresh.delete(id);
  }

  clear(): void {
    this.fresh.clear();
  }

  get pending(): number {
    return this.fresh.size;
  }
}
