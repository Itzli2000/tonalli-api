import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC = 'isPublic';

/** Marks a route that needs no session (health check, login, ingestion). */
export const Public = () => SetMetadata(IS_PUBLIC, true);
