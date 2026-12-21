import { epley } from './one-rep-max';

describe('epley', () => {
  it('estimates the weight of a single repetition, from 1 to 10', () => {
    expect(epley(60, 10)).toBeCloseTo(80, 10);
    expect(epley(90, 1)).toBeCloseTo(93, 10);
  });

  it('is null outside 1 to 10, where the formula does not hold', () => {
    expect(epley(60, 11)).toBeNull();
    expect(epley(60, 0)).toBeNull();
  });

  it('is 0, not null, without added weight', () => {
    expect(epley(0, 8)).toBe(0);
  });
});
