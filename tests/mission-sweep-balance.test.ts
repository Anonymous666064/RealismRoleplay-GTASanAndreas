import { expect, test } from 'vitest';
import { expectedRyderBalance } from './browser/missionBot';

test.each([[0, 0], [49, 49], [50, 0], [51, 1], [52, 0], [350, 298]])(
  'Ryder tutorial starting with $%i leaves $%i after the first haircut and meal',
  (start, balance) => {
    expect(expectedRyderBalance(start, 50, 2)).toBe(balance);
  },
);
