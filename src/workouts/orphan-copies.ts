/**
 * SQL condition over effective_workouts that leaves out orphan copies: workouts Hevy wrote in Health
 * whose Hevy workout is not here, most likely because it was deleted.
 */
export const NOT_ORPHAN_COPY = `(origin = 'hevy' OR source_name IS DISTINCT FROM 'Hevy')`;
