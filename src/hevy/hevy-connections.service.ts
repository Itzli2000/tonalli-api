import { HttpStatus, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ApiError } from '../common/api-error';
import { SecretBox } from '../crypto/secret-box';
import { HevyClient } from './hevy.client';
import {
  HevyRateLimitedError,
  HevyRequestError,
  HevyUnauthorizedError,
  HevyUnavailableError,
} from './hevy.errors';
import { HevyConnection } from './hevy-connection.entity';

/** What the app may know about a saved key: never the key itself. */
export interface HevyConnectionStatus {
  configured: boolean;
  last4: string | null;
  hevyUsername: string | null;
}

const NOT_CONFIGURED: HevyConnectionStatus = { configured: false, last4: null, hevyUsername: null };

@Injectable()
export class HevyConnectionsService {
  constructor(
    @InjectRepository(HevyConnection) private readonly connections: Repository<HevyConnection>,
    private readonly secretBox: SecretBox,
    private readonly hevy: HevyClient,
  ) {}

  async status(userId: string): Promise<HevyConnectionStatus> {
    const connection = await this.connections.findOneBy({ userId });
    return connection ? toStatus(connection) : NOT_CONFIGURED;
  }

  /** Checks the key with Hevy before saving it, so a typo never gets stored. */
  async save(userId: string, apiKey: string): Promise<HevyConnectionStatus> {
    let hevyUser: { id: string; username: string };
    try {
      hevyUser = await this.hevy.forKey(apiKey).userInfo();
    } catch (error) {
      if (error instanceof HevyUnauthorizedError) {
        throw new ApiError('INVALID_HEVY_KEY', HttpStatus.UNPROCESSABLE_ENTITY, 'Hevy rejected the API key');
      }
      if (
        error instanceof HevyUnavailableError ||
        error instanceof HevyRateLimitedError ||
        error instanceof HevyRequestError
      ) {
        throw new ApiError('HEVY_UNAVAILABLE', HttpStatus.BAD_GATEWAY, 'Hevy did not answer; try again later');
      }
      // Anything else is our bug: the filter logs it and answers a 500.
      throw error;
    }

    const connection = this.connections.create({
      userId,
      kind: 'api_key',
      secretCiphertext: this.secretBox.seal(apiKey),
      secretLast4: apiKey.slice(-4),
      hevyUserId: hevyUser.id,
      hevyUsername: hevyUser.username,
    });
    await this.connections.save(connection);
    return toStatus(connection);
  }

  async remove(userId: string): Promise<void> {
    await this.connections.delete({ userId });
  }

  /** The decrypted key, for the sync only. Never send it to a client. */
  async getApiKey(userId: string): Promise<string | null> {
    const connection = await this.connections.findOneBy({ userId });
    return connection ? this.secretBox.open(connection.secretCiphertext) : null;
  }
}

function toStatus(connection: HevyConnection): HevyConnectionStatus {
  return { configured: true, last4: connection.secretLast4, hevyUsername: connection.hevyUsername };
}
