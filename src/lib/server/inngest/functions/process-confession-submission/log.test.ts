import { describe, expect, test } from 'vitest';

import { logConfession } from './log.ts';
import { InvalidUploadedAttachmentStateError } from './state.ts';

const DISCORD = {
	createMessage() {
		throw new Error('unexpected message');
	},
};

describe(logConfession, () => {
	test('refuses to download an attachment from outside Discord', async () => {
		expect.assertions(1);
		await expect(
			logConfession(
				DISCORD,
				{
					internalId: '9',
					confessionId: '42',
					channelId: '300',
					pendingChannelThreadId: null,
					publishChannelId: '300',
					authorId: '400',
					content: 'hello world',
					createdAt: '2026-05-15T00:00:00.000Z',
					approvedAt: null,
					parentMessageId: null,
					pendingThreadTitle: null,
					channel: {
						guildId: '100',
						label: 'Confession',
						color: null,
						logChannelId: '200',
						isApprovalRequired: false,
					},
					thread: null,
					attachment: {
						id: '700',
						filename: 'photo.png',
						contentType: 'image/png',
						url: 'data:image/png,internal',
						proxyUrl: 'data:image/png,internal',
						height: null,
						width: null,
					},
				},
				'event:log',
			),
		).rejects.toThrow(new InvalidUploadedAttachmentStateError('700'));
	});
});
