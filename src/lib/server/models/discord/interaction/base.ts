import { type InferOutput, literal, object, optional, string } from 'valibot';

import { Channel } from '#lib/server/models/discord/channel.ts';
import { GuildMember } from '#lib/server/models/discord/interaction/guild-member.ts';
import { Message } from '#lib/server/models/discord/message/index.ts';
import { Snowflake } from '#lib/server/models/discord/snowflake.ts';

export const INTERACTION_PING = 1;
export const INTERACTION_APPLICATION_COMMAND = 2;
export const INTERACTION_MESSAGE_COMPONENT = 3;
export const INTERACTION_APPLICATION_COMMAND_AUTOCOMPLETE = 4;
export const INTERACTION_MODAL_SUBMIT = 5;

export type InteractionType =
	| typeof INTERACTION_PING
	| typeof INTERACTION_APPLICATION_COMMAND
	| typeof INTERACTION_MESSAGE_COMPONENT
	| typeof INTERACTION_APPLICATION_COMMAND_AUTOCOMPLETE
	| typeof INTERACTION_MODAL_SUBMIT;

export const InteractionBase = object({
	version: literal(1),
	id: Snowflake,
	application_id: Snowflake,
	guild_id: optional(Snowflake),
	channel_id: optional(Snowflake),
	channel: optional(Channel),
	token: string(),
	member: optional(GuildMember),
	message: optional(Message),
});

export type InteractionBase = InferOutput<typeof InteractionBase>;
