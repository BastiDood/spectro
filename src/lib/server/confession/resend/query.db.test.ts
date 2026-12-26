import { describe, expect } from 'vitest';

import { test } from '#lib/server/database/fixture.ts';
import * as schema from '#lib/server/database/models/schema.ts';

import { loadResendConfession } from './query.ts';

const CONFESSION = {
	confessionId: 1n,
	createdAt: new Date('2026-05-15T00:00:00.000Z'),
	authorId: 400n,
};

describe(loadResendConfession, () => {
	test('finds a number only in the channel that has it', async ({ tx, channel }) => {
		expect.assertions(3);
		// Each server counts from one, so numbers repeat between servers.
		await tx.insert(schema.guild).values({ id: 101n, createdAt: new Date() });
		await tx.insert(schema.channel).values([
			{ id: 301n, guildId: 101n },
			{ id: 302n, guildId: channel.guildId },
		]);
		await tx.insert(schema.confession).values([
			{ ...CONFESSION, channelId: 301n, content: 'elsewhere' },
			{ ...CONFESSION, channelId: channel.id, content: 'here' },
			{ ...CONFESSION, channelId: channel.id, confessionId: 2n, content: 'next' },
		]);
		await expect(loadResendConfession(tx, channel.id, 1n)).resolves.toMatchObject({
			channelId: channel.id,
			content: 'here',
		});
		await expect(loadResendConfession(tx, 302n, 1n)).resolves.toBeUndefined();
		await expect(loadResendConfession(tx, channel.id, 3n)).resolves.toBeUndefined();
	});
});
