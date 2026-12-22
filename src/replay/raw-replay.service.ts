import { Injectable } from '@nestjs/common';
import { DataSource, type EntityManager, QueryFailedError } from 'typeorm';
import { DailyRepository } from '../daily/daily.repository';
import { mapHealthBody, writeHealthRows } from '../health-data/health-cleaner';
import { HealthRepository } from '../health-data/health.repository';
import { HevyPageCleaner } from '../hevy/hevy-page-cleaner';
import { HEVY_SYNC_LOCK_KEY, syncInProgress } from '../hevy/hevy-sync.lock';
import { readRenphoFile } from '../renpho/renpho-csv';
import { RenphoRepository } from '../renpho/renpho.repository';
import { type RawKind, type RawSource, WorkoutsRepository } from '../workouts/workouts.repository';

/** What was written, by name. Counts only. */
type Counts = Record<string, number>;

export interface ReplayGroup {
  source: RawSource;
  kind: RawKind;
  read: number;
  failed: number;
  written: Counts;
}

export interface ReplayFailure {
  rawId: string;
  source: RawSource;
  kind: RawKind;
  /** The name of the error, never its message: a message can quote the body. */
  reason: string;
  /** It already failed when it arrived, so no rule of today broke it. */
  failedBefore: boolean;
}

export interface ReplayResult {
  groups: ReplayGroup[];
  failures: ReplayFailure[];
  days: number;
}

interface RawRow {
  id: string;
  source: RawSource;
  kind: RawKind;
  receivedAt: Date;
  cleanedAt: Date;
  failedBefore: boolean;
}

/** A Hevy workout uses an exercise that is neither in the catalog nor in a stored page. */
class MissingTemplateError extends Error {
  readonly name = 'MissingTemplateError';
}

/**
 * Cleans the raw layer again, for when a rule was wrong (ADR-0004). Everything happens in one
 * transaction: older versions of a day or a workout are written before newer ones, so nobody may
 * see it halfway, and a run that stops leaves everything as it was. A dry run is the same work,
 * rolled back.
 *
 * It never writes raw_payloads or source_status, and never deletes a clean row.
 */
@Injectable()
export class RawReplayService {
  constructor(private readonly db: DataSource) {}

  async run(userId: string, { dryRun }: { dryRun: boolean }): Promise<ReplayResult> {
    const runner = this.db.createQueryRunner();
    await runner.connect();
    try {
      await runner.startTransaction();
      const result = await this.replay(runner.manager, userId);
      if (dryRun) await runner.rollbackTransaction();
      else await runner.commitTransaction();
      return result;
    } catch (error) {
      // When the connection is gone Postgres has already rolled back, and the first error is the one to report.
      if (runner.isTransactionActive) await runner.rollbackTransaction().catch(() => undefined);
      throw error;
    } finally {
      await runner.release();
    }
  }

  private async replay(tx: EntityManager, userId: string): Promise<ReplayResult> {
    await this.keepOthersOut(tx, userId);
    // Ids first and then one body at a time: the bodies do not fit in memory together.
    // One order for all the sources, because two of them can write the same weigh-in. It is the order
    // in which the bodies were cleaned: one that failed and was sent again counts from the second time.
    const raws: RawRow[] = await tx.query(
      `SELECT id, source, kind, received_at AS "receivedAt", coalesce(processed_at, received_at) AS "cleanedAt",
              processed_at IS NULL AND error IS NOT NULL AS "failedBefore"
         FROM raw_payloads WHERE user_id = $1
        ORDER BY coalesce(processed_at, received_at), received_at, id`,
      [userId],
    );
    const groups = new Map<string, ReplayGroup>();
    const failures: ReplayFailure[] = [];
    for (const raw of raws) {
      const { id: rawId, source, kind, failedBefore } = raw;
      const key = `${source} ${kind}`;
      const group = groups.get(key) ?? { source, kind, read: 0, failed: 0, written: {} };
      groups.set(key, group);
      group.read++;
      const [{ body, text }] = await tx.query('SELECT body, body_text AS text FROM raw_payloads WHERE id = $1', [rawId]);
      try {
        // Inside a transaction this is a savepoint: a body that fails halfway leaves nothing.
        const written = await tx.transaction((row) => this.clean(row, userId, raw, body ?? text));
        for (const [name, count] of Object.entries(written)) group.written[name] = (group.written[name] ?? 0) + count;
      } catch (error) {
        const reason = rowFault(error);
        if (!reason) throw error;
        group.failed++;
        failures.push({ rawId, source, kind, reason, failedBefore });
      }
    }
    await new WorkoutsRepository(tx).mergeHealthCopies(userId);
    const days = await new DailyRepository(tx).rebuildAll(userId);
    const byName = (a: ReplayGroup, b: ReplayGroup) => `${a.source} ${a.kind}`.localeCompare(`${b.source} ${b.kind}`);
    return { groups: [...groups.values()].sort(byName), failures, days };
  }

