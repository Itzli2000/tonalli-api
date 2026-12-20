import {
  HevyRateLimitedError,
  HevyRequestError,
  HevyUnauthorizedError,
  HevyUnavailableError,
} from './hevy.errors';
import type {
  HevyExerciseTemplate,
  HevyPage,
  HevyUserInfo,
  HevyWorkout,
  HevyWorkoutEvent,
} from './hevy.types';

const BASE_URL = 'https://api.hevyapp.com';
/** Hevy's maximum page sizes (OpenAPI): 10 for workouts and events, 100 for templates. */
const WORKOUTS_PAGE_SIZE = 10;
const TEMPLATES_PAGE_SIZE = 100;
/** Waits before each retry on a 5xx or a network error: 1 s, 4 s, 16 s. */
const RETRY_DELAYS_MS = [1000, 4000, 16000];

type FetchFn = (input: string | URL, init?: RequestInit) => Promise<Response>;
type SleepFn = (ms: number) => Promise<void>;

/** Calls to Hevy's API with one user's key. */
export interface HevyApi {
  userInfo(): Promise<HevyUserInfo>;
  workoutsPage(page: number): Promise<HevyPage<'workouts', HevyWorkout>>;
  eventsPage(since: Date, page: number): Promise<HevyPage<'events', HevyWorkoutEvent>>;
  templatesPage(page: number): Promise<HevyPage<'exercise_templates', HevyExerciseTemplate>>;
  template(id: string): Promise<HevyExerciseTemplate>;
}

export class HevyClient {
  constructor(
    private readonly fetchFn: FetchFn = (input, init) => fetch(input, init),
    private readonly sleep: SleepFn = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  ) {}

  forKey(apiKey: string): HevyApi {
    const get = <T>(path: string, query: Record<string, string> = {}) => this.get<T>(apiKey, path, query);
    return {
      // The only endpoint that wraps its answer: { data: { id, username, … } }.
      userInfo: async () => (await get<{ data: HevyUserInfo }>('/v1/user/info')).data,
      workoutsPage: (page) => get('/v1/workouts', { page: String(page), pageSize: String(WORKOUTS_PAGE_SIZE) }),
      eventsPage: (since, page) =>
        get('/v1/workouts/events', {
          page: String(page),
          pageSize: String(WORKOUTS_PAGE_SIZE),
          since: since.toISOString(),
        }),
      templatesPage: (page) =>
        get('/v1/exercise_templates', { page: String(page), pageSize: String(TEMPLATES_PAGE_SIZE) }),
      template: (id) => get(`/v1/exercise_templates/${encodeURIComponent(id)}`),
    };
  }

  private async get<T>(apiKey: string, path: string, query: Record<string, string>): Promise<T> {
    const url = new URL(path, BASE_URL);
    for (const [name, value] of Object.entries(query)) url.searchParams.set(name, value);

    let lastFailure = '';
    for (let attempt = 0; attempt <= RETRY_DELAYS_MS.length; attempt++) {
      if (attempt > 0) await this.sleep(RETRY_DELAYS_MS[attempt - 1]);

      let response: Response;
      try {
        response = await this.fetchFn(url, { headers: { 'api-key': apiKey, accept: 'application/json' } });
      } catch {
        lastFailure = 'network error';
        continue;
      }

      if (response.ok) return (await response.json()) as T;
      // Error bodies are plain text (e.g. "InvalidApiKey"): decide by status, never parse them.
      if (response.status === 401 || response.status === 403) throw new HevyUnauthorizedError(path);
      if (response.status === 429) throw new HevyRateLimitedError(path);
      if (response.status < 500) throw new HevyRequestError(path, response.status);
      lastFailure = `status ${response.status}`;
    }
    throw new HevyUnavailableError(path, lastFailure);
  }
}
