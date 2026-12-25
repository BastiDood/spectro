import { type InferOutput, literal, object } from 'valibot';

import { INTERACTION_PING, InteractionBase } from '#lib/server/models/discord/interaction/base.ts';

export const InteractionPing = object({
	...InteractionBase.entries,
	type: literal(INTERACTION_PING),
});

export type InteractionPing = InferOutput<typeof InteractionPing>;
