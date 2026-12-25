import { type InferOutput, literal, object, string } from 'valibot';

import { COMPONENT_BUTTON } from '#lib/server/models/discord/message/component/base.ts';

/**
 * Inbound schema for button interaction data.
 * All button interactions have the same structure: just component_type and custom_id.
 * Note: Link buttons don't trigger interactions (they open URLs directly).
 */
export const InteractionDataButton = object({
	component_type: literal(COMPONENT_BUTTON),
	custom_id: string(),
});

export type InteractionDataButton = InferOutput<typeof InteractionDataButton>;
