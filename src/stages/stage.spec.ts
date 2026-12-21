import { parseNewStage, parseStagePatch } from './stage';

const BODY = { name: 'Etapa B', kind: 'other', startsOn: '2026-05-04', endsOn: '2026-06-28', note: 'Nota inventada' };

describe('parseNewStage', () => {
  it('answers the fields of a valid body', () => {
    expect(parseNewStage(BODY)).toEqual(BODY);
  });

  it('takes a body without endsOn and note as an open stage without a note', () => {
    const { name, kind, startsOn } = BODY;
    expect(parseNewStage({ name, kind, startsOn })).toEqual({ name, kind, startsOn, endsOn: null, note: null });
  });

  it('removes the spaces around the name, and does not count them', () => {
    expect(parseNewStage({ ...BODY, name: `  ${'a'.repeat(60)} ` }).name).toBe('a'.repeat(60));
  });

  it.each(['', '   ', null])('turns the empty note %j into null', (note) => {
    expect(parseNewStage({ ...BODY, note }).note).toBeNull();
  });

  it.each([
    { name: 'a' },
    { name: '🌱'.repeat(60) },
    { kind: 'deficit' },
    { kind: 'transition' },
    { kind: 'maintenance' },
    { startsOn: '2000-01-01' },
    { startsOn: '2028-02-29', endsOn: null },
    { startsOn: '2099-01-01', endsOn: null },
    { endsOn: BODY.startsOn },
    { note: 'a'.repeat(500) },
  ])('takes %j', (change) => {
    expect(parseNewStage({ ...BODY, ...change })).toEqual({ ...BODY, ...change });
  });

  it.each([
    { name: '' },
    { name: '   ' },
    { name: 'a'.repeat(61) },
    { name: 'a\u0000b' },
    { name: 7 },
    { name: undefined },
    { kind: 'bulk' },
    { kind: undefined },
    { startsOn: '1999-12-31' },
    { startsOn: '2026-02-30' },
    { startsOn: '2026-13-01' },
    { startsOn: '2026-5-4' },
    { startsOn: '2026-05-04T00:00:00Z' },
    { startsOn: null },
    { startsOn: undefined },
    { endsOn: '2026-02-30' },
    { endsOn: '2026-05-03' },
    { endsOn: '' },
    { note: 'a'.repeat(501) },
    { note: 'a\u0000b' },
    { note: 7 },
    { color: 'blue' },
    { closeStageId: null },
    { closeStageId: 7 },
  ])('rejects %j', (change) => {
    expect(() => parseNewStage({ ...BODY, ...change })).toThrow(expect.objectContaining({ code: 'INVALID_PAYLOAD' }));
  });

  it('answers closeStageId as it came: whose stage it is, the repository decides', () => {
    expect(parseNewStage({ ...BODY, closeStageId: 'not-an-id' })).toEqual({ ...BODY, closeStageId: 'not-an-id' });
  });

  it.each([null, [], 'text'])('rejects the body %j', (body) => {
    expect(() => parseNewStage(body)).toThrow(expect.objectContaining({ code: 'INVALID_PAYLOAD' }));
  });
});

describe('parseStagePatch', () => {
  it.each([{}, { name: 'Etapa C' }, { endsOn: null }, { note: null }, { startsOn: '2026-07-01' }, BODY])(
    'answers only the fields of %j',
    (body) => {
      expect(parseStagePatch(body)).toEqual(body);
    },
  );

  it('removes the spaces around the name and turns an empty note into null', () => {
    expect(parseStagePatch({ name: ' Etapa C ', note: ' ' })).toEqual({ name: 'Etapa C', note: null });
  });

  it.each([{ name: null }, { name: ' ' }, { kind: 'bulk' }, { startsOn: null }, { endsOn: '2026-02-30' }, { closeStageId: 'a' }, null, []])(
    'rejects %j',
    (body) => {
      expect(() => parseStagePatch(body)).toThrow(expect.objectContaining({ code: 'INVALID_PAYLOAD' }));
    },
  );
});
