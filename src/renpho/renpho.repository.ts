import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import type { RenphoWeighIn } from './renpho-csv';

/** The scale's own table. Both methods run in the caller's transaction. */
@Injectable()
export class RenphoRepository {
  /** Of the given instants, the ones the user already has, as ISO strings. */
  async existingInstants(tx: EntityManager, userId: string, instants: Date[]): Promise<Set<string>> {
    const rows: { measuredAt: Date }[] = await tx.query(
      `SELECT DISTINCT measured_at AS "measuredAt" FROM renpho_measurements
        WHERE user_id = $1 AND measured_at = ANY($2::timestamptz[])`,
      [userId, instants],
    );
    return new Set(rows.map((row) => row.measuredAt.toISOString()));
  }

  async upsert(tx: EntityManager, userId: string, weighIns: RenphoWeighIn[], rawId: string): Promise<void> {
    const rows = weighIns.flatMap(({ measuredAt, values }) =>
      Object.entries(values).map(([metric, value]) => ({ measuredAt, metric, value })),
    );
    await tx.query(
      `INSERT INTO renpho_measurements (user_id, measured_at, metric, value, raw_payload_id)
       SELECT $1, "measuredAt", metric, value, $2
         FROM jsonb_to_recordset($3::jsonb) AS r("measuredAt" timestamptz, metric text, value numeric)
       ON CONFLICT (user_id, measured_at, metric) DO UPDATE SET
         value = EXCLUDED.value, raw_payload_id = EXCLUDED.raw_payload_id`,
      [userId, rawId, JSON.stringify(rows)],
    );
  }
}
