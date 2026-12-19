import { Injectable } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import type { Request } from 'express';

/**
 * Counts attempts per real client. Behind Railway, req.ip (with trust proxy 1) is
 * the address of Railway's edge, shared by everyone who goes through that edge.
 * Railway's edge always overwrites X-Real-IP with the client's address (checked on
 * 2026-12-19 with spoofed headers), so it is the right key. Without that header,
 * as on localhost, the connection's address is used.
 */
@Injectable()
export class ClientIpThrottlerGuard extends ThrottlerGuard {
  protected async getTracker(req: Request): Promise<string> {
    const realIp = req.headers['x-real-ip'];
    return (Array.isArray(realIp) ? realIp[0] : realIp) ?? req.ip ?? 'unknown';
  }
}
