import { describe, expect, test } from 'vitest';

import {
	COMPONENT_FILE_UPLOAD,
	COMPONENT_LABEL,
	COMPONENT_TEXT_DISPLAY,
	COMPONENT_TEXT_INPUT,
} from '#lib/server/models/discord/message/component/base.ts';
import { EPHEMERAL } from '#lib/server/models/discord/message/flags.ts';
import { SEND_MESSAGES } from '#lib/server/models/discord/permission.ts';

import { handleModalSubmit } from './submit.ts';

describe(handleModalSubmit, () => {
	test.for([
		{
			scenario: 'who cannot send messages',
			permissions: 0n,
			content: 'You do not have permission to send confessions in this channel.',
		},
		{
			scenario: 'who cannot attach the uploaded file',
			permissions: SEND_MESSAGES,
			content: 'You do not have permission to attach files in this channel.',
		},
	])('refuses an author $scenario', async ({ permissions, content }) => {
		expect.assertions(1);

		await expect(
			handleModalSubmit({
				timestamp: new Date('2026-05-15T00:00:00.000Z'),
				applicationId: '1',
				interactionToken: 'token',
				interactionId: '2',
				customId: 'confess:message:100::',
				channel: { channelId: '100', isLockedThread: null, threadTitle: null },
				authorId: '3',
				permissions,
				components: [
					{
						type: COMPONENT_LABEL,
						component: {
							type: COMPONENT_TEXT_INPUT,
							custom_id: 'content',
							value: 'hello world',
						},
					},
					{
						type: COMPONENT_LABEL,
						component: {
							type: COMPONENT_FILE_UPLOAD,
							custom_id: 'attachment',
							values: ['700'],
						},
					},
					{ type: COMPONENT_TEXT_DISPLAY },
				],
				resolvedAttachments: {},
			}),
		).resolves.toStrictEqual({
			type: 4,
			data: {
				flags: EPHEMERAL,
				allowed_mentions: { parse: [] },
				content,
			},
		});
	});
});
