import type { HistoryBatchDto } from '../../src/health-data/history-batch.dto';

export interface SendOptions {
  /** Base URL of the API, for example http://localhost:3000. */
  api: string;
  /** The ingestion token. It only goes in the Authorization header, never in a log or an error. */
  token: string;
  fetch: (url: string, init: RequestInit) => Promise<Response>;
  log: (line: string) => void;
}

export interface SendResult {
  sent: number;
  stored: number;
  duplicate: number;
}

interface Receipt {
  stored: boolean;
  duplicate: boolean;
}

// The answer's error code, when the body is the API's { error, message } shape.
async function errorCode(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as { error?: unknown };
    return typeof body.error === 'string' ? body.error : 'no error code';
  } catch {
    return 'no error code';
  }
}

/**
 * Posts the batches one by one, in month order, and stops at the first failure.
 * No retries: a rerun is safe because the API skips a body it already has (raw hash) and upserts the rows.
 */
export async function sendBatches(batches: HistoryBatchDto[], options: SendOptions): Promise<SendResult> {
  const url = new URL('/ingest/health-history', options.api).toString();
  const ordered = [...batches].sort((a, b) => a.month.localeCompare(b.month));
  const result: SendResult = { sent: 0, stored: 0, duplicate: 0 };

  for (const batch of ordered) {
    let response: Response;
    try {
      response = await options.fetch(url, {
        method: 'POST',
        headers: { authorization: `Bearer ${options.token}`, 'content-type': 'application/json' },
        body: JSON.stringify(batch),
      });
    } catch (error) {
      throw new Error(`${batch.month} failed: ${error instanceof Error ? error.message : 'network error'}`, {
        cause: error,
      });
    }
    if (response.status !== 200) {
      throw new Error(`${batch.month} failed: ${response.status} ${await errorCode(response)}`);
    }
    const receipt = (await response.json()) as Receipt;
    result.sent += 1;
    if (receipt.stored) result.stored += 1;
    if (receipt.duplicate) result.duplicate += 1;
    options.log(`${batch.month} ${receipt.duplicate ? 'duplicate' : 'stored'}`);
  }
  return result;
}
