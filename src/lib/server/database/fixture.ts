import { fileURLToPath } from 'node:url';

import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { TransactionRollbackError } from 'drizzle-orm';
import { readMigrationFiles } from 'drizzle-orm/migrator';
import { drizzle } from 'drizzle-orm/pglite';
import { test as base } from 'vitest';

import type { Database, Transaction } from './models/index.ts';
import * as schema from './models/schema.ts';

const MIGRATIONS_FOLDER = fileURLToPath(import.meta.resolve('#drizzle'));

interface DatabaseFixtures {
	$worker: {
		/** An in-memory database with every migration applied. Test files in one worker share it. */
		db: Database;
	};
	$test: {
		/** Rolls back after each test. */
		tx: Transaction;
	};
}

export const test = base.extend<DatabaseFixtures>({
	db: [
		// eslint-disable-next-line no-empty-pattern -- Vitest requires a destructured first parameter.
		async ({}, use) => {
			await using client = await PGlite.create({ extensions: { pgcrypto } });
			// Drizzle's PGlite migrator rejects migrations that have several statements in one block.
			const migrations = readMigrationFiles({ migrationsFolder: MIGRATIONS_FOLDER });
			await client.exec(migrations.flatMap(({ sql }) => sql).join('\n'));
			await use(drizzle({ client, schema }));
		},
		{ scope: 'worker' },
	],
	async tx({ db }, use) {
		try {
			await db.transaction(async tx => {
				await use(tx);
				tx.rollback();
			});
		} catch (error) {
			if (!(error instanceof TransactionRollbackError)) throw error;
		}
	},
});
