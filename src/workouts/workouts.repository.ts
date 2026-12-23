import { Inject, Injectable } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { DataSource } from 'typeorm';
import { toLocalDay } from '../common/local-day';
import type { Db } from '../database/db';
import type { HealthWorkoutRow } from '../health-data/health-rows';
import type { TemplateRow, WorkoutRows } from '../hevy/hevy-mapper';

export type RawSource = 'hevy' | 'health_auto_export' | 'health_history' | 'renpho_csv';
export type RawKind = 'workout' | 'event' | 'template' | 'aggregated' | 'samples' | 'day_batch' | 'csv';

/** A row of raw_payloads: its id, and when that body arrived for the first time. */
export interface StoredRaw {
  id: string;
  receivedAt: Date;
}

// Health's copy of a Hevy workout points to the non-deleted Hevy workout whose time overlaps (rule 7).
const OVERLAPPING_HEVY_WORKOUT = `(
  SELECT v.id FROM workouts v
   WHERE v.user_id = h.user_id AND v.origin = 'hevy' AND v.deleted_at IS NULL
     AND tstzrange(v.started_at, v.ended_at) && tstzrange(h.started_at, h.ended_at)
   ORDER BY v.started_at LIMIT 1)`;

/** Writes workouts and raw payloads with plain SQL: every write here is an upsert by a natural key. */
@Injectable()
export class WorkoutsRepository {
  constructor(@Inject(DataSource) private readonly db: Db) {}

  /**
   * Stores a body (a Hevy page, a Health Auto Export submission, a history batch) as received. The same body twice is stored once (tech spec, rule 10):
   * `duplicate` tells the caller it already had it.
   */
  async storeRaw(userId: string, source: RawSource, kind: RawKind, body: unknown): Promise<StoredRaw & { duplicate: boolean }> {
    const text = JSON.stringify(body);
    const sha256 = createHash('sha256').update(text).digest('hex');
    const inserted: StoredRaw[] = await this.db.query(
      `INSERT INTO raw_payloads (user_id, source, kind, content_sha256, body)
       VALUES ($1, $2, $3, $4, $5::jsonb)
       ON CONFLICT (user_id, source, content_sha256) DO NOTHING
       RETURNING id, received_at AS "receivedAt"`,
      [userId, source, kind, sha256, text],
    );
    if (inserted.length) return { ...inserted[0], duplicate: false };
    const [existing]: StoredRaw[] = await this.db.query(
      `SELECT id, received_at AS "receivedAt" FROM raw_payloads WHERE user_id = $1 AND source = $2 AND content_sha256 = $3`,
      [userId, source, sha256],
    );
    return { ...existing, duplicate: true };
  }

  /**
   * `storeRaw` for a body that is not JSON: the text goes to `body_text` as it came. `processed`
   * says whether the earlier copy was cleaned fine, so a failed file can be read again (M8, D13).
   */
  async storeRawText(
    userId: string,
    source: Extract<RawSource, 'renpho_csv'>,
    kind: Extract<RawKind, 'csv'>,
    text: string,
  ): Promise<{ id: string; duplicate: boolean; processed: boolean }> {
    const sha256 = createHash('sha256').update(text).digest('hex');
    const inserted: { id: string }[] = await this.db.query(
      `INSERT INTO raw_payloads (user_id, source, kind, content_sha256, body_text)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (user_id, source, content_sha256) DO NOTHING
       RETURNING id`,
      [userId, source, kind, sha256, text],
    );
    if (inserted.length) return { id: inserted[0].id, duplicate: false, processed: false };
    const [existing]: { id: string; processed: boolean }[] = await this.db.query(
      `SELECT id, processed_at IS NOT NULL AS processed FROM raw_payloads
        WHERE user_id = $1 AND source = $2 AND content_sha256 = $3`,
      [userId, source, sha256],
    );
    return { id: existing.id, duplicate: true, processed: existing.processed };
  }

  async upsertTemplates(rows: TemplateRow[]): Promise<void> {
    if (!rows.length) return;
    await this.db.query(
      `INSERT INTO exercise_templates (id, title, type, primary_muscle, secondary_muscles, equipment, is_custom)
       SELECT id, title, type, "primaryMuscle", "secondaryMuscles", equipment, "isCustom"
         FROM jsonb_to_recordset($1::jsonb) AS t(id text, title text, type text, "primaryMuscle" text,
              "secondaryMuscles" text[], equipment text, "isCustom" boolean)
       ON CONFLICT (id) DO UPDATE SET
         title = EXCLUDED.title, type = EXCLUDED.type, primary_muscle = EXCLUDED.primary_muscle,
         secondary_muscles = EXCLUDED.secondary_muscles, equipment = EXCLUDED.equipment,
         is_custom = EXCLUDED.is_custom`,
      [JSON.stringify(rows)],
    );
  }

  /** Of the given template ids, the ones not stored yet. */
  async missingTemplateIds(ids: string[]): Promise<string[]> {
    if (!ids.length) return [];
    const unique = [...new Set(ids)];
    const known: { id: string }[] = await this.db.query('SELECT id FROM exercise_templates WHERE id = ANY($1)', [unique]);
    const knownIds = new Set(known.map((row) => row.id));
    return unique.filter((id) => !knownIds.has(id));
  }

