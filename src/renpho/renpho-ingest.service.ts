import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { DataSource, type EntityManager } from 'typeorm';
import { ApiError } from '../common/api-error';
import { toLocalDay } from '../common/local-day';
import { DailyRefreshService } from '../daily/daily-refresh.service';
import { WorkoutsRepository } from '../workouts/workouts.repository';
import { InvalidRenphoCsvError, parseRenphoCsv, type ParsedRenphoCsv } from './renpho-csv';
import type { RenphoUploadDto } from './renpho.dto';
import { RenphoRepository } from './renpho.repository';

/** The file as text, or null when `body_text` cannot keep it: not UTF-8, or with a NUL character. */
function decodeText(file: Buffer): string | null {
  try {
    const text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(file);
    return text.includes('\0') ? null : text;
  } catch {
    return null;
  }
}

function invalidFile(message: string, details?: string[]): ApiError {
  return new ApiError('INVALID_PAYLOAD', HttpStatus.UNPROCESSABLE_ENTITY, message, undefined, details);
}

/**
 * The upload of the scale CSV (M8 design 5.4): store raw → read → upsert → source status →
 * rebuild the daily table. The raw row is written first and on its own, so a file that fails is
 * kept with its error (D13). Logs have counts only, never a value or a line of the file.
 */
@Injectable()
export class RenphoIngestService {
  private readonly logger = new Logger(RenphoIngestService.name);

  constructor(
    private readonly db: DataSource,
    private readonly workouts: WorkoutsRepository,
    private readonly renpho: RenphoRepository,
    private readonly daily: DailyRefreshService,
  ) {}

  async upload(userId: string, file: Buffer): Promise<RenphoUploadDto> {
    const text = decodeText(file);
    if (text === null) {
      await this.recordError(userId, 'INVALID_PAYLOAD');
      this.logger.warn('renpho csv: INVALID_PAYLOAD, not text');
      throw invalidFile('The file is not UTF-8 text');
    }
    const raw = await this.workouts.storeRawText(userId, 'renpho_csv', 'csv', text);
    if (raw.processed) {
      // The last upload was a good file, so the error ends (D13); nothing new arrived, so the date does not move.
      await this.db.query(`UPDATE source_status SET last_error = NULL WHERE user_id = $1 AND source = 'renpho'`, [userId]);
      return { rowsRead: 0, rowsSkipped: 0, stored: 0, duplicate: 0, from: null, to: null, duplicateFile: true };
    }

    let summary: RenphoUploadDto;
    try {
      const csv = parseRenphoCsv(text, new Date());
      // A file that brings nothing is not an upload: it must not count as data received.
      if (!csv.weighIns.length) throw new InvalidRenphoCsvError('No usable weigh-in', []);
      summary = await this.db.transaction((tx) => this.store(tx, userId, raw.id, csv));
    } catch (error) {
      const invalid = error instanceof InvalidRenphoCsvError;
      await this.recordFailure(userId, raw.id, (error as Error).message, invalid ? 'INVALID_PAYLOAD' : 'INTERNAL');
      if (!invalid) throw error;
      this.logger.warn(`renpho csv: INVALID_PAYLOAD (raw ${raw.id})`);
      const { missingHeaders } = error;
      throw missingHeaders.length
        ? invalidFile('The file is not the scale CSV', missingHeaders)
        : invalidFile('The file has no weigh-in that can be read');
    }
    await this.daily.refresh(userId, { changed: true });

    this.logger.log(
      `renpho csv: ${summary.rowsRead} rows, ${summary.rowsSkipped} skipped, ` +
        `${summary.stored} stored, ${summary.duplicate} duplicate`,
    );
    return summary;
  }

  private async store(tx: EntityManager, userId: string, rawId: string, csv: ParsedRenphoCsv): Promise<RenphoUploadDto> {
    const instants = csv.weighIns.map((weighIn) => weighIn.measuredAt);
    const existing = await this.renpho.existingInstants(tx, userId, instants);
    await this.renpho.upsert(tx, userId, csv.weighIns, rawId);
    await tx.query('UPDATE raw_payloads SET processed_at = now(), error = NULL WHERE id = $1', [rawId]);
    await tx.query(
      `INSERT INTO source_status (user_id, source, last_data_at) VALUES ($1, 'renpho', now())
       ON CONFLICT (user_id, source) DO UPDATE SET last_data_at = now(), last_error = NULL`,
      [userId],
    );
    const localDays = instants.map(toLocalDay).sort();
    return {
      rowsRead: csv.rowsRead,
      rowsSkipped: csv.rowsSkipped,
      stored: instants.length - existing.size,
      duplicate: existing.size + csv.repeatedRows,
      from: localDays[0] ?? null,
      to: localDays.at(-1) ?? null,
      duplicateFile: false,
    };
  }

  /** Keeps the error with the raw row and on the source. It never throws: the upload's own error is the one to report. */
  private async recordFailure(userId: string, rawId: string, message: string, errorCode: 'INVALID_PAYLOAD' | 'INTERNAL'): Promise<void> {
    try {
      await this.db.query('UPDATE raw_payloads SET error = $2 WHERE id = $1', [rawId, message]);
      await this.recordError(userId, errorCode);
    } catch {
      // Nothing of that error goes to the log: a database error can quote what it was writing.
      this.logger.error(`renpho csv: could not record the failure (raw ${rawId})`);
    }
  }

  private async recordError(userId: string, errorCode: 'INVALID_PAYLOAD' | 'INTERNAL'): Promise<void> {
    await this.db.query(
      `INSERT INTO source_status (user_id, source, last_error, last_error_at) VALUES ($1, 'renpho', $2, now())
       ON CONFLICT (user_id, source) DO UPDATE SET last_error = $2, last_error_at = now()`,
      [userId, errorCode],
    );
  }
}