  /**
   * Until the transaction ends, nobody else writes the clean tables; reading goes on. Without this, a
   * body cleaned in the middle of a replay would be overwritten with an older one.
   *
   * - A Hevy sync takes its own lock and does not wait, so it is refused, and it catches up in the
   *   next hour: its cursor did not move. The full deletion uses the same lock.
   * - A Health body or a scale file is stored raw and then waits here, so it is written last.
   */
  private async keepOthersOut(tx: EntityManager, userId: string): Promise<void> {
    const [{ locked }] = await tx.query(`SELECT pg_try_advisory_xact_lock(${HEVY_SYNC_LOCK_KEY}) AS locked`, [userId]);
    if (!locked) throw syncInProgress();
    await tx.query(
      `LOCK TABLE body_measurements, daily_metric_values, sleep_nights, renpho_measurements, workouts
         IN SHARE ROW EXCLUSIVE MODE`,
    );
  }

  /** One body, through the same functions as the live ingestion of its source. */
  private async clean(tx: EntityManager, userId: string, raw: RawRow, body: unknown): Promise<Counts> {
    const workouts = new WorkoutsRepository(tx);
    switch (raw.source) {
      case 'health_auto_export':
      case 'health_history': {
        const rows = mapHealthBody(raw.source, body);
        const written = await writeHealthRows({ health: new HealthRepository(tx), workouts }, userId, raw.source, rows, raw.id);
        return {
          'daily values': rows.dailyValues.length,
          nights: rows.sleepNights.length,
          'body values': rows.bodyMeasurements.length,
          workouts: written,
        };
      }
      case 'renpho_csv': {
        // The clock of the upload: a file is refused rows that were in the future then.
        const { weighIns } = readRenphoFile(body as string, raw.cleanedAt);
        await new RenphoRepository().upsert(tx, userId, weighIns, raw.id);
        return { 'weigh-ins': weighIns.length };
      }
      case 'hevy':
        return this.cleanHevyPage(new HevyPageCleaner(workouts, userId, refuseTemplate), raw, body);
    }
  }

  private async cleanHevyPage(cleaner: HevyPageCleaner, raw: RawRow, body: unknown): Promise<Counts> {
    // The shape is not checked, as in the sync: a wrong one fails while it is mapped.
    type Page = Parameters<HevyPageCleaner['templatesPage']>[0] &
      Parameters<HevyPageCleaner['workoutsPage']>[1] &
      Parameters<HevyPageCleaner['eventsPage']>[1];
    const page = body as Page;
    if (raw.kind === 'template') return cleaner.templatesPage(page);
    if (raw.kind === 'workout') return { workouts: (await cleaner.workoutsPage(raw, page)).upserted };
    if (raw.kind !== 'event') throw new TypeError('unknown kind of Hevy page');
    const { upserted, deleted } = await cleaner.eventsPage(raw, page);
    return { workouts: upserted, deletions: deleted };
  }
}

/** The sync asks Hevy for an exercise it does not know. A replay never calls outside. */
const refuseTemplate = (): Promise<never> => Promise.reject(new MissingTemplateError());

/**
 * Why this body cannot be cleaned, or null when the problem is not the body (the connection, a lock,
 * a cancelled query) and the whole run has to stop. SQLSTATE classes 22 and 23 are bad data and a
 * broken constraint.
 */
function rowFault(error: unknown): string | null {
  if (!(error instanceof QueryFailedError)) return error instanceof Error ? error.name : 'unknown error';
  const { code } = error.driverError as { code?: string };
  return code && /^2[23]/.test(code) ? `database error ${code}` : null;
}
