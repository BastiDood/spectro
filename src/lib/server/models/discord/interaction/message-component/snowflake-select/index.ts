import { array, type InferOutput, object, picklist, string } from 'valibot';

import {
	COMPONENT_CHANNEL_SELECT,
	COMPONENT_MENTIONABLE_SELECT,
	COMPONENT_ROLE_SELECT,
	COMPONENT_USER_SELECT,
} from '#lib/server/models/discord/message/component/base.ts';
import { Snowflake } from '#lib/server/models/discord/snowflake.ts';

/**
 * Inbound schema for snowflake select interaction data (user, role, mentionable, channel).
 * Uses variant for component_type since these all share the same values structure.
 */
export const InteractionDataSnowflakeSelect = object({
	component_type: picklist([
		COMPONENT_USER_SELECT,
		COMPONENT_ROLE_SELECT,
		COMPONENT_MENTIONABLE_SELECT,
		COMPONENT_CHANNEL_SELECT,
	]),
	custom_id: string(),
	values: array(Snowflake),
});

export type InteractionDataSnowflakeSelect = InferOutput<typeof InteractionDataSnowflakeSelect>;
