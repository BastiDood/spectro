import { ok } from 'node:assert/strict';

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
	type Channel,
	type ChannelType,
} from '#lib/server/models/discord/channel.ts';
import { RESPONSE_CHANNEL_MESSAGE_WITH_SOURCE } from '#lib/server/models/discord/interaction-response/base.ts';
import type { InteractionResponse } from '#lib/server/models/discord/interaction-response/index.ts';
import { EPHEMERAL } from '#lib/server/models/discord/message/flags.ts';
import type { Snowflake } from '#lib/server/models/discord/snowflake.ts';
import { Logger } from '#lib/server/telemetry/logger/index.ts';

const SERVICE_NAME = 'webhook.interaction.channel-context';
const logger = Logger.byName(SERVICE_NAME);

export type ChannelRefInput = Pick<Channel, 'id' | 'parent_id' | 'type'>;

export type ConfessionDestinationType = 'channel' | 'thread' | 'voice';

export interface ConfessionChannelDestination {
	type: 'channel';
	channelId: Snowflake;
}

export interface ConfessionThreadDestination {
	type: 'thread';
	channelId: Snowflake;
	threadId: Snowflake;
	isLocked: boolean;
	title: string;
}

export interface ConfessionVoiceDestination {
	type: 'voice';
	channelId: Snowflake;
}

export type ConfessionDestination =
	| ConfessionChannelDestination
	| ConfessionThreadDestination
	| ConfessionVoiceDestination;

export class UnsupportedConfessionChannelError extends Error {
	override name = 'UnsupportedConfessionChannelError';
	readonly channelType: ChannelType;

	constructor(channelType: ChannelType, options?: ErrorOptions) {
		super('Spectro only supports text channels, voice channels, and threads.', options);
		this.channelType = channelType;
	}

	static throwNew(channelType: ChannelType): never {
		const error = new UnsupportedConfessionChannelError(channelType);
		logger.error(
			error.message,
			'spectro.discord.interaction.confession_channel.unsupported.exception',
			{ attributes: { 'spectro.discord.channel.type': error.channelType }, error },
		);
		throw error;
	}
}

/** Replies to commands from channels that Spectro does not support. */
export async function recoverUnsupportedChannel(
	handle: () => InteractionResponse | Promise<InteractionResponse>,
): Promise<InteractionResponse> {
	try {
		return await handle();
	} catch (error) {
		if (!(error instanceof UnsupportedConfessionChannelError)) throw error;
		logger.warn(
			'Unsupported channel failure returned to the user',
			'spectro.discord.interaction.confession_channel.failure_recovered.exception',
			{ error },
		);

		return {
			type: RESPONSE_CHANNEL_MESSAGE_WITH_SOURCE,
			data: { flags: EPHEMERAL, allowed_mentions: { parse: [] }, content: error.message },
		};
	}
}

export function resolveConfessionDestination(
	channel: Pick<Channel, 'id' | 'name' | 'parent_id' | 'thread_metadata' | 'type'>,
): ConfessionDestination {
	switch (channel.type) {
		case CHANNEL_GUILD_TEXT:
			return {
				type: 'channel',
				channelId: resolveConfessionChannelId(channel),
			};
		case CHANNEL_GUILD_VOICE:
			return {
				type: 'voice',
				channelId: resolveConfessionChannelId(channel),
			};
		case CHANNEL_ANNOUNCEMENT_THREAD:
		case CHANNEL_PUBLIC_THREAD:
		case CHANNEL_PRIVATE_THREAD:
			ok(typeof channel.thread_metadata !== 'undefined');
			ok(typeof channel.name === 'string');

			return {
				type: 'thread',
				channelId: resolveConfessionChannelId(channel),
				threadId: channel.id,
				isLocked: channel.thread_metadata.locked,
				title: channel.name,
			};
		case CHANNEL_DIRECT_MESSAGE:
		case CHANNEL_GROUP_DIRECT_MESSAGE:
		case CHANNEL_GUILD_ANNOUNCEMENT:
		case CHANNEL_GUILD_CATEGORY:
		case CHANNEL_GUILD_DIRECTORY:
		case CHANNEL_GUILD_FORUM:
		case CHANNEL_GUILD_MEDIA:
		case CHANNEL_GUILD_STAGE_VOICE:
			UnsupportedConfessionChannelError.throwNew(channel.type);
	}
}

export function resolveConfessionChannelId({ type, id, parent_id }: ChannelRefInput): Snowflake {
	switch (type) {
		case CHANNEL_GUILD_TEXT:
		case CHANNEL_GUILD_VOICE:
			return id;
		case CHANNEL_ANNOUNCEMENT_THREAD:
		case CHANNEL_PUBLIC_THREAD:
		case CHANNEL_PRIVATE_THREAD:
			ok(typeof parent_id !== 'undefined');
			ok(parent_id !== null);

			return parent_id;
		case CHANNEL_DIRECT_MESSAGE:
		case CHANNEL_GROUP_DIRECT_MESSAGE:
		case CHANNEL_GUILD_ANNOUNCEMENT:
		case CHANNEL_GUILD_CATEGORY:
		case CHANNEL_GUILD_DIRECTORY:
		case CHANNEL_GUILD_FORUM:
		case CHANNEL_GUILD_MEDIA:
		case CHANNEL_GUILD_STAGE_VOICE:
			UnsupportedConfessionChannelError.throwNew(type);
	}
}

export interface ModalChannelContext {
	channelId: Snowflake;
	/** Both are `null` outside threads. */
	isLockedThread: boolean | null;
	threadTitle: string | null;
}

/** Describes the channel that a modal was submitted from. */
export function resolveModalChannel({
	type,
	thread_metadata,
	name,
	id,
}: Pick<Channel, 'id' | 'name' | 'thread_metadata' | 'type'>): ModalChannelContext {
	switch (type) {
		case CHANNEL_ANNOUNCEMENT_THREAD:
		case CHANNEL_PUBLIC_THREAD:
		case CHANNEL_PRIVATE_THREAD:
			ok(typeof thread_metadata !== 'undefined');
			ok(typeof name === 'string');

			return {
				channelId: id,
				isLockedThread: thread_metadata.locked,
				threadTitle: name,
			};
		case CHANNEL_DIRECT_MESSAGE:
		case CHANNEL_GROUP_DIRECT_MESSAGE:
		case CHANNEL_GUILD_ANNOUNCEMENT:
		case CHANNEL_GUILD_CATEGORY:
		case CHANNEL_GUILD_DIRECTORY:
		case CHANNEL_GUILD_FORUM:
		case CHANNEL_GUILD_MEDIA:
		case CHANNEL_GUILD_STAGE_VOICE:
		case CHANNEL_GUILD_TEXT:
		case CHANNEL_GUILD_VOICE:
			return {
				channelId: id,
				isLockedThread: null,
				threadTitle: null,
			};
	}
}
