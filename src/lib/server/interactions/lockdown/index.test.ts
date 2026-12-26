import { describe, expect, test } from 'vitest';

import { MissingPermissionError } from '#lib/server/interactions/permission.ts';
import { MANAGE_CHANNELS, MANAGE_MESSAGES } from '#lib/server/models/discord/permission.ts';

import { handleLockdown } from './index.ts';

describe(handleLockdown, () => {
	test('rejects a member who can only manage messages', async () => {
		expect.assertions(1);

		await expect(
			handleLockdown({
				timestamp: new Date('2026-05-15T00:00:00.000Z'),
				applicationId: '1',
				interactionToken: 'token',
				interactionId: '2',
				permissions: MANAGE_MESSAGES,
				channelId: '100',
				moderatorId: '3',
			}),
		).rejects.toThrow(new MissingPermissionError(MANAGE_CHANNELS));
	});
});
