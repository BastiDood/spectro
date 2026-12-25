import { type InferOutput, literal, object, string } from 'valibot';

import {
	OPTION_STRING,
	InteractionApplicationCommandChatInputOptionBase,
} from '#lib/server/models/discord/interaction/application-command/chat-input/option/base.ts';

export const InteractionApplicationCommandChatInputOptionString = object({
	...InteractionApplicationCommandChatInputOptionBase.entries,
	type: literal(OPTION_STRING),
	value: string(),
});

export type InteractionApplicationCommandChatInputString = InferOutput<
	typeof InteractionApplicationCommandChatInputOptionString
>;
