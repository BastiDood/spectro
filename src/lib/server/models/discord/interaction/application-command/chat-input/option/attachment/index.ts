import { type InferOutput, literal, object } from 'valibot';

import {
	OPTION_ATTACHMENT,
	InteractionApplicationCommandChatInputOptionBase,
} from '#lib/server/models/discord/interaction/application-command/chat-input/option/base.ts';
import { Snowflake } from '#lib/server/models/discord/snowflake.ts';

export const InteractionApplicationCommandChatInputOptionAttachment = object({
	...InteractionApplicationCommandChatInputOptionBase.entries,
	type: literal(OPTION_ATTACHMENT),
	value: Snowflake,
});

export type InteractionApplicationCommandChatInputOptionAttachment = InferOutput<
	typeof InteractionApplicationCommandChatInputOptionAttachment
>;
