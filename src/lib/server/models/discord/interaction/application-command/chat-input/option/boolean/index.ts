import { boolean, type InferOutput, literal, object } from 'valibot';

import {
	OPTION_BOOLEAN,
	InteractionApplicationCommandChatInputOptionBase,
} from '#lib/server/models/discord/interaction/application-command/chat-input/option/base.ts';

export const InteractionApplicationCommandChatInputOptionBoolean = object({
	...InteractionApplicationCommandChatInputOptionBase.entries,
	type: literal(OPTION_BOOLEAN),
	value: boolean(),
});

export type InteractionApplicationCommandChatInputOptionBoolean = InferOutput<
	typeof InteractionApplicationCommandChatInputOptionBoolean
>;
