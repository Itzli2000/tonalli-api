import type { HistoryBatchDto } from '../../src/health-data/history-batch.dto';
import { sendBatches } from './send';

function batch(month: string): HistoryBatchDto {
  return { month, dailyValues: [], bodyMeasurements: [], sleepNights: [], workouts: [] };
}

function reply(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

const TOKEN = 'made-up-token-not-real';
const API = 'http://localhost:3000';

describe('sendBatches', () => {
  it('posts each batch in month order with the bearer token and counts the receipts', async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const fetchFake = jest.fn((url: string, init: RequestInit) => {
      calls.push({ url, init });
      return Promise.resolve(reply(200, calls.length === 1 ? { stored: true, duplicate: false } : { stored: false, duplicate: true }));
    });

    const result = await sendBatches([batch('2026-02'), batch('2026-01')], { api: API, token: TOKEN, fetch: fetchFake, log: () => {} });

    expect(calls.map((c) => JSON.parse(c.init.body as string).month)).toEqual(['2026-01', '2026-02']);
    for (const { url, init } of calls) {
      expect(url).toBe('http://localhost:3000/ingest/health-history');
      expect(init.method).toBe('POST');
      expect(init.headers).toMatchObject({ authorization: `Bearer ${TOKEN}`, 'content-type': 'application/json' });
    }
    expect(result).toEqual({ sent: 2, stored: 1, duplicate: 1 });
  });

  it('stops at the first answer that is not 200 and names the month and the error code', async () => {
    const fetchFake = jest
      .fn()
      .mockResolvedValueOnce(reply(200, { stored: true, duplicate: false }))
      .mockResolvedValueOnce(reply(422, { error: 'INVALID_PAYLOAD', message: 'bad day' }));

    await expect(
      sendBatches([batch('2026-01'), batch('2026-02'), batch('2026-03')], { api: API, token: TOKEN, fetch: fetchFake, log: () => {} }),
    ).rejects.toThrow('2026-02 failed: 422 INVALID_PAYLOAD');
    expect(fetchFake).toHaveBeenCalledTimes(2);
  });

  it('does not retry when the network fails, and never puts the token in the error', async () => {
    const fetchFake = jest.fn().mockRejectedValue(new Error('connect ECONNREFUSED'));

    const failure = sendBatches([batch('2026-01')], { api: API, token: TOKEN, fetch: fetchFake, log: () => {} });

    await expect(failure).rejects.toThrow('2026-01 failed: connect ECONNREFUSED');
    await expect(failure).rejects.not.toThrow(TOKEN);
    expect(fetchFake).toHaveBeenCalledTimes(1);
  });
});
