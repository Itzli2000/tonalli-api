/**
 * First local day that belongs to Health Auto Export; earlier days belong to the XML history
 * (M5 plan, "Cutover"). Health Auto Export resends its last 7 days on every run, so both sources
 * can bring the same day: this date decides, never the order of arrival.
 */
export const HEALTH_CUTOVER = '2026-12-18';
