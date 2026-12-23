import type { EntityManager } from 'typeorm';

/**
 * What a repository needs to write: the DataSource, which Nest injects, or the transaction of a
 * caller that wants several repositories to succeed or fail together.
 */
export type Db = Pick<EntityManager, 'query' | 'transaction'>;