  /**
   * Inserts or replaces one Hevy workout in a single transaction. An edit in Hevy replaces
   * every exercise and set (delete, then insert): simpler than comparing set by set, and the
   * raw layer keeps the previous version. An update also brings back a deleted workout.
   */
  async upsertHevyWorkout(userId: string, rows: WorkoutRows, rawPayloadId: string | null): Promise<void> {
    const w = rows.workout;
    await this.db.transaction(async (tx) => {
      const [{ id: workoutId }]: { id: string }[] = await tx.query(
        `INSERT INTO workouts (user_id, origin, external_id, activity_type, title, source_name,
                               started_at, ended_at, local_day, raw_payload_id)
         VALUES ($1, 'hevy', $2, $3, $4, $5, $6, $7, $8, $9)
         ON CONFLICT (user_id, origin, external_id) DO UPDATE SET
           activity_type = EXCLUDED.activity_type, title = EXCLUDED.title,
           source_name = EXCLUDED.source_name, started_at = EXCLUDED.started_at,
           ended_at = EXCLUDED.ended_at, local_day = EXCLUDED.local_day,
           raw_payload_id = EXCLUDED.raw_payload_id, deleted_at = NULL
         RETURNING id`,
        [userId, w.externalId, w.activityType, w.title, w.sourceName, w.startedAt, w.endedAt, w.localDay, rawPayloadId],
      );
      // ON DELETE CASCADE takes the sets with their exercises.
      await tx.query('DELETE FROM workout_exercises WHERE workout_id = $1', [workoutId]);

      for (const exercise of rows.exercises) {
        const [{ id: exerciseId }]: { id: string }[] = await tx.query(
          `INSERT INTO workout_exercises (workout_id, position, template_id, notes)
           VALUES ($1, $2, $3, $4) RETURNING id`,
          [workoutId, exercise.position, exercise.templateId, exercise.notes],
        );
        if (!exercise.sets.length) continue;
        await tx.query(
          `INSERT INTO workout_sets (workout_exercise_id, position, set_type, weight_kg, reps, duration_s, distance_m, rpe)
           SELECT $1, position, "setType", "weightKg", reps, "durationS", "distanceM", rpe
             FROM jsonb_to_recordset($2::jsonb) AS s(position int, "setType" text, "weightKg" numeric,
                  reps int, "durationS" int, "distanceM" numeric, rpe numeric)`,
          [exerciseId, JSON.stringify(exercise.sets)],
        );
      }
    });
  }

  /** A `deleted` event from Hevy: the row stays (and its raw history), it only leaves effective_workouts. */
  async markHevyWorkoutDeleted(userId: string, externalId: string, deletedAt: Date): Promise<void> {
    await this.db.query(
      `UPDATE workouts SET deleted_at = $3 WHERE user_id = $1 AND origin = 'hevy' AND external_id = $2`,
      [userId, externalId, deletedAt],
    );
  }

  /** Apple Health workouts, upserted by their Health id (or the XML's stable hash). */
  async upsertHealthWorkouts(userId: string, rows: HealthWorkoutRow[], rawPayloadId: string | null): Promise<void> {
    if (!rows.length) return;
    const withDay = rows.map((row) => ({ ...row, localDay: toLocalDay(row.startedAt) }));
    await this.db.query(
      `INSERT INTO workouts (user_id, origin, external_id, activity_type, source_name, started_at, ended_at,
                             local_day, active_kcal, avg_hr, max_hr, raw_payload_id)
       SELECT $1, 'apple_health', "externalId", "activityType", "sourceName", "startedAt", "endedAt",
              "localDay", "activeKcal", "avgHr", "maxHr", $2
         FROM jsonb_to_recordset($3::jsonb) AS r("externalId" text, "activityType" text, "sourceName" text,
              "startedAt" timestamptz, "endedAt" timestamptz, "localDay" date, "activeKcal" numeric,
              "avgHr" numeric, "maxHr" numeric)
       ON CONFLICT (user_id, origin, external_id) DO UPDATE SET
         activity_type = EXCLUDED.activity_type, source_name = EXCLUDED.source_name,
         started_at = EXCLUDED.started_at, ended_at = EXCLUDED.ended_at, local_day = EXCLUDED.local_day,
         active_kcal = EXCLUDED.active_kcal, avg_hr = EXCLUDED.avg_hr, max_hr = EXCLUDED.max_hr,
         raw_payload_id = EXCLUDED.raw_payload_id`,
      [userId, rawPayloadId, JSON.stringify(withDay)],
    );
  }

  /**
   * Points every Health copy of a Hevy workout to the Hevy workout it overlaps, or back to null
   * when there is none (deleted in Hevy). Computed from scratch each time, so it is safe to call
   * after any ingestion or sync, in any order. Returns how many rows changed.
   */
  async mergeHealthCopies(userId: string): Promise<number> {
    const [, changed]: [unknown, number] = await this.db.query(
      `UPDATE workouts h SET merged_into_id = ${OVERLAPPING_HEVY_WORKOUT}
        WHERE h.user_id = $1 AND h.origin = 'apple_health'
          AND h.source_name = 'Hevy' AND h.activity_type = 'strength'
          AND h.merged_into_id IS DISTINCT FROM ${OVERLAPPING_HEVY_WORKOUT}`,
      [userId],
    );
    return changed;
  }
}
