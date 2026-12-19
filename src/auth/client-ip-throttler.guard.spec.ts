import type { Request } from 'express';
import { ClientIpThrottlerGuard } from './client-ip-throttler.guard';

// getTracker is protected; the test reaches it the way ThrottlerGuard does internally.
const trackerOf = (req: Partial<Request>) =>
  (ClientIpThrottlerGuard.prototype as unknown as { getTracker(r: Partial<Request>): Promise<string> }).getTracker(
    req,
  );

describe('ClientIpThrottlerGuard', () => {
  it("uses X-Real-IP, which Railway's edge sets to the client address", async () => {
    await expect(trackerOf({ headers: { 'x-real-ip': '203.0.113.7' }, ip: '169.150.224.129' })).resolves.toBe(
      '203.0.113.7',
    );
  });

  it('falls back to the connection address without X-Real-IP', async () => {
    await expect(trackerOf({ headers: {}, ip: '127.0.0.1' })).resolves.toBe('127.0.0.1');
  });
});
