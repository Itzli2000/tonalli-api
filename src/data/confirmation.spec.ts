import { ApiError } from '../common/api-error';
import { parseConfirmation } from './confirmation';

describe('parseConfirmation', () => {
  const rejected = (body: unknown): ApiError => {
    try {
      parseConfirmation(body);
    } catch (error) {
      return error as ApiError;
    }
    throw new Error('accepted');
  };

  it('accepts exactly { "confirm": "BORRAR TODO" }', () => {
    expect(() => parseConfirmation({ confirm: 'BORRAR TODO' })).not.toThrow();
  });

  it.each<[string, unknown]>([
    ['lower case', { confirm: 'borrar todo' }],
    ['a trailing space', { confirm: 'BORRAR TODO ' }],
    ['an extra field', { confirm: 'BORRAR TODO', userId: 'someone' }],
    ['another field', { confirmation: 'BORRAR TODO' }],
    ['an empty object', {}],
    ['no body', undefined],
    ['null', null],
    ['a string', 'BORRAR TODO'],
    ['an array', ['BORRAR TODO']],
  ])('rejects %s', (_, body) => {
    const error = rejected(body);
    expect(error.code).toBe('CONFIRMATION_REQUIRED');
    expect(error.getStatus()).toBe(400);
  });
});
