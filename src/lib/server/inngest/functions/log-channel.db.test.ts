import { describe, expect } from 'vitest';

import { test } from '#lib/server/database/fixture.ts';
import { channel as channelTable } from '#lib/server/database/models/schema.ts';

import { resetLogChannel } from './log-channel.ts';

describe(resetLogChannel, () => {
	test('resets only the given channel', async ({ tx, channel }) => {
		expect.assertions(2);
		const other = { ...channel, id: 301n };

		await tx.insert(channelTable).values(other);
		await expect(resetLogChannel(tx, channel.id)).resolves.toBe(true);
		await expect(
			tx.select().from(channelTable).orderBy(channelTable.id),
		).resolves.toStrictEqual([{ ...channel, logChannelId: null }, other]);
	});

	test('reports a channel that was never set up', async ({ tx }) => {
		expect.assertions(1);

		await expect(resetLogChannel(tx, 300n)).resolves.toBe(false);
	});
});
