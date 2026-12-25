import process from 'node:process';

import { POSTGRES_DATABASE_URL, SPECTRO_DATABASE_DRIVER } from '$app/env/private';

import { UnreachableCodeError } from '#lib/server/assert.ts';
import { Tracer } from '#lib/server/telemetry/tracer.ts';

import * as schema from './models/schema.ts';

const SERVICE_NAME = 'database';
const tracer = Tracer.byName(SERVICE_NAME);

export type Database = typeof db;
export type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];
export const db = await init();

async function init() {
	// eslint-disable-next-line slopstopper/prefer-switch -- Separate branches let the static driver tree-shake the unused one.
	if (SPECTRO_DATABASE_DRIVER === 'pg') {
		const [{ drizzle }, { Pool }] = await Promise.all([
			import('drizzle-orm/node-postgres'),
			import('pg'),
		]);
		const pool = new Pool({ connectionString: POSTGRES_DATABASE_URL });
		// eslint-disable-next-line @typescript-eslint/no-misused-promises, @typescript-eslint/strict-void-return -- The emitter ignores the returned promise.
		process.once('sveltekit:shutdown', async () => {
			await tracer.asyncSpan('shutdown-pg-database', async () => {
				await pool.end();
			});
		});
		return drizzle(pool, { schema });
	}

	// eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- Kept so the static driver tree-shakes the unused branch.
	if (SPECTRO_DATABASE_DRIVER === 'neon') {
		const [{ drizzle }, { Pool }] = await Promise.all([
			import('drizzle-orm/neon-serverless'),
			import('@neondatabase/serverless'),
		]);
		const pool = new Pool({ connectionString: POSTGRES_DATABASE_URL });
		// eslint-disable-next-line @typescript-eslint/no-misused-promises, @typescript-eslint/strict-void-return -- The emitter ignores the returned promise.
		process.once('sveltekit:shutdown', async () => {
			await tracer.asyncSpan('shutdown-neon-database', async () => {
				await pool.end();
			});
		});
		return drizzle(pool, { schema });
	}

	return UnreachableCodeError.throwNew();
}
export type Interface = Database | Transaction;
