import { epley } from './one-rep-max';

describe('epley', () => {
  it('estimates the weight of a single repetition, from 1 to 15', () => {
    expect(epley(60, 10)).toBeCloseTo(80, 10);
    expect(epley(90, 1)).toBeCloseTo(93, 10);
    expect(epley(60, 15)).toBeCloseTo(90, 10);
  });

  it('is null outside 1 to 15, where the formula does not hold', () => {
    expect(epley(60, 16)).toBeNull();
    expect(epley(60, 0)).toBeNull();
  });

  it('is 0, not null, without added weight', () => {
    expect(epley(0, 8)).toBe(0);
  });
});
