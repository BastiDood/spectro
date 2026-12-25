import { type InferOutput, object, optional, string } from 'valibot';

import { Resolved } from '#lib/server/models/discord/interaction/resolved.ts';

export const COMMAND_CHAT_INPUT = 1;
export const COMMAND_USER = 2;
export const COMMAND_MESSAGE = 3;
export const COMMAND_PRIMARY_ENTRY_POINT = 4;

export type InteractionApplicationCommandType =
	| typeof COMMAND_CHAT_INPUT
	| typeof COMMAND_USER
	| typeof COMMAND_MESSAGE
	| typeof COMMAND_PRIMARY_ENTRY_POINT;

export const InteractionApplicationCommandBase = object({
	name: string(),
	resolved: optional(Resolved),
});

export type InteractionApplicationCommandBase = InferOutput<
	typeof InteractionApplicationCommandBase
>;
