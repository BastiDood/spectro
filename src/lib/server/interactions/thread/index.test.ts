import { describe, expect, test } from 'vitest';

import {
	RESPONSE_CHANNEL_MESSAGE_WITH_SOURCE,
	RESPONSE_MODAL,
} from '#lib/server/models/discord/interaction-response/base.ts';
import { EPHEMERAL } from '#lib/server/models/discord/message/flags.ts';
import {
	CREATE_PUBLIC_THREADS,
	SEND_MESSAGES_IN_THREADS,
} from '#lib/server/models/discord/permission.ts';

import { handleThread } from '.';

const THREAD_PERMISSIONS = 309_237_645_312n;

describe(handleThread, () => {
	test('rejects thread creation inside threads', () => {
		expect.hasAssertions();
		expect(
			handleThread(
				{
					type: 'thread',
					channelId: '1012345678900020080',
				},
				'4012345678900020080',
				THREAD_PERMISSIONS,
			),
		).toStrictEqual({
			type: RESPONSE_CHANNEL_MESSAGE_WITH_SOURCE,
			data: {
				flags: EPHEMERAL,
				content: 'Use `/confess` to post anonymously inside this thread.',
			},
		});
	});

	test('rejects thread creation in voice channels', () => {
		expect.hasAssertions();
		expect(
			handleThread(
				{
					type: 'voice',
					channelId: '1012345678900020080',
				},
				'4012345678900020080',
				THREAD_PERMISSIONS,
			),
		).toStrictEqual({
			type: RESPONSE_CHANNEL_MESSAGE_WITH_SOURCE,
			data: {
				flags: EPHEMERAL,
				content: 'Anonymous threads are not supported in voice channels.',
			},
		});
	});

	test('rejects missing public thread creation permission', () => {
		expect.hasAssertions();
		expect(
			handleThread(
				{
					type: 'channel',
					channelId: '1012345678900020080',
				},
				'4012345678900020080',
				SEND_MESSAGES_IN_THREADS,
			),
		).toStrictEqual({
			type: RESPONSE_CHANNEL_MESSAGE_WITH_SOURCE,
			data: {
				flags: EPHEMERAL,
				content: 'You do not have permission to create public threads in this channel.',
			},
		});
	});

	test('rejects missing thread message permission', () => {
		expect.hasAssertions();
		expect(
			handleThread(
				{
					type: 'channel',
					channelId: '1012345678900020080',
				},
				'4012345678900020080',
				CREATE_PUBLIC_THREADS,
			),
		).toStrictEqual({
			type: RESPONSE_CHANNEL_MESSAGE_WITH_SOURCE,
			data: {
				flags: EPHEMERAL,
				content: 'You do not have permission to send messages in threads.',
			},
		});
	});

	test('opens a thread confession modal in root channels', () => {
		expect.hasAssertions();
		expect(
			handleThread(
				{
					type: 'channel',
					channelId: '1012345678900020080',
				},
				'4012345678900020080',
				THREAD_PERMISSIONS,
			),
		).toMatchObject({
			type: RESPONSE_MODAL,
			data: {
				custom_id: 'confess:new-thread:1012345678900020080',
				title: 'Create Anonymous Thread',
			},
		});
	});
});
