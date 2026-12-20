import type { Readable } from 'node:stream';
import { createStream } from 'sax';
import type { HistorySummarizer, XmlAttributes } from './summarize';

/**
 * Streams an Apple Health export into the summarizer. sax reads the file in chunks and emits one
 * event per tag, so a 1 GB export never sits in memory: only the current workout's statistics do.
 */
export async function readExport(input: Readable, summarizer: HistorySummarizer): Promise<void> {
  const xml = createStream(true);
  let workout: { attrs: XmlAttributes; statistics: XmlAttributes[] } | null = null;

  xml.on('opentag', (tag) => {
    const attrs = tag.attributes as XmlAttributes;
    if (tag.name === 'Record') summarizer.record(attrs);
    else if (tag.name === 'Workout') workout = { attrs, statistics: [] };
    else if (tag.name === 'WorkoutStatistics' && workout) workout.statistics.push(attrs);
  });
  xml.on('closetag', (name) => {
    if (name === 'Workout' && workout) {
      summarizer.workout(workout.attrs, workout.statistics);
      workout = null;
    }
  });

  // sax's stream is an old-style stream that never ends its readable side, so `pipeline` would
  // wait forever: we listen for its own `end` instead.
  await new Promise<void>((resolve, reject) => {
    input.on('error', reject);
    xml.on('error', reject);
    xml.on('end', resolve);
    input.pipe(xml);
  });
}
