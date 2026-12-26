import { describe, expect, test } from 'vitest';

import {
	CHANNEL_ANNOUNCEMENT_THREAD,
	CHANNEL_DIRECT_MESSAGE,
	CHANNEL_GROUP_DIRECT_MESSAGE,
	CHANNEL_GUILD_ANNOUNCEMENT,
	CHANNEL_GUILD_CATEGORY,
	CHANNEL_GUILD_DIRECTORY,
	CHANNEL_GUILD_FORUM,
	CHANNEL_GUILD_MEDIA,
	CHANNEL_GUILD_STAGE_VOICE,
	CHANNEL_GUILD_TEXT,
	CHANNEL_GUILD_VOICE,
	CHANNEL_PRIVATE_THREAD,
	CHANNEL_PUBLIC_THREAD,
} from '#lib/server/models/discord/channel.ts';
import { EPHEMERAL } from '#lib/server/models/discord/message/flags.ts';

import {
	recoverUnsupportedChannel,
	resolveConfessionChannelId,
	resolveConfessionDestination,
	resolveModalChannel,
	UnsupportedConfessionChannelError,
} from './confession-context.ts';

const UNSUPPORTED = [
	CHANNEL_DIRECT_MESSAGE,
	CHANNEL_GROUP_DIRECT_MESSAGE,
	CHANNEL_GUILD_ANNOUNCEMENT,
	CHANNEL_GUILD_CATEGORY,
	CHANNEL_GUILD_DIRECTORY,
	CHANNEL_GUILD_FORUM,
	CHANNEL_GUILD_MEDIA,
	CHANNEL_GUILD_STAGE_VOICE,
] as const;

describe(resolveConfessionChannelId, () => {
	test('uses the text channel as the configured confession channel', () => {
		expect.assertions(1);
		expect(
			resolveConfessionChannelId({
				id: '1012345678900020080',
				parent_id: null,
				type: CHANNEL_GUILD_TEXT,
			}),
		).toBe('1012345678900020080');
	});

	test('uses the voice channel as the configured confession channel', () => {
		expect.assertions(1);
		expect(
			resolveConfessionChannelId({
				id: '1012345678900020080',
				parent_id: '2012345678900020080',
				type: CHANNEL_GUILD_VOICE,
			}),
		).toBe('1012345678900020080');
	});

	test.for([CHANNEL_ANNOUNCEMENT_THREAD, CHANNEL_PUBLIC_THREAD, CHANNEL_PRIVATE_THREAD] as const)(
		'uses the parent of thread type %s as the configured confession channel',
		type => {
			expect.assertions(1);
			expect(
				resolveConfessionChannelId({
					id: '2012345678900020080',
					parent_id: '1012345678900020080',
					type,
				}),
			).toBe('1012345678900020080');
		},
	);

	test.for(UNSUPPORTED)('rejects the unsupported channel type %i', type => {
		expect.assertions(2);
		expect(() => resolveConfessionChannelId({ id: '100', type })).toThrow(
			new UnsupportedConfessionChannelError(type),
		);
		expect(() => resolveConfessionDestination({ id: '100', type })).toThrow(
			new UnsupportedConfessionChannelError(type),
		);
	});
});

describe(resolveConfessionDestination, () => {
	test('resolves text channels as channel destinations', () => {
		expect.assertions(1);
		expect(
			resolveConfessionDestination({
				id: '1012345678900020080',
				name: 'Confessions',
				parent_id: null,
				type: CHANNEL_GUILD_TEXT,
			}),
		).toStrictEqual({
			type: 'channel',
			channelId: '1012345678900020080',
		});
	});

	test('resolves voice channels as regular confession destinations', () => {
		expect.assertions(1);
		expect(
			resolveConfessionDestination({
				id: '1012345678900020080',
				name: 'Voice',
				parent_id: null,
				type: CHANNEL_GUILD_VOICE,
			}),
		).toStrictEqual({
			type: 'voice',
			channelId: '1012345678900020080',
		});
	});

	test.for([CHANNEL_ANNOUNCEMENT_THREAD, CHANNEL_PUBLIC_THREAD, CHANNEL_PRIVATE_THREAD] as const)(
		'preserves the state of thread destination type %s',
		type => {
			expect.assertions(1);
			expect(
				resolveConfessionDestination({
					id: '2012345678900020080',
					name: 'Anonymous discussion',
					parent_id: '1012345678900020080',
					thread_metadata: { archived: false, locked: true },
					type,
				}),
			).toStrictEqual({
				type: 'thread',
				channelId: '1012345678900020080',
				threadId: '2012345678900020080',
				isLocked: true,
				title: 'Anonymous discussion',
			});
		},
	);
});

describe(resolveModalChannel, () => {
	test.for([CHANNEL_GUILD_TEXT, CHANNEL_GUILD_VOICE, ...UNSUPPORTED] as const)(
		'describes the channel type %i without a thread',
		type => {
			expect.assertions(1);
			expect(resolveModalChannel({ id: '100', type })).toStrictEqual({
				channelId: '100',
				isLockedThread: null,
				threadTitle: null,
			});
		},
	);

	test.for([CHANNEL_ANNOUNCEMENT_THREAD, CHANNEL_PUBLIC_THREAD, CHANNEL_PRIVATE_THREAD] as const)(
		'describes the thread type %s',
		type => {
			expect.assertions(1);
			expect(
				resolveModalChannel({
					id: '200',
					name: 'Title',
					thread_metadata: { archived: false, locked: true },
					type,
				}),
			).toStrictEqual({ channelId: '200', isLockedThread: true, threadTitle: 'Title' });
		},
	);
});

describe(recoverUnsupportedChannel, () => {
	test('returns the response of a supported channel', async () => {
		expect.assertions(1);

		await expect(recoverUnsupportedChannel(() => ({ type: 1 }))).resolves.toStrictEqual({
			type: 1,
		});
	});

	test('explains which channels are supported', async () => {
		expect.assertions(1);

		await expect(
			recoverUnsupportedChannel(() =>
				UnsupportedConfessionChannelError.throwNew(CHANNEL_GUILD_ANNOUNCEMENT),
			),
		).resolves.toStrictEqual({
			type: 4,
			data: {
				flags: EPHEMERAL,
				allowed_mentions: { parse: [] },
				content: 'Spectro only supports text channels, voice channels, and threads.',
			},
		});
	});

	test('leaves other failures alone', async () => {
		expect.assertions(1);
		const failure = new TypeError('unexpected');

		await expect(
			recoverUnsupportedChannel(() => {
				throw failure;
			}),
		).rejects.toBe(failure);
	});
});
