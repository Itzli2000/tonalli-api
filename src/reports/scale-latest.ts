import { DataSource } from 'typeorm';
import { BEFORE_NOON, MORNING_ORDER } from '../daily/daily.repository';
import { RENPHO_METRICS, type RenphoMetric } from '../renpho/renpho-csv';
import { latestWithChange } from '../rules/scale-latest';
import { type SourceRow, sourceState } from '../sources/source-state';
import type { ScaleLatestDto } from './body.dto';

/** These two already have their morning value in daily_summary, under the name of the metric. */
const IN_SUMMARY: RenphoMetric[] = ['muscle_mass_kg', 'visceral_fat'];

const WHOLE: RenphoMetric[] = ['bmr_kcal', 'metabolic_age'];

interface MetricDay {
  day: string;
  metric: RenphoMetric;
  value: number | null;
}

/**
 * The latest value of each scale metric up to `today`, included, and its change (design 6.2, D12). `source` is
 * the scale's row of source_status and `lastMeasuredAt` its latest weigh-in, as GET /sources has it. null without any weigh-in stored.
 */
export async function scaleLatest(
  db: DataSource,
  userId: string,
  today: string,
  source: SourceRow | null,
  lastMeasuredAt: Date | null,
  now: Date,
): Promise<ScaleLatestDto | null> {
  if (lastMeasuredAt === null) return null;

  const [summary, scale] = await Promise.all([
    db.query<({ day: string } & Record<string, number | null>)[]>(
      `SELECT day::text, ${IN_SUMMARY.map((metric) => `${metric}::float8`).join(', ')}
         FROM daily_summary WHERE user_id = $1 AND day <= $2`,
      [userId, today],
    ),
    // Rule 1: the first weigh-in of the morning of each local day, for each metric.
    db.query<MetricDay[]>(
      `SELECT DISTINCT ON (day, metric) day::text, metric, value::float8
         FROM (SELECT (measured_at AT TIME ZONE 'America/Mexico_City')::date AS day, measured_at, metric, value
                 FROM renpho_measurements
                WHERE user_id = $1 AND metric = ANY($3) AND ${BEFORE_NOON}) w
        WHERE w.day <= $2
        ORDER BY day, metric, ${MORNING_ORDER}`,
      [userId, today, RENPHO_METRICS.filter((metric) => !IN_SUMMARY.includes(metric))],
    ),
  ]);
  const days: MetricDay[] = [
    ...scale,
    ...summary.flatMap((row) => IN_SUMMARY.map((metric) => ({ day: row.day, metric, value: row[metric] }))),
  ];

  return {
    uploadedAt: source?.lastDataAt ?? null,
    lastMeasuredAt,
    // By age alone: a failed upload must not hide that the last good one is old (GET /sources answers error there).
    behind: sourceState(source && { ...source, lastError: null }, now) === 'behind',
    // The days above are the whole history up to today, not those of the period.
    muscleMassSince: summary.flatMap((row) => (row.muscle_mass_kg === null ? [] : [row.day])).sort()[0] ?? null,
    metrics: RENPHO_METRICS.map((key) => ({
      key,
      ...latestWithChange(days.filter(({ metric }) => metric === key), WHOLE.includes(key) ? 0 : 1),
    })),
  };
}
