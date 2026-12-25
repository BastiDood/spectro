import { type InferOutput, literal, number, object, pipe, safeInteger } from 'valibot';

import {
	OPTION_INTEGER,
	InteractionApplicationCommandChatInputOptionBase,
} from '#lib/server/models/discord/interaction/application-command/chat-input/option/base.ts';

export const InteractionApplicationCommandChatInputOptionInteger = object({
	...InteractionApplicationCommandChatInputOptionBase.entries,
	type: literal(OPTION_INTEGER),
	value: pipe(number(), safeInteger()),
});

export type InteractionApplicationCommandChatInputOptionInteger = InferOutput<
	typeof InteractionApplicationCommandChatInputOptionInteger
>;
