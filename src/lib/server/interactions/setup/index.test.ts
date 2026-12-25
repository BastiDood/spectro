import { describe, expect, test } from 'vitest';

import { MissingPermissionError } from '#lib/server/interactions/permission.ts';
import { CHANNEL_GUILD_TEXT } from '#lib/server/models/discord/channel.ts';
import { MANAGE_CHANNELS, MANAGE_MESSAGES } from '#lib/server/models/discord/permission.ts';

import { handleSetup } from './index.ts';

describe(handleSetup, () => {
	test('rejects a member who can only manage messages', async () => {
		expect.assertions(1);
		await expect(
			handleSetup({
				timestamp: new Date('2026-05-15T00:00:00.000Z'),
				applicationId: '1',
				interactionToken: 'token',
				interactionId: '2',
				permissions: MANAGE_MESSAGES,
				resolvedChannels: {},
				guildId: '3',
				channel: { id: '100', type: CHANNEL_GUILD_TEXT },
				moderatorId: '4',
				options: [],
			}),
		).rejects.toThrow(new MissingPermissionError(MANAGE_CHANNELS));
	});
});
