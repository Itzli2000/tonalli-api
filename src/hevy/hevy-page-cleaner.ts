import type { StoredRaw, WorkoutsRepository } from '../workouts/workouts.repository';
import { mapTemplate, mapWorkout } from './hevy-mapper';
import type { HevyExerciseTemplate, HevyWorkout, HevyWorkoutEvent } from './hevy.types';

/**
 * Raw to clean for Hevy: one stored page into the clean tables. The sync and `raw:replay` both go
 * through here, so a rule cannot change in one and not in the other.
 */
export class HevyPageCleaner {
  constructor(
    private readonly workouts: WorkoutsRepository,
    private readonly userId: string,
    /** Called for each exercise a workout uses that is not in the catalog. */
    private readonly findTemplate: (id: string) => Promise<HevyExerciseTemplate>,
  ) {}

  async templatesPage(body: { exercise_templates: HevyExerciseTemplate[] }): Promise<{ templates: number }> {
    await this.workouts.upsertTemplates(body.exercise_templates.map(mapTemplate));
    return { templates: body.exercise_templates.length };
  }

  async workoutsPage(raw: StoredRaw, body: { workouts: HevyWorkout[] }): Promise<{ upserted: number }> {
    for (const workout of body.workouts) await this.upsert(workout, raw.id);
    return { upserted: body.workouts.length };
  }

  async eventsPage(raw: StoredRaw, body: { events: HevyWorkoutEvent[] }): Promise<{ upserted: number; deleted: number }> {
    const counts = { upserted: 0, deleted: 0 };
    for (const event of body.events) {
      if (event.type === 'updated') {
        await this.upsert(event.workout, raw.id);
        counts.upserted++;
      } else {
        // Without a date from Hevy, the day the event arrived: the clock would give another one in a replay.
        await this.workouts.markHevyWorkoutDeleted(this.userId, event.id, event.deleted_at ? new Date(event.deleted_at) : raw.receivedAt);
        counts.deleted++;
      }
    }
    return counts;
  }

  /** A workout may use an exercise created after the backfill: its template goes first. */
  private async upsert(workout: HevyWorkout, rawId: string): Promise<void> {
    const missing = await this.workouts.missingTemplateIds(workout.exercises.map((e) => e.exercise_template_id));
    if (missing.length) {
      const templates = [];
      for (const id of missing) templates.push(mapTemplate(await this.findTemplate(id)));
      await this.workouts.upsertTemplates(templates);
    }
    await this.workouts.upsertHevyWorkout(this.userId, mapWorkout(workout), rawId);
  }
}
