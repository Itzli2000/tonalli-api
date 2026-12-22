import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { UserSettings } from './user-settings';

/** Same values as the table's DEFAULTs, for a user who has not saved anything yet. */
const DEFAULTS: UserSettings = { sleepGoalMin: 420, stepsGoal: 10000, weightLimitKg: null, alertWeeks: 3, theme: 'system' };

// float8 because pg returns numeric columns as strings.
const SELECT_SETTINGS = `
  SELECT sleep_goal_min AS "sleepGoalMin", steps_goal AS "stepsGoal",
         weight_limit_kg::float8 AS "weightLimitKg", alert_weeks AS "alertWeeks", theme
    FROM user_settings WHERE user_id = $1`;

@Injectable()
export class UserSettingsRepository {
  constructor(private readonly db: DataSource) {}

  async get(userId: string): Promise<UserSettings> {
    const [row] = await this.db.query<UserSettings[]>(SELECT_SETTINGS, [userId]);
    return row ?? DEFAULTS;
  }

  /**
   * Changes only the fields present in the patch. `patch ? key` asks whether the field was sent,
   * which tells "clear the limit" (null) apart from "leave the limit alone" (missing).
   */
  async update(userId: string, patch: Partial<UserSettings>): Promise<UserSettings> {
    return this.db.transaction(async (tx) => {
      await tx.query('INSERT INTO user_settings (user_id) VALUES ($1) ON CONFLICT DO NOTHING', [userId]);
      await tx.query(
        `UPDATE user_settings SET
           sleep_goal_min  = CASE WHEN p.patch ? 'sleepGoalMin'  THEN (p.patch->>'sleepGoalMin')::int      ELSE sleep_goal_min  END,
           steps_goal      = CASE WHEN p.patch ? 'stepsGoal'     THEN (p.patch->>'stepsGoal')::int         ELSE steps_goal      END,
           weight_limit_kg = CASE WHEN p.patch ? 'weightLimitKg' THEN (p.patch->>'weightLimitKg')::numeric ELSE weight_limit_kg END,
           alert_weeks     = CASE WHEN p.patch ? 'alertWeeks'    THEN (p.patch->>'alertWeeks')::int        ELSE alert_weeks     END,
           theme           = CASE WHEN p.patch ? 'theme'         THEN p.patch->>'theme'                    ELSE theme           END,
           updated_at      = now()
         FROM (SELECT $2::jsonb AS patch) p
         WHERE user_id = $1`,
        [userId, JSON.stringify(patch)],
      );
      const [row] = await tx.query<UserSettings[]>(SELECT_SETTINGS, [userId]);
      return row;
    });
  }
}
