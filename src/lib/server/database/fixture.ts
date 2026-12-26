import { fileURLToPath } from 'node:url';

import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { TransactionRollbackError } from 'drizzle-orm';
import { readMigrationFiles } from 'drizzle-orm/migrator';
import { drizzle } from 'drizzle-orm/pglite';
import { test as base } from 'vitest';

import { assertSingle } from '#lib/server/assert.ts';

import type { Database, Transaction } from './models/index.ts';
import * as schema from './models/schema.ts';

const MIGRATIONS_FOLDER = fileURLToPath(import.meta.resolve('#drizzle'));

// Vitest imports this module once per worker, before it times any test.
const client = await PGlite.create({ extensions: { pgcrypto } });

// Drizzle's PGlite migrator rejects migrations that have several statements in one block.
const migrations = readMigrationFiles({ migrationsFolder: MIGRATIONS_FOLDER });
await client.exec(migrations.flatMap(({ sql }) => sql).join('\n'));

interface DatabaseFixtures {
	$worker: {
		/** An in-memory database with every migration applied. Closes after the last database test. */
		db: Database;
	};
	$test: {
		/** Rolls back after each test. */
		tx: Transaction;
		/** A configured channel in a server without confessions. */
		channel: schema.Channel;
	};
}

export const test = base.extend<DatabaseFixtures>({
	db: [
		// eslint-disable-next-line no-empty-pattern -- Vitest requires a destructured first parameter.
		async ({}, use) => {
			await use(drizzle({ client, schema }));
			// Every `test.extend` runs this teardown again.
			if (!client.closed) await client.close();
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
	async channel({ tx }, use) {
		await tx.insert(schema.guild).values({ id: 100n, createdAt: new Date() });

		const channels = await tx
			.insert(schema.channel)
			.values({ id: 300n, guildId: 100n, logChannelId: 200n })
			.returning();

		await use(assertSingle(channels));
	},
});
