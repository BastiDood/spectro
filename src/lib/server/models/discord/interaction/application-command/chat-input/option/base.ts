import { type InferOutput, object, string } from 'valibot';

export const OPTION_SUB_COMMAND = 1;
export const OPTION_SUB_COMMAND_GROUP = 2;
export const OPTION_STRING = 3;
export const OPTION_INTEGER = 4;
export const OPTION_BOOLEAN = 5;
export const OPTION_USER = 6;
export const OPTION_CHANNEL = 7;
export const OPTION_ROLE = 8;
export const OPTION_MENTIONABLE = 9;
export const OPTION_NUMBER = 10;
export const OPTION_ATTACHMENT = 11;

export type InteractionApplicationCommandChatInputOptionType =
	| typeof OPTION_SUB_COMMAND
	| typeof OPTION_SUB_COMMAND_GROUP
	| typeof OPTION_STRING
	| typeof OPTION_INTEGER
	| typeof OPTION_BOOLEAN
	| typeof OPTION_USER
	| typeof OPTION_CHANNEL
	| typeof OPTION_ROLE
	| typeof OPTION_MENTIONABLE
	| typeof OPTION_NUMBER
	| typeof OPTION_ATTACHMENT;

export const InteractionApplicationCommandChatInputOptionBase = object({ name: string() });

export type InteractionApplicationCommandChatInputOptionBase = InferOutput<
	typeof InteractionApplicationCommandChatInputOptionBase
>;
