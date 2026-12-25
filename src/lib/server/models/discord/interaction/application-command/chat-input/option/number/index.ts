import { type InferOutput, literal, number, object } from 'valibot';

import {
	OPTION_NUMBER,
	InteractionApplicationCommandChatInputOptionBase,
} from '#lib/server/models/discord/interaction/application-command/chat-input/option/base.ts';

export const InteractionApplicationCommandChatInputOptionNumber = object({
	...InteractionApplicationCommandChatInputOptionBase.entries,
	type: literal(OPTION_NUMBER),
	value: number(),
});

export type InteractionApplicationCommandChatInputOptionNumber = InferOutput<
	typeof InteractionApplicationCommandChatInputOptionNumber
>;
