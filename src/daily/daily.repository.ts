import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { yesterdayInMexicoCity } from './yesterday';

/** First day strength is logged in Hevy; before it, those sessions exist only on the watch (tech spec 10). */
const HEVY_SINCE = '2026-04-18';

// One row per day in the range, with data or not. Each block is reduced to one row per day before
// the join, so joining another block can never multiply rows.
const INSERT_DAYS = `
  INSERT INTO daily_summary (user_id, day, weight_kg, body_fat_pct, lean_mass_kg,
                             active_kcal, basal_kcal, total_kcal, steps, exercise_min,
                             sleep_min, resting_hr, hrv_sdnn, vo2max, workouts, strength_sessions, has_watch_data)
  WITH morning AS (
    -- Rule 1: the first measurement before 12:00 local, for each metric.
    SELECT DISTINCT ON (local_day, metric) local_day AS day, metric, value
      FROM body_measurements
     WHERE user_id = $1 AND local_day BETWEEN $2 AND $3
       AND (measured_at AT TIME ZONE 'America/Mexico_City')::time < '12:00'
     ORDER BY local_day, metric, measured_at
  ), body AS (
    SELECT day,
           max(value) FILTER (WHERE metric = 'weight_kg')    AS weight_kg,
           max(value) FILTER (WHERE metric = 'body_fat_pct') AS body_fat_pct,
           max(value) FILTER (WHERE metric = 'lean_mass_kg') AS lean_mass_kg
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
    -- Strength session: a Hevy workout, or a watch strength workout from before Hevy.
    SELECT local_day AS day, count(*) AS workouts,
           count(*) FILTER (WHERE origin = 'hevy'
                               OR (activity_type = 'strength' AND source_name IS DISTINCT FROM 'Hevy'
                                   AND local_day < '${HEVY_SINCE}')) AS strength_sessions
      FROM effective_workouts
     WHERE user_id = $1 AND local_day BETWEEN $2 AND $3
     GROUP BY local_day
  )
  SELECT $1, d.day, b.weight_kg, b.body_fat_pct, b.lean_mass_kg,
         m.active_kcal, m.basal_kcal, m.active_kcal + m.basal_kcal, -- null if either is missing
         round(m.steps), round(m.exercise_min),
         s.asleep_min, m.resting_hr, m.hrv_sdnn, m.vo2max,
         coalesce(t.workouts, 0), coalesce(t.strength_sessions, 0), coalesce(m.has_watch_data, false)
    FROM (SELECT generate_series($2::date, $3::date, interval '1 day')::date AS day) d
    LEFT JOIN body b USING (day)
    LEFT JOIN metrics m USING (day)
    LEFT JOIN sleep_nights s ON s.user_id = $1 AND s.wake_day = d.day
    LEFT JOIN training t USING (day)
  RETURNING day`;

@Injectable()
export class DailyRepository {
  constructor(private readonly db: DataSource) {}

  /**
   * Deletes and recomputes the days from `from` to `to` (YYYY-MM-DD, both included), never past
   * yesterday. Returns how many days it wrote.
   */
  async rebuildDays(userId: string, from: string, to: string, now = new Date()): Promise<number> {
    const yesterday = yesterdayInMexicoCity(now);
    const until = to < yesterday ? to : yesterday;
    if (from > until) return 0;
    return this.db.transaction(async (tx) => {
      // One rebuild per user at a time: two at once would both delete and then both insert the same
      // days. The lock is released when the transaction ends.
      await tx.query(`SELECT pg_advisory_xact_lock(hashtext('daily-rebuild:' || $1))`, [userId]);
      await tx.query('DELETE FROM daily_summary WHERE user_id = $1 AND day BETWEEN $2 AND $3', [userId, from, until]);
      const written: unknown[] = await tx.query(INSERT_DAYS, [userId, from, until]);
      return written.length;
    });
  }

  /** From the first day with any data, or already in the table, to yesterday. Returns how many days it wrote. */
  async rebuildAll(userId: string, now = new Date()): Promise<number> {
    const [{ first }]: { first: string | null }[] = await this.db.query(
      `SELECT min(day)::text AS first FROM (
         SELECT min(day) AS day FROM daily_metric_values WHERE user_id = $1
         UNION ALL SELECT min(local_day) FROM body_measurements WHERE user_id = $1
         UNION ALL SELECT min(wake_day) FROM sleep_nights WHERE user_id = $1
         UNION ALL SELECT min(local_day) FROM workouts WHERE user_id = $1
         UNION ALL SELECT min(day) FROM daily_summary WHERE user_id = $1
       ) firsts`,
      [userId],
    );
    return first ? this.rebuildDays(userId, first, yesterdayInMexicoCity(now), now) : 0;
  }

  /** Whether the table already has yesterday's row. */
  async reachesYesterday(userId: string, now = new Date()): Promise<boolean> {
    const rows: unknown[] = await this.db.query('SELECT 1 FROM daily_summary WHERE user_id = $1 AND day = $2', [
      userId,
      yesterdayInMexicoCity(now),
    ]);
    return rows.length > 0;
  }
}
