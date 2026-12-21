import { activityKind } from './activity-kind';

describe('activityKind', () => {
  it('knows strength', () => {
    expect(activityKind('strength')).toBe('strength');
  });

  it.each([
    'walking', 'running', 'hiking', 'cycling', 'elliptical', 'stair_climbing', 'stairs', 'rowing', 'swimming',
    'cardio_dance', 'social_dance', 'dance', 'high_intensity_interval_training',
  ])('counts %s as cardio', (type) => {
    expect(activityKind(type)).toBe('cardio');
  });

  it.each(['yoga', 'made_up_sport'])('leaves %s in other', (type) => {
    expect(activityKind(type)).toBe('other');
  });
});
