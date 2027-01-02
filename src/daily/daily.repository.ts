import { Inject, Injectable } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { toLocalDay } from '../common/local-day';
import type { Db } from '../database/db';

/** Rule 1, on a table with `measured_at`: only what was measured before 12:00 local counts. */
export const BEFORE_NOON = `(measured_at AT TIME ZONE 'America/Mexico_City')::time < '12:00'`;

/**
 * Rule 1, the order within a morning: the first one from 04:00 on. One made after midnight is still
 * the night before, so it counts only when that morning has no other.
 */
export const MORNING_ORDER = `(measured_at AT TIME ZONE 'America/Mexico_City')::time < '04:00', measured_at`;

/**
 * Held by whoever writes a user's daily rows: a rebuild, and the full deletion. Waits for the
 * other one; the lock is released when the transaction ends.
 */
export async function lockDailyRebuild(tx: EntityManager, userId: string): Promise<void> {
  await tx.query(`SELECT pg_advisory_xact_lock(hashtext('daily-rebuild:' || $1))`, [userId]);
}

// One row per day in the range, with data or not. Each block is reduced to one row per day before
// the join, so joining another block can never multiply rows.
const INSERT_DAYS = `
  INSERT INTO daily_summary (user_id, day, weight_kg, body_fat_pct, lean_mass_kg,
                             active_kcal, basal_kcal, total_kcal, steps, exercise_min,
                             sleep_min, resting_hr, hrv_sdnn, vo2max, workouts, strength_sessions, has_watch_data,
                             muscle_mass_kg, fat_mass_kg, visceral_fat)
  WITH scale AS (
    -- The scale's own table has no local_day, so the day comes from measured_at.
    SELECT (measured_at AT TIME ZONE 'America/Mexico_City')::date AS day, measured_at, metric, value
      FROM renpho_measurements
     WHERE user_id = $1
       AND metric IN ('weight_kg', 'body_fat_pct', 'lean_mass_kg', 'muscle_mass_kg', 'visceral_fat')
       AND measured_at >= ($2::date::timestamp AT TIME ZONE 'America/Mexico_City') - interval '1 day'
       AND measured_at <  (($3::date + 1)::timestamp AT TIME ZONE 'America/Mexico_City') + interval '1 day'
  ), morning AS (
    -- Rule 1: the first measurement of the morning, for each metric, in Health or in the scale's
    -- CSV. The same weigh-in can be in both (rule 9): at the same instant, Health's.
    SELECT DISTINCT ON (day, metric) day, metric, value
      FROM (SELECT local_day AS day, measured_at, metric, value, false AS from_csv
              FROM body_measurements WHERE user_id = $1
            UNION ALL
            SELECT day, measured_at, metric, value, true FROM scale) w
     WHERE day BETWEEN $2 AND $3
       AND ${BEFORE_NOON}
     ORDER BY day, metric, ${MORNING_ORDER}, from_csv
  ), body AS (
    SELECT day,
           max(value) FILTER (WHERE metric = 'weight_kg')      AS weight_kg,
           max(value) FILTER (WHERE metric = 'body_fat_pct')   AS body_fat_pct,
           max(value) FILTER (WHERE metric = 'lean_mass_kg')   AS lean_mass_kg,
           max(value) FILTER (WHERE metric = 'muscle_mass_kg') AS muscle_mass_kg,
           max(value) FILTER (WHERE metric = 'visceral_fat')   AS visceral_fat
      FROM morning GROUP BY day
  ), metrics AS (
    SELECT day,
           max(value) FILTER (WHERE metric = 'active_kcal')  AS active_kcal,
           max(value) FILTER (WHERE metric = 'basal_kcal')   AS basal_kcal,
           max(value) FILTER (WHERE metric = 'steps')        AS steps,
           max(value) FILTER (WHERE metric = 'exercise_min') AS exercise_min,
           max(value) FILTER (WHERE metric = 'resting_hr')   AS resting_hr,
           max(value) FILTER (WHERE metric = 'hrv_sdnn')     AS hrv_sdnn,
           max(value) FILTER (WHERE metric = 'vo2max')       AS vo2max,
           -- Only the watch measures the heart; steps and energy can come from the iPhone.
           bool_or(metric IN ('resting_hr', 'hrv_sdnn'))     AS has_watch_data
      FROM daily_metric_values
     WHERE user_id = $1 AND day BETWEEN $2 AND $3
     GROUP BY day
  ), training AS (
    -- Strength sessions are the day's Hevy workouts or, on a day without any, the strength workouts
    -- recorded with the watch. On a day with both, the watch one is most likely the same session.
    SELECT local_day AS day, count(*) AS workouts,
           coalesce(nullif(count(*) FILTER (WHERE origin = 'hevy'), 0),
                    count(*) FILTER (WHERE activity_type = 'strength' AND source_name IS DISTINCT FROM 'Hevy')
           ) AS strength_sessions
      FROM effective_workouts
     WHERE user_id = $1 AND local_day BETWEEN $2 AND $3
     GROUP BY local_day
  )
  SELECT $1, d.day, b.weight_kg, b.body_fat_pct, b.lean_mass_kg,
         m.active_kcal, m.basal_kcal, m.active_kcal + m.basal_kcal, -- null if either is missing
         round(m.steps), round(m.exercise_min),
         s.asleep_min, m.resting_hr, m.hrv_sdnn, m.vo2max,
         coalesce(t.workouts, 0), coalesce(t.strength_sessions, 0), coalesce(m.has_watch_data, false),
         b.muscle_mass_kg,
         round(b.weight_kg * b.body_fat_pct / 100, 2), -- null if either is missing
         b.visceral_fat
    FROM (SELECT generate_series($2::date, $3::date, interval '1 day')::date AS day) d
    LEFT JOIN body b USING (day)
    LEFT JOIN metrics m USING (day)
    LEFT JOIN sleep_nights s ON s.user_id = $1 AND s.wake_day = d.day
    LEFT JOIN training t USING (day)
  RETURNING day`;

