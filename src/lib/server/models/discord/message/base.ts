import { type InferOutput, object } from 'valibot';

import { Snowflake } from '#lib/server/models/discord/snowflake.ts';
import { Timestamp } from '#lib/server/models/discord/timestamp.ts';

/**
 * Inbound schema for parsed Message responses.
 * Only includes fields that are actually accessed in the codebase.
 */
export const MessageBase = object({
	id: Snowflake,
	channel_id: Snowflake,
	timestamp: Timestamp,
});

export type MessageBase = InferOutput<typeof MessageBase>;
