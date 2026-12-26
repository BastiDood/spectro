import { describe, expect } from 'vitest';

import { test } from '#lib/server/database/fixture.ts';
import { channel as channelTable } from '#lib/server/database/models/schema.ts';

import { disableConfessionChannel } from './query.ts';

const DISABLED_AT = new Date('2026-05-15T00:00:00.000Z');

describe(disableConfessionChannel, () => {
	test('disables only the given channel', async ({ tx, channel }) => {
		expect.assertions(2);
		const other = { ...channel, id: 301n };

		await tx.insert(channelTable).values(other);
		await expect(disableConfessionChannel(tx, channel.id, DISABLED_AT)).resolves.toBe(true);
		await expect(
			tx.select().from(channelTable).orderBy(channelTable.id),
		).resolves.toStrictEqual([{ ...channel, disabledAt: DISABLED_AT }, other]);
	});

	test('reports a channel that was never set up', async ({ tx }) => {
		expect.assertions(1);

		await expect(disableConfessionChannel(tx, 300n, DISABLED_AT)).resolves.toBe(false);
	});
});
