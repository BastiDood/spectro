import { describe, expect } from 'vitest';

import { test } from '#lib/server/database/fixture.ts';
import { channel as channelTable } from '#lib/server/database/models/schema.ts';

import { saveChannelSettings } from './query.ts';

const CUSTOM = {
	color: '000000001111111100001010',
	label: 'Secret',
	isApprovalRequired: true,
};

describe(saveChannelSettings, () => {
	test('uses the defaults for a new channel', async ({ tx, channel }) => {
		expect.assertions(1);
		const settings = { id: 301n, guildId: channel.guildId, logChannelId: 201n };

		await expect(saveChannelSettings(tx, settings)).resolves.toStrictEqual({
			label: 'Confession',
			isApprovalRequired: false,
		});
	});

	test('overwrites every provided setting', async ({ tx, channel }) => {
		expect.assertions(2);
		const settings = { ...channel, ...CUSTOM, logChannelId: 201n };

		await expect(saveChannelSettings(tx, settings)).resolves.toStrictEqual({
			label: 'Secret',
			isApprovalRequired: true,
		});
		await expect(tx.select().from(channelTable)).resolves.toStrictEqual([settings]);
	});

	test('keeps the omitted settings when it enables a channel again', async ({ tx, channel }) => {
		expect.assertions(2);
		const { id, guildId } = channel;

		await tx.update(channelTable).set({ ...CUSTOM, disabledAt: new Date() });
		await expect(
			saveChannelSettings(tx, { id, guildId, logChannelId: 201n, disabledAt: null }),
		).resolves.toStrictEqual({ label: 'Secret', isApprovalRequired: true });
		await expect(tx.select().from(channelTable)).resolves.toStrictEqual([
			{ ...channel, ...CUSTOM, logChannelId: 201n },
		]);
	});
});
