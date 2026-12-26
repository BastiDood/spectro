import { describe, expect, test } from 'vitest';

import { combineMasks } from '#lib/bits.ts';
import {
	RESPONSE_CHANNEL_MESSAGE_WITH_SOURCE,
	RESPONSE_MODAL,
} from '#lib/server/models/discord/interaction-response/base.ts';
import { EPHEMERAL } from '#lib/server/models/discord/message/flags.ts';
import {
	SEND_MESSAGES,
	SEND_MESSAGES_IN_THREADS,
	MANAGE_THREADS,
} from '#lib/server/models/discord/permission.ts';

import { handleConfess } from './confess.ts';

describe(handleConfess, () => {
	test('rejects missing channel message permission', () => {
		expect.assertions(1);
		expect(
			handleConfess(
				{
					type: 'channel',
					channelId: '1012345678900020080',
				},
				'4012345678900020080',
				0n,
			),
		).toStrictEqual({
			type: RESPONSE_CHANNEL_MESSAGE_WITH_SOURCE,
			data: {
				flags: EPHEMERAL,
				allowed_mentions: { parse: [] },
				content: 'You do not have permission to send confessions in this channel.',
			},
		});
	});

	test('opens a channel confession modal', () => {
		expect.assertions(1);
		expect(
			handleConfess(
				{
					type: 'channel',
					channelId: '1012345678900020080',
				},
				'4012345678900020080',
				SEND_MESSAGES,
			),
		).toMatchObject({
			type: RESPONSE_MODAL,
			data: {
				custom_id: 'confess:message:1012345678900020080::',
				title: 'Submit Confession',
			},
		});
	});

	test('opens a voice channel confession modal', () => {
		expect.assertions(1);
		expect(
			handleConfess(
				{
					type: 'voice',
					channelId: '1012345678900020080',
				},
				'4012345678900020080',
				SEND_MESSAGES,
			),
		).toMatchObject({
			type: RESPONSE_MODAL,
			data: {
				custom_id: 'confess:message:1012345678900020080::',
				title: 'Submit Confession',
			},
		});
	});

	test('rejects missing thread message permission', () => {
		expect.assertions(1);
		expect(
			handleConfess(
				{
					type: 'thread',
					channelId: '1012345678900020080',
					threadId: '2012345678900020080',
					isLocked: false,
				},
				'4012345678900020080',
				SEND_MESSAGES,
			),
		).toStrictEqual({
			type: RESPONSE_CHANNEL_MESSAGE_WITH_SOURCE,
			data: {
				flags: EPHEMERAL,
				allowed_mentions: { parse: [] },
				content: 'You do not have permission to send confessions in this thread.',
			},
		});
	});

	test('rejects locked threads without manage thread permission', () => {
		expect.assertions(1);
		expect(
			handleConfess(
				{
					type: 'thread',
					channelId: '1012345678900020080',
					threadId: '2012345678900020080',
					isLocked: true,
				},
				'4012345678900020080',
				SEND_MESSAGES_IN_THREADS,
			),
		).toStrictEqual({
			type: RESPONSE_CHANNEL_MESSAGE_WITH_SOURCE,
			data: {
				flags: EPHEMERAL,
				allowed_mentions: { parse: [] },
				content: 'You do not have permission to post anonymously in this locked thread.',
			},
		});
	});

	test('opens an unlocked thread confession modal with thread message permission', () => {
		expect.assertions(1);
		expect(
			handleConfess(
				{
					type: 'thread',
					channelId: '1012345678900020080',
					threadId: '2012345678900020080',
					isLocked: false,
				},
				'4012345678900020080',
				SEND_MESSAGES_IN_THREADS,
			),
		).toMatchObject({
			type: RESPONSE_MODAL,
			data: {
				custom_id: 'confess:message:1012345678900020080:2012345678900020080:',
				title: 'Submit Confession',
			},
		});
	});

	test('opens a thread confession modal', () => {
		expect.assertions(1);
		expect(
			handleConfess(
				{
					type: 'thread',
					channelId: '1012345678900020080',
					threadId: '2012345678900020080',
					isLocked: true,
				},
				'4012345678900020080',
				combineMasks(SEND_MESSAGES_IN_THREADS, MANAGE_THREADS),
			),
		).toMatchObject({
			type: RESPONSE_MODAL,
			data: {
				custom_id: 'confess:message:1012345678900020080:2012345678900020080:',
				title: 'Submit Confession',
			},
		});
	});
});
