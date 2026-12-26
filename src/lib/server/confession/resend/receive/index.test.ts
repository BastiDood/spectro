import { describe, expect, test } from 'vitest';

import { MissingPermissionError } from '#lib/server/interactions/permission.ts';
import { MANAGE_CHANNELS, MANAGE_MESSAGES } from '#lib/server/models/discord/permission.ts';

import { handleResend } from './index.ts';

describe(handleResend, () => {
	test('rejects a member who can only manage channels', async () => {
		expect.assertions(1);

		await expect(
			handleResend({
				timestamp: new Date('2026-05-15T00:00:00.000Z'),
				applicationId: '1',
				interactionToken: 'token',
				interactionId: '2',
				permissions: MANAGE_CHANNELS,
				channelId: '100',
				moderatorId: '3',
				options: [],
			}),
		).rejects.toThrow(new MissingPermissionError(MANAGE_MESSAGES));
	});
});
