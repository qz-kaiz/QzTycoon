/** Exponential backoff delay in ms for the given zero-based attempt, capped. */
export function backoffMs(attempt: number, baseMs = 1000, capMs = 10000): number {
  return Math.min(capMs, baseMs * 2 ** attempt);
}
