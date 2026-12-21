import { compareIndicators, parseExpected } from './indicators';

// Made-up numbers.
const ours = (values: Record<string, number | null> = {}) => {
  const all: Record<string, number | null> = { weight: 200, bodyFat: 40, energy: 1000, sleep: 500, steps: 4000, strength: 5, ...values };
  const of = (key: string) => ({ value: all[key], unit: 'u' });
  return { weight: of('weight'), bodyFat: of('bodyFat'), energy: of('energy'), sleep: of('sleep'), steps: of('steps'), strength: of('strength') };
};
const lineOf = (key: string, lines: string[]) => lines.find((l) => l.startsWith(`${key} `));

describe('parseExpected', () => {
  it('reads the figures, with null for a key that is null or missing', () => {
    expect(parseExpected('{ "weight": 200.5, "sleep": null, "strength": 0 }')).toEqual({
      weight: 200.5, bodyFat: null, energy: null, sleep: null, steps: null, strength: 0,
    });
  });

  it.each(['"987"', '-987', 'true', '[987]', '1e999'])('rejects %s as a figure without repeating it', (value) => {
    expect(() => parseExpected(`{ "steps": ${value} }`)).toThrow(/^steps must be a number, 0 or more, or null$/);
  });

  it('names an unknown key, with any digit hidden', () => {
    expect(() => parseExpected('{ "wieght": 987 }')).toThrow(/^unknown key "wieght"; the keys are weight, bodyFat, energy, sleep, steps, strength$/);
    expect(() => parseExpected('{ "steps 987": 1 }')).toThrow('unknown key "steps ###"');
  });

  it.each(['{ "weight": 987, }', '{ "weight": 987', '', '[987]', '987', 'null'])('rejects %j without repeating it', (text) => {
    expect(() => parseExpected(text)).toThrow(/^the expected file must be a JSON object like \{ "weight": <number>, ... \}$/);
  });
});

describe('compareIndicators', () => {
  const expected = { weight: 200, bodyFat: 40, energy: 1000, sleep: 500, steps: 4000, strength: 5 };

  it('says that everything matches', () => {
    const lines = compareIndicators(ours(), expected);
    expect(lineOf('weight', lines)).toMatch(/\(u\) +0\.00% +within 1%$/);
    expect(lines.at(-1)).toBe('Total: 6 of 6 within 1%, 0 over 1%, 0 not compared');
  });

  it('measures the difference against the dashboard, up to 1% included, in both directions', () => {
    const lines = compareIndicators(ours({ weight: 202, bodyFat: 39.6, energy: 1010.2, sleep: 494 }), expected);
    expect(lineOf('weight', lines)).toMatch(/ 1\.00% +within 1%$/);
    expect(lineOf('bodyFat', lines)).toMatch(/ 1\.00% +within 1%$/);
    expect(lineOf('energy', lines)).toMatch(/ 1\.02% +OVER 1%$/);
    expect(lineOf('sleep', lines)).toMatch(/ 1\.20% +OVER 1%$/);
    expect(lines.at(-1)).toBe('Total: 4 of 6 within 1%, 2 over 1%, 0 not compared');
  });

  it('does not compare when one side has no data, and says which', () => {
    const lines = compareIndicators(ours({ weight: null, sleep: null }), { ...expected, sleep: null, steps: null });
    expect(lineOf('weight', lines)).toMatch(/not compared: Tonalli has no data$/);
    expect(lineOf('sleep', lines)).toMatch(/not compared: no dashboard figure$/);
    expect(lineOf('steps', lines)).toMatch(/not compared: no dashboard figure$/);
    expect(lines.at(-1)).toBe('Total: 3 of 6 within 1%, 0 over 1%, 3 not compared');
  });

  it('handles 0 on either side: two zeros are equal, one is a 100% difference', () => {
    const lines = compareIndicators(ours({ strength: 0, steps: 0, energy: 7 }), { ...expected, strength: 0, energy: 0 });
    expect(lineOf('strength', lines)).toMatch(/ 0\.00% +within 1%$/);
    expect(lineOf('steps', lines)).toMatch(/ 100\.00% +OVER 1%$/);
    expect(lineOf('energy', lines)).toMatch(/ 100\.00% +OVER 1%$/);
  });

  it('explains a strength difference, because one session is a large percentage', () => {
    const lines = compareIndicators(ours({ strength: 4 }), expected);
    expect(lineOf('strength', lines)).toMatch(/ 20\.00% +OVER 1% \(small count: a single session is a large percentage\)$/);
  });

  it('never prints a value of either side', () => {
    const text = compareIndicators(ours({ weight: 8765, steps: 7654 }), { ...expected, weight: 6543, steps: null }).join('\n');
    expect(text).not.toMatch(/8765|7654|6543/);
  });
});
