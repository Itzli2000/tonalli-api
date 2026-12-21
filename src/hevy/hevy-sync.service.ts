import { HttpStatus, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { ApiError } from '../common/api-error';
import { DailyRefreshService } from '../daily/daily-refresh.service';
import { WorkoutsRepository } from '../workouts/workouts.repository';
import { HevyApi, HevyClient } from './hevy.client';
import { HevyRateLimitedError, HevyRequestError, HevyUnauthorizedError, HevyUnavailableError } from './hevy.errors';
import { mapTemplate, mapWorkout } from './hevy-mapper';
import { HevyConnectionsService } from './hevy-connections.service';
import type { HevyPage, HevyWorkout } from './hevy.types';

export interface HevySyncResult {
  mode: 'backfill' | 'events';
  workoutsUpserted: number;
  workoutsDeleted: number;
  pages: number;
}

/** Events since the cursor overlap the previous run by 5 minutes; upserts make that harmless. */
const CURSOR_OVERLAP_MS = 5 * 60_000;

/**
 * Brings one user's Hevy workouts into Postgres. The first run is a backfill (every template
 * page, then every workout page); later runs read workout events since the cursor. Every page
 * is stored raw before it is mapped. The cursor only moves when the whole run succeeds.
 */
@Injectable()
export class HevySyncService {
  constructor(
    private readonly db: DataSource,
    private readonly hevy: HevyClient,
    private readonly connections: HevyConnectionsService,
    private readonly workouts: WorkoutsRepository,
    private readonly daily: DailyRefreshService,
  ) {}

  async run(userId: string): Promise<HevySyncResult> {
    // A session-level advisory lock lives on one connection, so this runner holds it to the end.
    const lock = this.db.createQueryRunner();
    await lock.connect();
    try {
      const [{ locked }] = await lock.query(`SELECT pg_try_advisory_lock(hashtext('hevy-sync:' || $1)) AS locked`, [userId]);
      if (!locked) throw new ApiError('SYNC_IN_PROGRESS', HttpStatus.CONFLICT, 'A Hevy sync is already running');
      try {
        return await this.runLocked(userId);
      } finally {
        await lock.query(`SELECT pg_advisory_unlock(hashtext('hevy-sync:' || $1))`, [userId]);
      }
    } finally {
      await lock.release();
    }
  }

  private async runLocked(userId: string): Promise<HevySyncResult> {
    const apiKey = await this.connections.getApiKey(userId);
    if (!apiKey) throw new ApiError('HEVY_NOT_CONFIGURED', HttpStatus.CONFLICT, 'No Hevy key is saved');
    const api = this.hevy.forKey(apiKey);
    const startedAt = new Date();
    const [status] = await this.db.query(`SELECT cursor FROM source_status WHERE user_id = $1 AND source = 'hevy'`, [userId]);
    const cursor: Date | null = status?.cursor ?? null;

    try {
      const result = cursor ? await this.events(userId, api, cursor) : await this.backfill(userId, api);
      // Health's copy may have arrived before its Hevy workout (rule 7).
      await this.workouts.mergeHealthCopies(userId);
      await this.recordSuccess(userId, startedAt, result);
      await this.daily.refresh(userId, { changed: result.workoutsUpserted + result.workoutsDeleted > 0 });
      return result;
    } catch (error) {
      const code = errorCode(error);
      if (!code) throw error; // Our bug: the filter logs it and answers a 500.
      await this.db.query(
        `INSERT INTO source_status (user_id, source, last_error, last_error_at) VALUES ($1, 'hevy', $2, now())
         ON CONFLICT (user_id, source) DO UPDATE SET last_error = $2, last_error_at = now()`,
        [userId, code],
      );
      throw code === 'INVALID_HEVY_KEY'
        ? new ApiError(code, HttpStatus.UNPROCESSABLE_ENTITY, 'Hevy rejected the API key')
        : new ApiError('HEVY_UNAVAILABLE', HttpStatus.BAD_GATEWAY, 'Hevy did not answer; try again later');
    }
  }

  private async backfill(userId: string, api: HevyApi): Promise<HevySyncResult> {
    const result: HevySyncResult = { mode: 'backfill', workoutsUpserted: 0, workoutsDeleted: 0, pages: 0 };
    await eachPage(api.templatesPage, async (body) => {
      result.pages++;
      await this.workouts.storeRaw(userId, 'hevy', 'template', body);
      await this.workouts.upsertTemplates(body.exercise_templates.map(mapTemplate));
    });
    await eachPage(api.workoutsPage, async (body) => {
      result.pages++;
      const raw = await this.workouts.storeRaw(userId, 'hevy', 'workout', body);
      for (const workout of body.workouts) await this.upsert(userId, api, workout, raw.id);
      result.workoutsUpserted += body.workouts.length;
    });
    return result;
  }

  private async events(userId: string, api: HevyApi, since: Date): Promise<HevySyncResult> {
    const result: HevySyncResult = { mode: 'events', workoutsUpserted: 0, workoutsDeleted: 0, pages: 0 };
    await eachPage(
      (page) => api.eventsPage(since, page),
      async (body) => {
        result.pages++;
        const raw = await this.workouts.storeRaw(userId, 'hevy', 'event', body);
        for (const event of body.events) {
          if (event.type === 'updated') {
            await this.upsert(userId, api, event.workout, raw.id);
            result.workoutsUpserted++;
          } else {
            await this.workouts.markHevyWorkoutDeleted(userId, event.id, new Date(event.deleted_at ?? Date.now()));
            result.workoutsDeleted++;
          }
        }
      },
    );
    return result;
  }

  /** A workout may use an exercise created after the backfill: fetch its template first. */
  private async upsert(userId: string, api: HevyApi, workout: HevyWorkout, rawId: string): Promise<void> {
    const missing = await this.workouts.missingTemplateIds(workout.exercises.map((e) => e.exercise_template_id));
    if (missing.length) {
      const templates = [];
      for (const id of missing) templates.push(mapTemplate(await api.template(id)));
      await this.workouts.upsertTemplates(templates);
    }
    await this.workouts.upsertHevyWorkout(userId, mapWorkout(workout), rawId);
  }

  private async recordSuccess(userId: string, startedAt: Date, result: HevySyncResult): Promise<void> {
    const changed = result.workoutsUpserted + result.workoutsDeleted > 0;
    await this.db.query(
      `INSERT INTO source_status (user_id, source, cursor, last_run_at, last_data_at, last_error, last_error_at)
       VALUES ($1, 'hevy', $2, now(), CASE WHEN $3 THEN now() END, NULL, NULL)
       ON CONFLICT (user_id, source) DO UPDATE SET
         cursor = $2, last_run_at = now(), last_error = NULL, last_error_at = NULL,
         last_data_at = CASE WHEN $3 THEN now() ELSE source_status.last_data_at END`,
      [userId, new Date(startedAt.getTime() - CURSOR_OVERLAP_MS), changed],
    );
  }
}

/** Calls `fetch` for page 1, 2, … until Hevy's page_count, one page at a time. */
async function eachPage<K extends string, T>(
  fetch: (page: number) => Promise<HevyPage<K, T>>,
  handle: (body: HevyPage<K, T>) => Promise<void>,
): Promise<void> {
  for (let page = 1; ; page++) {
    const body = await fetch(page);
    await handle(body);
    if (page >= body.page_count) return;
  }
}

/** The code stored in source_status.last_error for a Hevy failure; null for anything else. */
function errorCode(error: unknown): 'INVALID_HEVY_KEY' | 'RATE_LIMITED' | 'HEVY_UNAVAILABLE' | null {
  if (error instanceof HevyUnauthorizedError) return 'INVALID_HEVY_KEY';
  if (error instanceof HevyRateLimitedError) return 'RATE_LIMITED';
  if (error instanceof HevyUnavailableError || error instanceof HevyRequestError) return 'HEVY_UNAVAILABLE';
  return null;
}
