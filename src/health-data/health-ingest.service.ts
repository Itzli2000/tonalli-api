import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { DailyRefreshService } from '../daily/daily-refresh.service';
import { ApiError } from '../common/api-error';
import type { RawKind, RawSource } from '../workouts/workouts.repository';
import { WorkoutsRepository } from '../workouts/workouts.repository';
import { toLocalDay } from '../common/local-day';
import { HEALTH_CUTOVER } from './cutover';
import { InvalidHealthPayloadError } from './hae-date';
import type { HealthOrigin, HealthRows } from './health-rows';
import { HealthRepository } from './health.repository';

export interface IngestResult {
  stored: boolean;
  duplicate: boolean;
}

/**
 * Every Health ingestion follows the same steps (tech spec 9): store raw → map → upsert →
 * merge workouts → update the source status → rebuild the daily table. The raw row is written first and on its own, so a
 * body we cannot read is kept (with its error) to be fixed and replayed.
 */
@Injectable()
export class HealthIngestService {
  private readonly logger = new Logger(HealthIngestService.name);

  constructor(
    private readonly db: DataSource,
    private readonly workouts: WorkoutsRepository,
    private readonly health: HealthRepository,
    private readonly daily: DailyRefreshService,
  ) {}

  async ingest(source: RawSource, kind: RawKind, body: unknown, map: (body: unknown) => HealthRows): Promise<IngestResult> {
    const userId = await this.resolveIngestUser();
    const raw = await this.workouts.storeRaw(userId, source, kind, body);
    if (raw.duplicate && (await this.wasProcessed(raw.id))) return { stored: false, duplicate: true };

    let rows: HealthRows;
    try {
      rows = map(body);
    } catch (error) {
      if (!(error instanceof InvalidHealthPayloadError)) throw error;
      await this.db.query('UPDATE raw_payloads SET error = $2 WHERE id = $1', [raw.id, error.message]);
      await this.recordStatus(userId, 'INVALID_PAYLOAD');
      this.logger.warn(`${source} ${kind}: INVALID_PAYLOAD (raw ${raw.id})`);
      throw new ApiError('INVALID_PAYLOAD', HttpStatus.UNPROCESSABLE_ENTITY, 'The body does not have the expected shape');
    }

    // Each upsert is idempotent, so a crash halfway is fixed by sending the same body again:
    // processed_at stays null until the end, and an unprocessed duplicate is cleaned again.
    const origin: HealthOrigin = source === 'health_history' ? 'xml_watch' : 'hae_aggregate';
    await this.health.upsertDailyValues(userId, origin, rows.dailyValues, raw.id);
    await this.health.upsertSleepNights(userId, origin, rows.sleepNights, raw.id);
    await this.health.upsertBodyMeasurements(userId, rows.bodyMeasurements, raw.id);
    // The two sources give the same workout different ids, so an upsert cannot match them.
    const workouts = origin === 'xml_watch' ? rows.workouts : rows.workouts.filter((w) => toLocalDay(w.startedAt) >= HEALTH_CUTOVER);
    await this.workouts.upsertHealthWorkouts(userId, workouts, raw.id);
    await this.workouts.mergeHealthCopies(userId);
    await this.db.query('UPDATE raw_payloads SET processed_at = now(), error = NULL WHERE id = $1', [raw.id]);
    await this.recordStatus(userId, null);
    await this.daily.refresh(userId, { changed: true });

    // Counts and metric names only: health values never go to the logs.
    this.logger.log(
      `${source} ${kind}: ${rows.dailyValues.length} daily, ${rows.sleepNights.length} nights, ` +
        `${rows.bodyMeasurements.length} body, ${workouts.length} workouts` +
        (rows.ignored.length ? `; ignored ${rows.ignored.join(', ')}` : ''),
    );
    return { stored: true, duplicate: false };
  }

  /** The ingestion token is not tied to a user: it writes for the only one (M5 plan). */
  private async resolveIngestUser(): Promise<string> {
    const users: { id: string }[] = await this.db.query('SELECT id FROM users LIMIT 2');
    if (users.length !== 1) {
      throw new ApiError('INGEST_USER_UNRESOLVED', HttpStatus.INTERNAL_SERVER_ERROR, 'Ingestion needs exactly one user');
    }
    return users[0].id;
  }

  private async wasProcessed(rawId: string): Promise<boolean> {
    const [row]: { processed_at: Date | null }[] = await this.db.query('SELECT processed_at FROM raw_payloads WHERE id = $1', [rawId]);
    return row.processed_at !== null;
  }

  /** Success clears the error and stamps last_data_at; a failure records the code and when. */
  private async recordStatus(userId: string, errorCode: string | null): Promise<void> {
    await this.db.query(
      errorCode
        ? `INSERT INTO source_status (user_id, source, last_error, last_error_at) VALUES ($1, 'health', $2, now())
           ON CONFLICT (user_id, source) DO UPDATE SET last_error = $2, last_error_at = now()`
        : `INSERT INTO source_status (user_id, source, last_data_at) VALUES ($1, 'health', now())
           ON CONFLICT (user_id, source) DO UPDATE SET last_data_at = now(), last_error = NULL`,
      errorCode ? [userId, errorCode] : [userId],
    );
  }
}
