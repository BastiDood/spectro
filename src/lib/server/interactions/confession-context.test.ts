import { describe, expect, it } from 'vitest';

import {
	CHANNEL_ANNOUNCEMENT_THREAD,
	CHANNEL_DIRECT_MESSAGE,
	CHANNEL_GUILD_TEXT,
	CHANNEL_GUILD_VOICE,
	CHANNEL_PRIVATE_THREAD,
	CHANNEL_PUBLIC_THREAD,
} from '#lib/server/models/discord/channel.ts';

import {
	resolveConfessionChannelId,
	resolveConfessionDestination,
	UnsupportedConfessionChannelError,
} from './confession-context.ts';

describe('resolveConfessionChannelId', () => {
	it('uses the text channel as the configured confession channel', () => {
		expect(
			resolveConfessionChannelId({
				id: '1012345678900020080',
				parent_id: null,
				type: CHANNEL_GUILD_TEXT,
			}),
		).toBe('1012345678900020080');
	});

	it('uses the voice channel as the configured confession channel', () => {
		expect(
			resolveConfessionChannelId({
				id: '1012345678900020080',
				parent_id: '2012345678900020080',
				type: CHANNEL_GUILD_VOICE,
			}),
		).toBe('1012345678900020080');
	});

	it.for([CHANNEL_ANNOUNCEMENT_THREAD, CHANNEL_PUBLIC_THREAD, CHANNEL_PRIVATE_THREAD] as const)(
		'uses the parent of thread type %s as the configured confession channel',
		type => {
			expect(
				resolveConfessionChannelId({
					id: '2012345678900020080',
					parent_id: '1012345678900020080',
					type,
				}),
			).toBe('1012345678900020080');
		},
	);

	it('rejects unsupported channel types', () => {
		expect(() =>
			resolveConfessionChannelId({
				id: '1012345678900020080',
				parent_id: null,
				type: CHANNEL_DIRECT_MESSAGE,
			}),
		).toThrow(UnsupportedConfessionChannelError);
	});
});

describe('resolveConfessionDestination', () => {
	it('resolves text channels as channel destinations', () => {
		expect(
			resolveConfessionDestination({
				id: '1012345678900020080',
				name: 'Confessions',
				parent_id: null,
				type: CHANNEL_GUILD_TEXT,
			}),
		).toEqual({
			type: 'channel',
			channelId: '1012345678900020080',
		});
	});

	it('resolves voice channels as regular confession destinations', () => {
		expect(
			resolveConfessionDestination({
				id: '1012345678900020080',
				name: 'Voice',
				parent_id: null,
				type: CHANNEL_GUILD_VOICE,
			}),
		).toEqual({
			type: 'voice',
			channelId: '1012345678900020080',
		});
	});

	it.for([CHANNEL_ANNOUNCEMENT_THREAD, CHANNEL_PUBLIC_THREAD, CHANNEL_PRIVATE_THREAD] as const)(
		'preserves the state of thread destination type %s',
		type => {
			expect(
				resolveConfessionDestination({
					id: '2012345678900020080',
					name: 'Anonymous discussion',
					parent_id: '1012345678900020080',
					thread_metadata: { archived: false, locked: true },
					type,
				}),
			).toEqual({
				type: 'thread',
				channelId: '1012345678900020080',
				threadId: '2012345678900020080',
				isLocked: true,
				title: 'Anonymous discussion',
			});
		},
	);
});
