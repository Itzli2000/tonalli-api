import { muscleGroup, setShares } from './muscle-groups';

describe('muscleGroup', () => {
  // The 20 names of `MuscleGroup` in Hevy's OpenAPI, read on 2026-12-21.
  it.each([
    ['quadriceps', 'legs'], ['hamstrings', 'legs'], ['glutes', 'legs'], ['calves', 'legs'],
    ['abductors', 'legs'], ['adductors', 'legs'],
    ['lats', 'back'], ['upper_back', 'back'], ['lower_back', 'back'], ['traps', 'back'],
    ['chest', 'chest'], ['shoulders', 'shoulders'],
    ['biceps', 'arms'], ['triceps', 'arms'], ['forearms', 'arms'],
    ['abdominals', 'core'],
    ['cardio', 'other'], ['neck', 'other'], ['full_body', 'other'], ['other', 'other'],
  ])('puts %s in %s', (muscle, group) => {
    expect(muscleGroup(muscle)).toBe(group);
  });

  it('puts a name it does not know in other', () => {
    expect(muscleGroup('made_up_muscle')).toBe('other');
  });
});

describe('setShares', () => {
  const shares = (primary: string, secondary: string[]) => Object.fromEntries(setShares(primary, secondary));

  it('counts a set once when the secondary muscles are in the group of the primary', () => {
    expect(shares('quadriceps', ['glutes', 'hamstrings'])).toEqual({ legs: 1 });
  });

  it('gives half a set to another group, also when two of its muscles work', () => {
    expect(shares('chest', ['triceps', 'biceps'])).toEqual({ chest: 1, arms: 0.5 });
  });

  it('does not lose a muscle outside the six groups', () => {
    expect(shares('full_body', [])).toEqual({ other: 1 });
    expect(shares('chest', ['made_up_muscle'])).toEqual({ chest: 1, other: 0.5 });
  });
});
