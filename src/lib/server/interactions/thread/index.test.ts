import { describe, expect, it } from 'vitest';

import { ConfessionDestinationType } from '#lib/server/interactions/confession-context.ts';
import { InteractionResponseType } from '#lib/server/models/discord/interaction-response/base.ts';
import { EPHEMERAL } from '#lib/server/models/discord/message/flags.ts';
import {
	CREATE_PUBLIC_THREADS,
	SEND_MESSAGES_IN_THREADS,
} from '#lib/server/models/discord/permission.ts';

import { handleThread } from '.';

const THREAD_PERMISSIONS = BigInt(309237645312);

describe('handleThread', () => {
	it('rejects thread creation inside threads', () => {
		expect(
			handleThread(
				{
					type: ConfessionDestinationType.Thread,
					channelId: '1012345678900020080',
				},
				'4012345678900020080',
				THREAD_PERMISSIONS,
			),
		).toEqual({
			type: InteractionResponseType.ChannelMessageWithSource,
			data: {
				flags: EPHEMERAL,
				content: 'Use `/confess` to post anonymously inside this thread.',
			},
		});
	});

	it('rejects thread creation in voice channels', () => {
		expect(
			handleThread(
				{
					type: ConfessionDestinationType.Voice,
					channelId: '1012345678900020080',
				},
				'4012345678900020080',
				THREAD_PERMISSIONS,
			),
		).toEqual({
			type: InteractionResponseType.ChannelMessageWithSource,
			data: {
				flags: EPHEMERAL,
				content: 'Anonymous threads are not supported in voice channels.',
			},
		});
	});

	it('rejects missing public thread creation permission', () => {
		expect(
			handleThread(
				{
					type: ConfessionDestinationType.Channel,
					channelId: '1012345678900020080',
				},
				'4012345678900020080',
				SEND_MESSAGES_IN_THREADS,
			),
		).toEqual({
			type: InteractionResponseType.ChannelMessageWithSource,
			data: {
				flags: EPHEMERAL,
				content: 'You do not have permission to create public threads in this channel.',
			},
		});
	});

	it('rejects missing thread message permission', () => {
		expect(
			handleThread(
				{
					type: ConfessionDestinationType.Channel,
					channelId: '1012345678900020080',
				},
				'4012345678900020080',
				CREATE_PUBLIC_THREADS,
			),
		).toEqual({
			type: InteractionResponseType.ChannelMessageWithSource,
			data: {
				flags: EPHEMERAL,
				content: 'You do not have permission to send messages in threads.',
			},
		});
	});

	it('opens a thread confession modal in root channels', () => {
		expect(
			handleThread(
				{
					type: ConfessionDestinationType.Channel,
					channelId: '1012345678900020080',
				},
				'4012345678900020080',
				THREAD_PERMISSIONS,
			),
		).toMatchObject({
			type: InteractionResponseType.Modal,
			data: {
				custom_id: 'confess:new-thread:1012345678900020080',
				title: 'Create Anonymous Thread',
			},
		});
	});
});
