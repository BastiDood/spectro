import { array, type InferOutput, literal, object, string } from 'valibot';

import { COMPONENT_STRING_SELECT } from '#lib/server/models/discord/message/component/base.ts';

export type InteractionDataStringSelect = InferOutput<typeof InteractionDataStringSelect>;
/**
 * Inbound schema for string select interaction data.
 */
export const InteractionDataStringSelect = object({
	component_type: literal(COMPONENT_STRING_SELECT),
	custom_id: string(),
	values: array(string()),
});
