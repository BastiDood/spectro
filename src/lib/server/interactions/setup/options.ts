import { ok, strictEqual } from 'node:assert/strict';

import {
	type ChannelRefInput,
	resolveConfessionChannelId,
} from '#lib/server/interactions/confession-context.ts';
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
	type ChannelType,
} from '#lib/server/models/discord/channel.ts';
import {
	OPTION_ATTACHMENT,
	OPTION_BOOLEAN,
	OPTION_CHANNEL,
	OPTION_INTEGER,
	OPTION_MENTIONABLE,
	OPTION_NUMBER,
	OPTION_ROLE,
	OPTION_STRING,
	OPTION_SUB_COMMAND,
	OPTION_SUB_COMMAND_GROUP,
	OPTION_USER,
} from '#lib/server/models/discord/interaction/application-command/chat-input/option/base.ts';
import type { InteractionApplicationCommandChatInputOption } from '#lib/server/models/discord/interaction/application-command/chat-input/option/index.ts';
import type { Snowflake } from '#lib/server/models/discord/snowflake.ts';

import { UnexpectedSetupArgumentError, UnexpectedSetupOptionTypeError } from './errors.ts';

/** Without `confession-channel`, the settings apply to the current channel. */
export function parseSetupOptions(
	currentChannel: ChannelRefInput,
	options: InteractionApplicationCommandChatInputOption[],
) {
	let logChannelId: Snowflake | null = null;
	let targetChannelId: Snowflake | null = null;
	let label: string | null = null;
	let color: string | null = null;
	let isApprovalRequired: boolean | null = null;
	for (const option of options) {
		switch (option.type) {
			case OPTION_CHANNEL:
				switch (option.name) {
					case 'log-channel':
						logChannelId = option.value;
						break;
					case 'confession-channel':
						targetChannelId = option.value;
						break;
					default:
						UnexpectedSetupArgumentError.throwNew(option.name);
				}
				break;
			case OPTION_STRING:
				switch (option.name) {
					case 'label':
						label = option.value;
						break;
					case 'color':
						color = option.value;
						break;
					default:
						UnexpectedSetupArgumentError.throwNew(option.name);
				}
				break;
			case OPTION_BOOLEAN:
				strictEqual(option.name, 'approval');
				isApprovalRequired = option.value;
				break;
			case OPTION_ATTACHMENT:
			case OPTION_INTEGER:
			case OPTION_MENTIONABLE:
			case OPTION_NUMBER:
			case OPTION_ROLE:
			case OPTION_SUB_COMMAND:
			case OPTION_SUB_COMMAND_GROUP:
			case OPTION_USER:
				UnexpectedSetupOptionTypeError.throwNew(option.type);
		}
	}

	ok(logChannelId !== null);
	return {
		logChannelId,
		targetChannelId,
		effectiveTargetChannelId: targetChannelId ?? resolveConfessionChannelId(currentChannel),
		label,
		color,
		isApprovalRequired,
	};
}

/** Discord offers only text and voice channels for `log-channel`. */
export function assertLogChannelType(type: ChannelType) {
	switch (type) {
		case CHANNEL_GUILD_TEXT:
		case CHANNEL_GUILD_VOICE:
			break;
		case CHANNEL_ANNOUNCEMENT_THREAD:
		case CHANNEL_DIRECT_MESSAGE:
		case CHANNEL_GROUP_DIRECT_MESSAGE:
		case CHANNEL_GUILD_ANNOUNCEMENT:
		case CHANNEL_GUILD_CATEGORY:
		case CHANNEL_GUILD_DIRECTORY:
		case CHANNEL_GUILD_FORUM:
		case CHANNEL_GUILD_MEDIA:
		case CHANNEL_GUILD_STAGE_VOICE:
		case CHANNEL_PRIVATE_THREAD:
		case CHANNEL_PUBLIC_THREAD:
			strictEqual(type, CHANNEL_GUILD_TEXT);
	}
}
