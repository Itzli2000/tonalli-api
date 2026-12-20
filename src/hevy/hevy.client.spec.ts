import { HevyClient } from './hevy.client';
import {
  HevyRateLimitedError,
  HevyRequestError,
  HevyUnauthorizedError,
  HevyUnavailableError,
} from './hevy.errors';

const KEY = 'made-up-hevy-key-0000';

type Call = { url: URL; headers: Record<string, string> };

/** A fake fetch that answers each call with the next response in the list. */
function fakeFetch(responses: Array<Response | Error>) {
  const calls: Call[] = [];
  const fetchFn = (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    calls.push({ url: new URL(String(input)), headers: (init?.headers ?? {}) as Record<string, string> });
    const next = responses.shift();
    if (!next) throw new Error('fakeFetch: no response left');
    return next instanceof Error ? Promise.reject(next) : Promise.resolve(next);
  };
  return { fetchFn, calls };
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const text = (body: string, status: number) => new Response(body, { status });

function setup(responses: Array<Response | Error>) {
  const { fetchFn, calls } = fakeFetch(responses);
  const waits: number[] = [];
  const sleep = (ms: number) => {
    waits.push(ms);
    return Promise.resolve();
  };
  const api = new HevyClient(fetchFn, sleep).forKey(KEY);
  return { api, calls, waits };
}

describe('HevyClient', () => {
  it('sends the api-key header and pageSize 10 for workouts', async () => {
    const { api, calls } = setup([json({ page: 2, page_count: 9, workouts: [] })]);

    const page = await api.workoutsPage(2);

    expect(page).toEqual({ page: 2, page_count: 9, workouts: [] });
    expect(calls[0].url.origin + calls[0].url.pathname).toBe('https://api.hevyapp.com/v1/workouts');
    expect(calls[0].url.searchParams.get('page')).toBe('2');
    expect(calls[0].url.searchParams.get('pageSize')).toBe('10');
    expect(calls[0].headers['api-key']).toBe(KEY);
  });

  it('sends since as ISO 8601 for events', async () => {
    const { api, calls } = setup([json({ page: 1, page_count: 1, events: [] })]);

    await api.eventsPage(new Date('2026-12-01T06:00:00Z'), 1);

    expect(calls[0].url.pathname).toBe('/v1/workouts/events');
    expect(calls[0].url.searchParams.get('since')).toBe('2026-12-01T06:00:00.000Z');
    expect(calls[0].url.searchParams.get('pageSize')).toBe('10');
  });

  it('uses pageSize 100 for templates', async () => {
    const { api, calls } = setup([json({ page: 1, page_count: 5, exercise_templates: [] })]);

    await api.templatesPage(1);

    expect(calls[0].url.pathname).toBe('/v1/exercise_templates');
    expect(calls[0].url.searchParams.get('pageSize')).toBe('100');
  });

  it('unwraps the user info from data, as Hevy answers it', async () => {
    // Shape of /v1/user/info in Hevy's OpenAPI (UserInfoResponse); made-up values.
    const { api } = setup([
      json({ data: { id: 'u1', username: 'someone', name: 'Some One', url: 'https://hevy.com/user/someone' } }),
    ]);

    const info = await api.userInfo();

    expect(info).toMatchObject({ id: 'u1', username: 'someone' });
  });

  it('fetches one template and the user info by their paths', async () => {
    const { api, calls } = setup([json({ id: 'ABC123', title: 'Made-up Press' }), json({ data: { id: 'u1', username: 'someone' } })]);

    await api.template('ABC123');
    await api.userInfo();

    expect(calls.map((c) => c.url.pathname)).toEqual(['/v1/exercise_templates/ABC123', '/v1/user/info']);
  });

  it('retries a 503 three times waiting 1, 4 and 16 seconds, then throws HevyUnavailableError', async () => {
    const { api, calls, waits } = setup([
      text('busy', 503),
      text('busy', 503),
      text('busy', 503),
      text('busy', 503),
    ]);

    await expect(api.workoutsPage(1)).rejects.toThrow(HevyUnavailableError);
    expect(calls).toHaveLength(4);
    expect(waits).toEqual([1000, 4000, 16000]);
  });

  it('retries a network error the same way', async () => {
    const { api, calls } = setup([new TypeError('fetch failed'), json({ page: 1, page_count: 1, workouts: [] })]);

    await expect(api.workoutsPage(1)).resolves.toEqual({ page: 1, page_count: 1, workouts: [] });
    expect(calls).toHaveLength(2);
  });

  it('succeeds when the second attempt answers 200', async () => {
    const { api, waits } = setup([text('busy', 502), json({ page: 1, page_count: 1, workouts: [] })]);

    await expect(api.workoutsPage(1)).resolves.toEqual({ page: 1, page_count: 1, workouts: [] });
    expect(waits).toEqual([1000]);
  });

  it('throws HevyRateLimitedError on 429 without retrying', async () => {
    const { api, calls } = setup([text('', 429)]);

    await expect(api.workoutsPage(1)).rejects.toThrow(HevyRateLimitedError);
    expect(calls).toHaveLength(1);
  });

  it('throws HevyUnauthorizedError on 401 without retrying', async () => {
    const { api, calls } = setup([text('InvalidApiKey', 401)]);

    await expect(api.userInfo()).rejects.toThrow(HevyUnauthorizedError);
    expect(calls).toHaveLength(1);
  });

  it('throws HevyRequestError with the status on another 4xx, without retrying', async () => {
    const { api, calls } = setup([text('Not found', 404)]);

    const error = await api.template('MISSING').catch((e: unknown) => e);

    expect(error).toBeInstanceOf(HevyRequestError);
    expect((error as HevyRequestError).status).toBe(404);
    expect(calls).toHaveLength(1);
  });

  it('never puts the key in an error message', async () => {
    const { api } = setup([text(`bad key ${KEY}`, 401)]);

    const error = await api.userInfo().catch((e: unknown) => e);

    expect(String((error as Error).message)).not.toContain(KEY);
  });

  it('does not try to parse a plain-text error body as JSON', async () => {
    const { api } = setup([text('InvalidApiKey', 401)]);

    const error = await api.userInfo().catch((e: unknown) => e);

    expect(error).toBeInstanceOf(HevyUnauthorizedError);
    expect(error).not.toBeInstanceOf(SyntaxError);
  });
});