@Injectable()
export class DailyRepository {
  constructor(@Inject(DataSource) private readonly db: Db) {}

  /**
   * Deletes and recomputes the days from `from` to `to` (YYYY-MM-DD, both included), never past
   * today. Returns how many days it wrote.
   */
  async rebuildDays(userId: string, from: string, to: string, now = new Date()): Promise<number> {
    const today = toLocalDay(now);
    const until = to < today ? to : today;
    if (from > until) return 0;
    return this.db.transaction(async (tx) => {
      // One rebuild per user at a time: two at once would both delete and then both insert the same
      // days.
      await lockDailyRebuild(tx, userId);
      await tx.query('DELETE FROM daily_summary WHERE user_id = $1 AND day BETWEEN $2 AND $3', [userId, from, until]);
      const written: unknown[] = await tx.query(INSERT_DAYS, [userId, from, until]);
      return written.length;
    });
  }

  /** From the first day with any data, or already in the table, to today. Returns how many days it wrote. */
  async rebuildAll(userId: string, now = new Date()): Promise<number> {
    const [{ first }]: { first: string | null }[] = await this.db.query(
      `SELECT min(day)::text AS first FROM (
         SELECT min(day) AS day FROM daily_metric_values WHERE user_id = $1
         UNION ALL SELECT min(local_day) FROM body_measurements WHERE user_id = $1
         UNION ALL SELECT min(wake_day) FROM sleep_nights WHERE user_id = $1
         UNION ALL SELECT min(local_day) FROM workouts WHERE user_id = $1
         UNION ALL SELECT min((measured_at AT TIME ZONE 'America/Mexico_City')::date) FROM renpho_measurements WHERE user_id = $1
         UNION ALL SELECT min(day) FROM daily_summary WHERE user_id = $1
       ) firsts`,
      [userId],
    );
    return first ? this.rebuildDays(userId, first, toLocalDay(now), now) : 0;
  }

  /** Whether the table already has today's row, and with it those of every day before. */
  async reachesToday(userId: string, now = new Date()): Promise<boolean> {
    const rows: unknown[] = await this.db.query('SELECT 1 FROM daily_summary WHERE user_id = $1 AND day = $2', [
      userId,
      toLocalDay(now),
    ]);
    return rows.length > 0;
  }
}
