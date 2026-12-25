import { type InferOutput, object, picklist } from 'valibot';

import {
	OPTION_CHANNEL,
	OPTION_MENTIONABLE,
	OPTION_ROLE,
	OPTION_USER,
	InteractionApplicationCommandChatInputOptionBase,
} from '#lib/server/models/discord/interaction/application-command/chat-input/option/base.ts';
import { Snowflake } from '#lib/server/models/discord/snowflake.ts';

export const InteractionApplicationCommandChatInputOptionSnowflake = object({
	type: picklist([OPTION_USER, OPTION_CHANNEL, OPTION_ROLE, OPTION_MENTIONABLE]),
	value: Snowflake,
	...InteractionApplicationCommandChatInputOptionBase.entries,
});

export type InteractionApplicationCommandChatInputOptionSnowflake = InferOutput<
	typeof InteractionApplicationCommandChatInputOptionSnowflake
>;
