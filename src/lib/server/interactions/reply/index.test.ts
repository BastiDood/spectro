import { describe, expect, it } from 'vitest';

import { combineMasks } from '#lib/bits.ts';
import {
	RESPONSE_CHANNEL_MESSAGE_WITH_SOURCE,
	RESPONSE_MODAL,
} from '#lib/server/models/discord/interaction-response/base.ts';
import { EPHEMERAL } from '#lib/server/models/discord/message/flags.ts';
import {
	SEND_MESSAGES,
	MANAGE_THREADS,
	SEND_MESSAGES_IN_THREADS,
} from '#lib/server/models/discord/permission.ts';

import { handleReplyModal } from '.';

describe('handleReplyModal', () => {
	it('rejects target channel mismatches', () => {
		expect(
			handleReplyModal({
				destination: {
					type: 'channel',
					channelId: '1012345678900020080',
				},
				currentChannelId: '1012345678900020080',
				messageId: '3012345678900020080',
				messageChannelId: '4012345678900020080',
				permissions: SEND_MESSAGES,
			}),
		).toEqual({
			type: RESPONSE_CHANNEL_MESSAGE_WITH_SOURCE,
			data: {
				flags: EPHEMERAL,
				content:
					'Reply channel 1012345678900020080 does not match target channel 4012345678900020080.',
			},
		});
	});

	it('rejects missing channel message permission', () => {
		expect(
			handleReplyModal({
				destination: {
					type: 'channel',
					channelId: '1012345678900020080',
				},
				currentChannelId: '1012345678900020080',
				messageId: '3012345678900020080',
				messageChannelId: '1012345678900020080',
				permissions: 0n,
			}),
		).toEqual({
			type: RESPONSE_CHANNEL_MESSAGE_WITH_SOURCE,
			data: {
				flags: EPHEMERAL,
				content:
					'Permission failure send-messages: You do not have permission to send anonymous replies in this channel.',
			},
		});
	});

	it('opens a channel reply modal', () => {
		expect(
			handleReplyModal({
				destination: {
					type: 'channel',
					channelId: '1012345678900020080',
				},
				currentChannelId: '1012345678900020080',
				messageId: '3012345678900020080',
				messageChannelId: '1012345678900020080',
				permissions: SEND_MESSAGES,
			}),
		).toMatchObject({
			type: RESPONSE_MODAL,
			data: {
				custom_id: 'confess:message:1012345678900020080::3012345678900020080',
				title: 'Reply to a Message',
			},
		});
	});

	it('opens a voice channel reply modal', () => {
		expect(
			handleReplyModal({
				destination: {
					type: 'voice',
					channelId: '1012345678900020080',
				},
				currentChannelId: '1012345678900020080',
				messageId: '3012345678900020080',
				messageChannelId: '1012345678900020080',
				permissions: SEND_MESSAGES,
			}),
		).toMatchObject({
			type: RESPONSE_MODAL,
			data: {
				custom_id: 'confess:message:1012345678900020080::3012345678900020080',
				title: 'Reply to a Message',
			},
		});
	});

	it('rejects missing thread message permission', () => {
		expect(
			handleReplyModal({
				destination: {
					type: 'thread',
					channelId: '1012345678900020080',
					threadId: '2012345678900020080',
					isLocked: false,
				},
				currentChannelId: '2012345678900020080',
				messageId: '3012345678900020080',
				messageChannelId: '2012345678900020080',
				permissions: SEND_MESSAGES,
			}),
		).toEqual({
			type: RESPONSE_CHANNEL_MESSAGE_WITH_SOURCE,
			data: {
				flags: EPHEMERAL,
				content:
					'Permission failure send-messages-in-threads: You do not have permission to send anonymous replies in this thread.',
			},
		});
	});

	it('rejects locked threads without manage thread permission', () => {
		expect(
			handleReplyModal({
				destination: {
					type: 'thread',
					channelId: '1012345678900020080',
					threadId: '2012345678900020080',
					isLocked: true,
				},
				currentChannelId: '2012345678900020080',
				messageId: '3012345678900020080',
				messageChannelId: '2012345678900020080',
				permissions: SEND_MESSAGES_IN_THREADS,
			}),
		).toEqual({
			type: RESPONSE_CHANNEL_MESSAGE_WITH_SOURCE,
			data: {
				flags: EPHEMERAL,
				content:
					'Permission failure manage-threads: You do not have permission to reply anonymously in this locked thread.',
			},
		});
	});

	it('opens a thread reply modal', () => {
		expect(
			handleReplyModal({
				destination: {
					type: 'thread',
					channelId: '1012345678900020080',
					threadId: '2012345678900020080',
					isLocked: true,
				},
				currentChannelId: '2012345678900020080',
				messageId: '3012345678900020080',
				messageChannelId: '2012345678900020080',
				permissions: combineMasks(SEND_MESSAGES_IN_THREADS, MANAGE_THREADS),
			}),
		).toMatchObject({
			type: RESPONSE_MODAL,
			data: {
				custom_id:
					'confess:message:1012345678900020080:2012345678900020080:3012345678900020080',
				title: 'Reply to a Message',
			},
		});
	});
});
