import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';

import type * as schema from './schema.ts';

/** The only driver-specific result that queries may read. Drivers report no count for statements such as `SET`. */
interface QueryResultHKT extends PgQueryResultHKT {
	type: { rowCount?: number | null };
}

/** A client for any PostgreSQL driver. */
// eslint-disable-next-line slopstopper/no-ad-hoc-return-type -- A module namespace has no declaration to keep this type next to.
export type Database = PgDatabase<QueryResultHKT, typeof schema>;

/** Required by queries that must commit or roll back together. */
export type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0];

/** Lets the caller decide whether a query joins a transaction. */
export type Interface = Database | Transaction;
