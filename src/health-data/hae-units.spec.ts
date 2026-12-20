import { normalizeActivityType, toKcal } from './hae-units';

describe('toKcal', () => {
  it('keeps kcal, converts kJ, and refuses anything else', () => {
    expect(toKcal(10, 'kcal')).toBe(10);
    expect(toKcal(4184, 'kJ')).toBeCloseTo(1000, 6);
    expect(toKcal(1, 'Cal/s')).toBeNull();
  });
});

describe('normalizeActivityType', () => {
  it("names strength like Hevy does, from Health Auto Export's and the XML's spelling", () => {
    expect(normalizeActivityType('traditional_strength_training')).toBe('strength');
    expect(normalizeActivityType('HKWorkoutActivityTypeTraditionalStrengthTraining')).toBe('strength');
    expect(normalizeActivityType('functional_strength_training')).toBe('strength');
  });

  it('keeps every other type in snake_case', () => {
    expect(normalizeActivityType('cardio_dance')).toBe('cardio_dance');
    expect(normalizeActivityType('HKWorkoutActivityTypeCardioDance')).toBe('cardio_dance');
    expect(normalizeActivityType('HKWorkoutActivityTypeStairClimbing')).toBe('stair_climbing');
    expect(normalizeActivityType('walking')).toBe('walking');
  });
});
