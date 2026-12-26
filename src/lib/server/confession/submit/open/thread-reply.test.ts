import { describe, expect, test } from 'vitest';

import { combineMasks } from '#lib/bits.ts';
import {
	RESPONSE_CHANNEL_MESSAGE_WITH_SOURCE,
	RESPONSE_MODAL,
} from '#lib/server/models/discord/interaction-response/base.ts';
import { EPHEMERAL } from '#lib/server/models/discord/message/flags.ts';
import {
	SEND_MESSAGES,
	CREATE_PUBLIC_THREADS,
	SEND_MESSAGES_IN_THREADS,
} from '#lib/server/models/discord/permission.ts';

import { handleThreadReplyModal } from './thread-reply.ts';

const THREAD_REPLY_PERMISSIONS = combineMasks(
	SEND_MESSAGES,
	CREATE_PUBLIC_THREADS,
	SEND_MESSAGES_IN_THREADS,
);

describe(handleThreadReplyModal, () => {
	test('rejects recursive thread replies', () => {
		expect.assertions(1);
		expect(
			handleThreadReplyModal({
				destination: {
					type: 'thread',
					channelId: '1012345678900020080',
					threadId: '2012345678900020080',
				},
				currentChannelId: '2012345678900020080',
				messageId: '3012345678900020080',
				messageChannelId: '2012345678900020080',
				permissions: THREAD_REPLY_PERMISSIONS,
			}),
		).toStrictEqual({
			type: RESPONSE_CHANNEL_MESSAGE_WITH_SOURCE,
			data: {
				flags: EPHEMERAL,
				allowed_mentions: { parse: [] },
				content: 'Use `/confess` to post anonymously inside this thread.',
			},
		});
	});

	test('rejects thread replies in voice channels', () => {
		expect.assertions(1);
		expect(
			handleThreadReplyModal({
				destination: {
					type: 'voice',
					channelId: '1012345678900020080',
				},
				currentChannelId: '1012345678900020080',
				messageId: '3012345678900020080',
				messageChannelId: '1012345678900020080',
				permissions: THREAD_REPLY_PERMISSIONS,
			}),
		).toStrictEqual({
			type: RESPONSE_CHANNEL_MESSAGE_WITH_SOURCE,
			data: {
				flags: EPHEMERAL,
				allowed_mentions: { parse: [] },
				content: 'Anonymous threads are not supported in voice channels.',
			},
		});
	});

	test('rejects target channel mismatches', () => {
		expect.assertions(1);
		expect(
			handleThreadReplyModal({
				destination: {
					type: 'channel',
					channelId: '1012345678900020080',
				},
				currentChannelId: '1012345678900020080',
				messageId: '3012345678900020080',
				messageChannelId: '4012345678900020080',
				permissions: THREAD_REPLY_PERMISSIONS,
			}),
		).toStrictEqual({
			type: RESPONSE_CHANNEL_MESSAGE_WITH_SOURCE,
			data: {
				flags: EPHEMERAL,
				allowed_mentions: { parse: [] },
				content: 'You can only reply to messages in this channel.',
			},
		});
	});

	test('rejects missing channel message permission', () => {
		expect.assertions(1);
		expect(
			handleThreadReplyModal({
				destination: {
					type: 'channel',
					channelId: '1012345678900020080',
				},
				currentChannelId: '1012345678900020080',
				messageId: '3012345678900020080',
				messageChannelId: '1012345678900020080',
				permissions: combineMasks(CREATE_PUBLIC_THREADS, SEND_MESSAGES_IN_THREADS),
			}),
		).toStrictEqual({
			type: RESPONSE_CHANNEL_MESSAGE_WITH_SOURCE,
			data: {
				flags: EPHEMERAL,
				allowed_mentions: { parse: [] },
				content: 'You do not have permission to send anonymous replies in this channel.',
			},
		});
	});

	test('rejects missing public thread creation permission', () => {
		expect.assertions(1);
		expect(
			handleThreadReplyModal({
				destination: {
					type: 'channel',
					channelId: '1012345678900020080',
				},
				currentChannelId: '1012345678900020080',
				messageId: '3012345678900020080',
				messageChannelId: '1012345678900020080',
				permissions: combineMasks(SEND_MESSAGES, SEND_MESSAGES_IN_THREADS),
			}),
		).toStrictEqual({
			type: RESPONSE_CHANNEL_MESSAGE_WITH_SOURCE,
			data: {
				flags: EPHEMERAL,
				allowed_mentions: { parse: [] },
				content: 'You do not have permission to create public threads in this channel.',
			},
		});
	});

	test('rejects missing thread message permission', () => {
		expect.assertions(1);
		expect(
			handleThreadReplyModal({
				destination: {
					type: 'channel',
					channelId: '1012345678900020080',
				},
				currentChannelId: '1012345678900020080',
				messageId: '3012345678900020080',
				messageChannelId: '1012345678900020080',
				permissions: combineMasks(SEND_MESSAGES, CREATE_PUBLIC_THREADS),
			}),
		).toStrictEqual({
			type: RESPONSE_CHANNEL_MESSAGE_WITH_SOURCE,
			data: {
				flags: EPHEMERAL,
				allowed_mentions: { parse: [] },
				content: 'You do not have permission to send messages in threads.',
			},
		});
	});

	test('opens a thread reply modal in root channels', () => {
		expect.assertions(1);
		expect(
			handleThreadReplyModal({
				destination: {
					type: 'channel',
					channelId: '1012345678900020080',
				},
				currentChannelId: '1012345678900020080',
				messageId: '3012345678900020080',
				messageChannelId: '1012345678900020080',
				permissions: THREAD_REPLY_PERMISSIONS,
			}),
		).toMatchObject({
			type: RESPONSE_MODAL,
			data: {
				custom_id: 'confess:new-thread-reply:1012345678900020080::3012345678900020080',
				title: 'Create Anonymous Reply Thread',
			},
		});
	});
});
