import { describe, expect } from 'vitest';

import { assertSingle } from '#lib/server/assert.ts';
import { UnexpectedRowCountDatabaseError } from '#lib/server/database/errors.ts';
import { test } from '#lib/server/database/fixture.ts';
import type { Transaction } from '#lib/server/database/models/index.ts';
import * as schema from '#lib/server/database/models/schema.ts';

import { saveDiscordThread } from './confession-thread.ts';

describe(saveDiscordThread, () => {
	test('saves the same Discord thread for two confessions', async ({ tx, channel }) => {
		expect.assertions(1);
		const first = await insertConfession(tx, channel.id, 1n);
		const second = await insertConfession(tx, channel.id, 2n);

		await tx.insert(schema.confessionThread).values([
			{ confessionInternalId: first, title: 'First' },
			{ confessionInternalId: second, title: 'Second' },
		]);
		await saveDiscordThread(tx, first, 600n);
		await saveDiscordThread(tx, second, 600n);
		await expect(
			tx.select().from(schema.confessionThread).orderBy(schema.confessionThread.title),
		).resolves.toStrictEqual([
			{ confessionInternalId: first, title: 'First', threadId: 600n },
			{ confessionInternalId: second, title: 'Second', threadId: 600n },
		]);
	});

	test('rejects a confession that has no thread', async ({ tx, channel }) => {
		expect.assertions(1);
		const internalId = await insertConfession(tx, channel.id, 1n);

		await expect(saveDiscordThread(tx, internalId, 600n)).rejects.toThrow(
			new UnexpectedRowCountDatabaseError(0),
		);
	});
});

async function insertConfession(tx: Transaction, channelId: bigint, confessionId: bigint) {
	const { internalId } = assertSingle(
		await tx
			.insert(schema.confession)
			.values({
				channelId,
				confessionId,
				createdAt: new Date(),
				authorId: 400n,
				content: 'hello world',
			})
			.returning(),
	);
	return internalId;
}
