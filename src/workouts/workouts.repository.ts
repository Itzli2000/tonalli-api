import { Injectable } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { DataSource } from 'typeorm';
import type { TemplateRow, WorkoutRows } from '../hevy/hevy-mapper';

export type HevyRawKind = 'workout' | 'event' | 'template';

/** Writes Hevy workouts with plain SQL: every write here is an upsert by a natural key. */
@Injectable()
export class WorkoutsRepository {
  constructor(private readonly db: DataSource) {}

  /**
   * Stores a Hevy page as received. The same body twice is stored once (tech spec, rule 10):
   * `duplicate` tells the caller it already had it.
   */
  async storeRaw(userId: string, kind: HevyRawKind, body: unknown): Promise<{ id: string; duplicate: boolean }> {
    const text = JSON.stringify(body);
    const sha256 = createHash('sha256').update(text).digest('hex');
    const inserted: { id: string }[] = await this.db.query(
      `INSERT INTO raw_payloads (user_id, source, kind, content_sha256, body)
       VALUES ($1, 'hevy', $2, $3, $4::jsonb)
       ON CONFLICT (user_id, source, content_sha256) DO NOTHING
       RETURNING id`,
      [userId, kind, sha256, text],
    );
    if (inserted.length) return { id: inserted[0].id, duplicate: false };
    const [existing]: { id: string }[] = await this.db.query(
      `SELECT id FROM raw_payloads WHERE user_id = $1 AND source = 'hevy' AND content_sha256 = $2`,
      [userId, sha256],
    );
    return { id: existing.id, duplicate: true };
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
}
