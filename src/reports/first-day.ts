import type { DataSource } from 'typeorm';

/** What makes a day count as data on each screen (design 5.2). Entrenos counts any row of daily_summary. */
const HAS_DATA = {
  body: 'weight_kg IS NOT NULL OR body_fat_pct IS NOT NULL OR muscle_mass_kg IS NOT NULL OR fat_mass_kg IS NOT NULL OR visceral_fat IS NOT NULL',
  activity: 'active_kcal IS NOT NULL OR total_kcal IS NOT NULL OR steps IS NOT NULL OR sleep_min IS NOT NULL',
  training: 'TRUE',
} as const;

export type Screen = keyof typeof HAS_DATA;

/** The first day with data of a screen, up to `asOf`; null without any. */
export async function firstDay(db: DataSource, userId: string, screen: Screen, asOf: string): Promise<string | null> {
  const [{ day }] = await db.query<{ day: string | null }[]>(
    `SELECT min(day)::text AS day FROM daily_summary WHERE user_id = $1 AND day <= $2 AND (${HAS_DATA[screen]})`,
    [userId, asOf],
  );
  return day;
}
