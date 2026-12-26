import {
	boolean,
	type InferOutput,
	nullish,
	object,
	optional,
	picklist,
	pipe,
	string,
	toBigint,
} from 'valibot';

import { Snowflake } from '#lib/server/models/discord/snowflake.ts';

export const CHANNEL_GUILD_TEXT = 0;
export const CHANNEL_DIRECT_MESSAGE = 1;
export const CHANNEL_GUILD_VOICE = 2;
export const CHANNEL_GROUP_DIRECT_MESSAGE = 3;
export const CHANNEL_GUILD_CATEGORY = 4;
export const CHANNEL_GUILD_ANNOUNCEMENT = 5;
export const CHANNEL_ANNOUNCEMENT_THREAD = 10;
export const CHANNEL_PUBLIC_THREAD = 11;
export const CHANNEL_PRIVATE_THREAD = 12;
export const CHANNEL_GUILD_STAGE_VOICE = 13;
export const CHANNEL_GUILD_DIRECTORY = 14;
export const CHANNEL_GUILD_FORUM = 15;
export const CHANNEL_GUILD_MEDIA = 16;

/** @see https://discord.com/developers/docs/resources/channel#channel-object-channel-types */
export type ChannelType =
	| typeof CHANNEL_GUILD_TEXT
	| typeof CHANNEL_DIRECT_MESSAGE
	| typeof CHANNEL_GUILD_VOICE
	| typeof CHANNEL_GROUP_DIRECT_MESSAGE
	| typeof CHANNEL_GUILD_CATEGORY
	| typeof CHANNEL_GUILD_ANNOUNCEMENT
	| typeof CHANNEL_ANNOUNCEMENT_THREAD
	| typeof CHANNEL_PUBLIC_THREAD
	| typeof CHANNEL_PRIVATE_THREAD
	| typeof CHANNEL_GUILD_STAGE_VOICE
	| typeof CHANNEL_GUILD_DIRECTORY
	| typeof CHANNEL_GUILD_FORUM
	| typeof CHANNEL_GUILD_MEDIA;

export type Channel = InferOutput<typeof Channel>;
export const Channel = object({
	id: Snowflake,
	name: nullish(string()),
	permissions: optional(pipe(string(), toBigint())),
	type: picklist([
		CHANNEL_GUILD_TEXT,
		CHANNEL_DIRECT_MESSAGE,
		CHANNEL_GUILD_VOICE,
		CHANNEL_GROUP_DIRECT_MESSAGE,
		CHANNEL_GUILD_CATEGORY,
		CHANNEL_GUILD_ANNOUNCEMENT,
		CHANNEL_ANNOUNCEMENT_THREAD,
		CHANNEL_PUBLIC_THREAD,
		CHANNEL_PRIVATE_THREAD,
		CHANNEL_PRIVATE_THREAD,
		CHANNEL_GUILD_STAGE_VOICE,
		CHANNEL_GUILD_DIRECTORY,
		CHANNEL_GUILD_FORUM,
		CHANNEL_GUILD_MEDIA,
	]),
	parent_id: nullish(Snowflake),
	thread_metadata: optional(
		object({
			archived: boolean(),
			locked: boolean(),
		}),
	),
});

export interface CreatePublicThread {
	name: string;
	type: typeof CHANNEL_PUBLIC_THREAD;
}

export interface CreatePublicThreadFromMessage {
	name: string;
}
