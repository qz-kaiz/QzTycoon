import { expect, it } from 'vitest';
import { backoffMs } from './backoff';

it('grows exponentially and caps', () => {
  expect(backoffMs(0)).toBe(1000);
  expect(backoffMs(1)).toBe(2000);
  expect(backoffMs(2)).toBe(4000);
  expect(backoffMs(10)).toBe(10000);
});
