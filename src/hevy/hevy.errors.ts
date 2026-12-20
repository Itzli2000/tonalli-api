// Messages carry the path and the status only: never the key, never Hevy's response body.

/** Hevy rejected the key (401 or 403). Not retried: a new key is needed. */
export class HevyUnauthorizedError extends Error {
  constructor(path: string) {
    super(`Hevy rejected the key for ${path}`);
    this.name = 'HevyUnauthorizedError';
  }
}

/** Hevy answered 429. Not retried: its window is 5 minutes and it sends no Retry-After. */
export class HevyRateLimitedError extends Error {
  constructor(path: string) {
    super(`Hevy rate limit reached on ${path}`);
    this.name = 'HevyRateLimitedError';
  }
}

/** Hevy kept failing (5xx or network) after every retry. */
export class HevyUnavailableError extends Error {
  constructor(path: string, cause: string) {
    super(`Hevy unavailable on ${path} after retries (${cause})`);
    this.name = 'HevyUnavailableError';
  }
}

/** Any other 4xx, such as 404 for an unknown template. Not retried. */
export class HevyRequestError extends Error {
  constructor(
    path: string,
    readonly status: number,
  ) {
    super(`Hevy answered ${status} on ${path}`);
    this.name = 'HevyRequestError';
  }
}
