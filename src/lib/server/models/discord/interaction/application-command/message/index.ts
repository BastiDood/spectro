import { type InferOutput, literal, object } from 'valibot';

import {
	COMMAND_MESSAGE,
	InteractionApplicationCommandBase,
} from '#lib/server/models/discord/interaction/application-command/base.ts';
import { Snowflake } from '#lib/server/models/discord/snowflake.ts';

export const InteractionApplicationCommandMessage = object({
	...InteractionApplicationCommandBase.entries,
	type: literal(COMMAND_MESSAGE),
	target_id: Snowflake,
	// TODO: resolved
});

export type InteractionApplicationCommandMessage = InferOutput<
	typeof InteractionApplicationCommandMessage
>;
