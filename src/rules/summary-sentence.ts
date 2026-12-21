export interface SummaryInput {
  /** This week's average weight minus the one 4 weeks earlier. */
  weightDeltaKg4w: number | null;
  /** Nights under the goal in the last 7; null if any of them has no data. */
  shortSleepNights7: number | null;
  sleepGoalMin: number;
  strengthThisMonth: number | null;
}

const NIGHTS = ['', 'una', 'dos', 'tres', 'cuatro', 'cinco', 'seis'];

function weightText(deltaKg: number): string {
  const kg = Math.round(Math.abs(deltaKg) * 10) / 10;
  if (kg === 0) return 'Tu peso se mantuvo en cuatro semanas.';
  return `${deltaKg < 0 ? 'Bajaste' : 'Subiste'} ${kg} kg en cuatro semanas.`;
}

function sleepText(nights: number, goalMin: number): string {
  const hours = Math.floor(goalMin / 60);
  const minutes = goalMin % 60;
  const goal = minutes ? `${hours} h ${minutes} min` : `${hours} horas`;
  if (nights === 0) return `Dormiste ${goal} o más las últimas siete noches.`;
  if (nights === 7) return `Dormiste menos de ${goal} las últimas siete noches.`;
  return `Dormiste menos de ${goal} ${NIGHTS[nights]} de las últimas siete noches.`;
}

function strengthText(sessions: number): string {
  if (sessions === 0) return 'Aún no llevas sesiones de fuerza este mes.';
  return sessions === 1
    ? 'Llevas una sesión de fuerza este mes.'
    : `Llevas ${sessions} sesiones de fuerza este mes.`;
}

/** The sentence at the top of Inicio, in Spanish because the user reads it. What is null is left out. */
export function summarySentence(input: SummaryInput): string {
  const { weightDeltaKg4w, shortSleepNights7, sleepGoalMin, strengthThisMonth } = input;
  const parts: string[] = [];
  if (weightDeltaKg4w !== null) parts.push(weightText(weightDeltaKg4w));
  if (shortSleepNights7 !== null) parts.push(sleepText(shortSleepNights7, sleepGoalMin));
  if (strengthThisMonth !== null) parts.push(strengthText(strengthThisMonth));
  return parts.length ? parts.join(' ') : 'Aún no hay datos suficientes para un resumen.';
}
