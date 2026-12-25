import { type InferOutput, literal, object } from 'valibot';

import {
	COMMAND_USER,
	InteractionApplicationCommandBase,
} from '#lib/server/models/discord/interaction/application-command/base.ts';
import { Snowflake } from '#lib/server/models/discord/snowflake.ts';

export const InteractionApplicationCommandUser = object({
	...InteractionApplicationCommandBase.entries,
	type: literal(COMMAND_USER),
	target_id: Snowflake,
	// TODO: resolved
});

export type InteractionApplicationCommandUser = InferOutput<
	typeof InteractionApplicationCommandUser
>;
