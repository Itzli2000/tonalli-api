import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { SourceName } from '../sources/source-state';
import type { DataSourceSummaryDto, DataSummaryDto } from './data-summary.dto';

/**
 * What each source has stored (polish design 10.1), read from the clean tables: daily_summary also has
 * rows for days without data. $1 is the user; `local_day`, `day` and `wake_day` are already Mexico City days.
 */
const QUERIES: Record<SourceName, string> = {
  // UNION, so a day in several tables counts once.
  health: `
    SELECT count(*)::int AS count, min(day)::text AS "firstDay", max(day)::text AS "lastDay"
      FROM (SELECT day FROM daily_metric_values WHERE user_id = $1
            UNION SELECT local_day FROM body_measurements WHERE user_id = $1
            UNION SELECT wake_day FROM sleep_nights WHERE user_id = $1
            UNION SELECT local_day FROM workouts
                   WHERE user_id = $1 AND origin = 'apple_health' AND deleted_at IS NULL) days`,
  hevy: `
    SELECT count(*)::int AS count, min(local_day)::text AS "firstDay", max(local_day)::text AS "lastDay"
      FROM workouts WHERE user_id = $1 AND origin = 'hevy' AND deleted_at IS NULL`,
  // A weigh-in is one row per metric with the same measured_at.
  renpho: `
    SELECT count(DISTINCT measured_at)::int AS count,
           (min(measured_at) AT TIME ZONE 'America/Mexico_City')::date::text AS "firstDay",
           (max(measured_at) AT TIME ZONE 'America/Mexico_City')::date::text AS "lastDay"
      FROM renpho_measurements WHERE user_id = $1`,
};

@Injectable()
export class DataSummaryService {
  constructor(private readonly db: DataSource) {}

  async summary(userId: string): Promise<DataSummaryDto> {
    const sources = await Promise.all([
      this.source('health', userId),
      this.source('hevy', userId),
      this.source('renpho', userId),
    ]);
    const firstDays = sources.flatMap(({ firstDay }) => firstDay ?? []);
    return { firstDay: firstDays.sort()[0] ?? null, sources };
  }

  private async source(source: SourceName, userId: string): Promise<DataSourceSummaryDto> {
    const [row] = await this.db.query<Omit<DataSourceSummaryDto, 'source'>[]>(QUERIES[source], [userId]);
    return { source, ...row };
  }
}
