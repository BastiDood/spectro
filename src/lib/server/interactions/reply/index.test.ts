import { describe, expect, it } from 'vitest';

import { combineMasks } from '#lib/bits.ts';
import { ConfessionDestinationType } from '#lib/server/interactions/confession-context.ts';
import { InteractionResponseType } from '#lib/server/models/discord/interaction-response/base.ts';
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
			handleReplyModal(
				{
					type: ConfessionDestinationType.Channel,
					channelId: '1012345678900020080',
				},
				'1012345678900020080',
				'3012345678900020080',
				'4012345678900020080',
				SEND_MESSAGES,
			),
		).toEqual({
			type: InteractionResponseType.ChannelMessageWithSource,
			data: {
				flags: EPHEMERAL,
				content:
					'Reply channel 1012345678900020080 does not match target channel 4012345678900020080.',
			},
		});
	});

	it('rejects missing channel message permission', () => {
		expect(
			handleReplyModal(
				{
					type: ConfessionDestinationType.Channel,
					channelId: '1012345678900020080',
				},
				'1012345678900020080',
				'3012345678900020080',
				'1012345678900020080',
				0n,
			),
		).toEqual({
			type: InteractionResponseType.ChannelMessageWithSource,
			data: {
				flags: EPHEMERAL,
				content:
					'Permission failure send-messages: You do not have permission to send anonymous replies in this channel.',
			},
		});
	});

	it('opens a channel reply modal', () => {
		expect(
			handleReplyModal(
				{
					type: ConfessionDestinationType.Channel,
					channelId: '1012345678900020080',
				},
				'1012345678900020080',
				'3012345678900020080',
				'1012345678900020080',
				SEND_MESSAGES,
			),
		).toMatchObject({
			type: InteractionResponseType.Modal,
			data: {
				custom_id: 'confess:message:1012345678900020080::3012345678900020080',
				title: 'Reply to a Message',
			},
		});
	});

	it('opens a voice channel reply modal', () => {
		expect(
			handleReplyModal(
				{
					type: ConfessionDestinationType.Voice,
					channelId: '1012345678900020080',
				},
				'1012345678900020080',
				'3012345678900020080',
				'1012345678900020080',
				SEND_MESSAGES,
			),
		).toMatchObject({
			type: InteractionResponseType.Modal,
			data: {
				custom_id: 'confess:message:1012345678900020080::3012345678900020080',
				title: 'Reply to a Message',
			},
		});
	});

	it('rejects missing thread message permission', () => {
		expect(
			handleReplyModal(
				{
					type: ConfessionDestinationType.Thread,
					channelId: '1012345678900020080',
					threadId: '2012345678900020080',
					isLocked: false,
				},
				'2012345678900020080',
				'3012345678900020080',
				'2012345678900020080',
				SEND_MESSAGES,
			),
		).toEqual({
			type: InteractionResponseType.ChannelMessageWithSource,
			data: {
				flags: EPHEMERAL,
				content:
					'Permission failure send-messages-in-threads: You do not have permission to send anonymous replies in this thread.',
			},
		});
	});

	it('rejects locked threads without manage thread permission', () => {
		expect(
			handleReplyModal(
				{
					type: ConfessionDestinationType.Thread,
					channelId: '1012345678900020080',
					threadId: '2012345678900020080',
					isLocked: true,
				},
				'2012345678900020080',
				'3012345678900020080',
				'2012345678900020080',
				SEND_MESSAGES_IN_THREADS,
			),
		).toEqual({
			type: InteractionResponseType.ChannelMessageWithSource,
			data: {
				flags: EPHEMERAL,
				content:
					'Permission failure manage-threads: You do not have permission to reply anonymously in this locked thread.',
			},
		});
	});

	it('opens a thread reply modal', () => {
		expect(
			handleReplyModal(
				{
					type: ConfessionDestinationType.Thread,
					channelId: '1012345678900020080',
					threadId: '2012345678900020080',
					isLocked: true,
				},
				'2012345678900020080',
				'3012345678900020080',
				'2012345678900020080',
				combineMasks(SEND_MESSAGES_IN_THREADS, MANAGE_THREADS),
			),
		).toMatchObject({
			type: InteractionResponseType.Modal,
			data: {
				custom_id:
					'confess:message:1012345678900020080:2012345678900020080:3012345678900020080',
				title: 'Reply to a Message',
			},
		});
	});
});
