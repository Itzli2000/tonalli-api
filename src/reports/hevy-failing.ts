/**
 * SQL condition over the Hevy row of source_status, with "now" as $2: the last sync failed, or none
 * has worked in 24 hours. Hevy is not judged by its data, because nobody trains every day (tech spec 8.5).
 */
export const HEVY_FAILING = `(last_error IS NOT NULL OR last_run_at < $2::timestamptz - interval '24 hours')`;
