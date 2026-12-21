import { bestSet, TrainingSet, volumeKg, workingSets } from './sets';

const set = (values: Partial<TrainingSet>): TrainingSet => ({
  setType: 'normal', weightKg: null, reps: null, durationS: null, distanceM: null, ...values,
});
const lift = (weightKg: number, reps: number) => set({ weightKg, reps });
const warmup = (weightKg: number, reps: number) => set({ setType: 'warmup', weightKg, reps });

describe('workingSets', () => {
  it('leaves out only the warm-ups', () => {
    const others = [lift(60, 5), set({ setType: 'dropset' }), set({ setType: 'failure' })];
    expect(workingSets([warmup(40, 10), ...others])).toEqual(others);
  });
});

describe('bestSet', () => {
  it('is the one with the highest weight × repetitions, not the heaviest', () => {
    expect(bestSet([lift(45, 6), lift(40, 9)])).toEqual(lift(40, 9));
  });

  it('is the heaviest when weight × repetitions is the same', () => {
    expect(bestSet([lift(40, 9), lift(45, 8)])).toEqual(lift(45, 8));
  });

  it('is never a warm-up', () => {
    expect(bestSet([warmup(100, 10), lift(40, 9)])).toEqual(lift(40, 9));
    expect(bestSet([warmup(100, 10)])).toBeNull();
  });

  it('is the one with most repetitions without weight, and then the longest', () => {
    expect(bestSet([set({ reps: 12, durationS: 90 }), set({ reps: 15 })])).toEqual(set({ reps: 15 }));
    const longer = set({ reps: 15, durationS: 40 });
    expect(bestSet([set({ reps: 15, durationS: 30 }), longer])).toEqual(longer);
  });

  it('is the longest with only time', () => {
    expect(bestSet([set({ durationS: 30 }), set({ durationS: 45 })])).toEqual(set({ durationS: 45 }));
  });

  it('is the first of two equal sets', () => {
    const first = lift(40, 9);
    expect(bestSet([first, lift(40, 9)])).toBe(first);
  });

  it('is null without sets', () => {
    expect(bestSet([])).toBeNull();
  });
});

describe('volumeKg', () => {
  it('adds weight × repetitions of every set, warm-ups included', () => {
    expect(volumeKg([warmup(40, 10), lift(60, 5)])).toBe(700);
  });

  it('adds nothing for a set without weight or without repetitions', () => {
    expect(volumeKg([lift(60, 5), set({ reps: 12 }), set({ weightKg: 20 })])).toBe(300);
  });

  it('is null when no set has both, and 0 when the weight is 0', () => {
    expect(volumeKg([set({ reps: 12 }), set({ weightKg: 20 })])).toBeNull();
    expect(volumeKg([])).toBeNull();
    expect(volumeKg([lift(0, 12)])).toBe(0);
  });
});
