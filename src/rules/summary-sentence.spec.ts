import { summarySentence } from './summary-sentence';

const nothing = { weightDeltaKg4w: null, shortSleepNights7: null, sleepGoalMin: 420, strengthThisMonth: null };

describe('summarySentence', () => {
  it('joins what there is, in order', () => {
    expect(summarySentence({ ...nothing, weightDeltaKg4w: -0.4, shortSleepNights7: 4 })).toBe(
      'Bajaste 0.4 kg en cuatro semanas. Dormiste menos de 7 horas cuatro de las últimas siete noches.',
    );
  });

  it.each([
    [0.62, 'Subiste 0.6 kg en cuatro semanas.'],
    [-1, 'Bajaste 1 kg en cuatro semanas.'],
    [0, 'Tu peso se mantuvo en cuatro semanas.'],
    [-0.04, 'Tu peso se mantuvo en cuatro semanas.'],
  ])('weight change %s', (weightDeltaKg4w, text) => {
    expect(summarySentence({ ...nothing, weightDeltaKg4w })).toBe(text);
  });

  it.each([
    [0, 'Dormiste 7 horas o más las últimas siete noches.'],
    [1, 'Dormiste menos de 7 horas una de las últimas siete noches.'],
    [7, 'Dormiste menos de 7 horas las últimas siete noches.'],
  ])('%s short nights', (shortSleepNights7, text) => {
    expect(summarySentence({ ...nothing, shortSleepNights7 })).toBe(text);
  });

  it("uses the user's sleep goal", () => {
    expect(summarySentence({ ...nothing, shortSleepNights7: 2, sleepGoalMin: 450 })).toBe(
      'Dormiste menos de 7 h 30 min dos de las últimas siete noches.',
    );
  });

  it.each([
    [0, 'Aún no llevas sesiones de fuerza este mes.'],
    [1, 'Llevas una sesión de fuerza este mes.'],
    [9, 'Llevas 9 sesiones de fuerza este mes.'],
  ])('%s strength sessions', (strengthThisMonth, text) => {
    expect(summarySentence({ ...nothing, strengthThisMonth })).toBe(text);
  });

  it('says so when there is no data at all', () => {
    expect(summarySentence(nothing)).toBe('Aún no hay datos suficientes para un resumen.');
  });
});
