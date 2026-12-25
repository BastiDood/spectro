import { describe, expect, test } from 'vitest';

import {
	COMPONENT_FILE_UPLOAD,
	COMPONENT_LABEL,
	COMPONENT_TEXT_DISPLAY,
	COMPONENT_TEXT_INPUT,
} from '#lib/server/models/discord/message/component/base.ts';

import { handleModalSubmit } from './submit.ts';

describe(handleModalSubmit, () => {
	test('refuses the author before it reads the upload', async () => {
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
				permissions: 0n,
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
				flags: 64,
				content: 'You do not have permission to send confessions in this channel.',
			},
		});
	});
});
