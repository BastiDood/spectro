import { describe, expect, test } from 'vitest';

import { MalformedCustomIdFormatError } from '#lib/server/confession/approval-id.ts';
import { EPHEMERAL } from '#lib/server/models/discord/message/flags.ts';
import { SEND_MESSAGES } from '#lib/server/models/discord/permission.ts';

import { handleApproval } from './index.ts';

const REQUEST = {
	timestamp: new Date('2026-05-15T00:00:00.000Z'),
	applicationId: '1',
	interactionToken: 'token',
	interactionId: '2',
	customId: 'publish:42',
	userId: '3',
	permissions: SEND_MESSAGES,
};

describe(handleApproval, () => {
	test('refuses users who cannot manage messages', async () => {
		expect.assertions(1);

		await expect(handleApproval(REQUEST)).resolves.toStrictEqual({
			type: 4,
			data: {
				flags: EPHEMERAL,
				allowed_mentions: { parse: [] },
				content:
					'You need the **"Manage Messages"** permission to approve/reject confessions.',
			},
		});
	});

	test('rejects a malformed button before it checks permissions', async () => {
		expect.assertions(1);

		await expect(handleApproval({ ...REQUEST, customId: 'other:42' })).rejects.toThrow(
			new MalformedCustomIdFormatError('other'),
		);
	});
});
