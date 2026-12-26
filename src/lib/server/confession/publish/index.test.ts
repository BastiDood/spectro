import { expect, test, vi } from 'vitest';

import type { DiscordClient } from '#lib/server/api/discord/index.ts';
import { Logger } from '#lib/server/telemetry/logger/index.ts';

import { publishConfession, publishResendLog } from './index.ts';

const ORIGIN = { height: null, width: null, messageId: '300', channelId: '100' };
const attachments = [
	{
		...ORIGIN,
		id: '200',
		filename: 'drawing.pdn',
		url: 'https://cdn.discordapp.com/attachments/100/200/drawing.pdn',
		contentType: null,
	},
	{
		...ORIGIN,
		id: '201',
		filename: 'photo.png',
		url: 'https://cdn.discordapp.com/attachments/100/201/photo.png',
		contentType: 'image/png',
	},
	{
		...ORIGIN,
		id: '202',
		filename: 'animation.gif',
		url: 'https://cdn.discordapp.com/attachments/100/202/animation.gif',
		contentType: 'image/gif',
	},
];

test('publishes and logs a mixed resend without transferring files again', async () => {
	expect.assertions(3);
	const createdAt = '2026-05-15T00:00:00.000Z';
	const createMessage = vi.fn<DiscordClient['createMessage']>().mockResolvedValue({
		id: '500',
		channel_id: '400',
		timestamp: createdAt,
	});
	const context = { logger: Logger.byName('test'), activity: 'resending', eventName: 'test' };
	const confession = {
		channelId: '400',
		publishChannelId: '400',
		authorId: '600',
		confessionId: '42',
		createdAt,
		channel: { label: 'Confession', color: null, guildId: '700', logChannelId: '100' },
		content: '# Body',
		parentMessageId: null,
		thread: null,
		attachments,
	};

	const request = vi
		.spyOn(globalThis, 'fetch')
		.mockRejectedValue(new Error('Unexpected download'));

	try {
		await publishResendLog(
			{ createMessage },
			context,
			confession,
			{
				type: 'resent',
				moderatorId: 8n,
				timestamp: new Date(createdAt),
			},
			'log',
		);
		await publishConfession({ createMessage }, context, confession, 'post');

		expect(request).not.toHaveBeenCalled();
		expect(createMessage).toHaveBeenNthCalledWith(1, '100', expect.anything(), 'log');
		expect(createMessage).toHaveBeenNthCalledWith(2, '400', expect.anything(), 'post');
	} finally {
		request.mockRestore();
	}
});
