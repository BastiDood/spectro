import { describe, expect } from 'vitest';

import { test } from '#lib/server/database/fixture.ts';
import { guild } from '#lib/server/database/models/schema.ts';

import { handleApplicationAuthorized } from './application-authorized.ts';

const INSTALLED_AT = new Date('2026-05-15T00:00:00.000Z');
const REINSTALLED_AT = new Date('2026-06-15T00:00:00.000Z');

describe(handleApplicationAuthorized, () => {
	test('keeps the confession numbers of a server that installs Spectro again', async ({ tx }) => {
		expect.assertions(2);

		await handleApplicationAuthorized(tx, INSTALLED_AT, '100');
		await expect(tx.select().from(guild)).resolves.toStrictEqual([
			{ id: 100n, createdAt: INSTALLED_AT, lastConfessionId: 0n },
		]);

		await tx.update(guild).set({ lastConfessionId: 42n });
		await handleApplicationAuthorized(tx, REINSTALLED_AT, '100');
		await expect(tx.select().from(guild)).resolves.toStrictEqual([
			{ id: 100n, createdAt: INSTALLED_AT, lastConfessionId: 42n },
		]);
	});
});
