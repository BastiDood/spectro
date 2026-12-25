import { boolean, type InferOutput, object, optional } from 'valibot';

import { Snowflake } from '#lib/server/models/discord/snowflake.ts';

export const REFERENCE_DEFAULT = 0;
export const REFERENCE_FORWARD = 1;

export type MessageReferenceType = typeof REFERENCE_DEFAULT | typeof REFERENCE_FORWARD;

export const MessageReferenceBase = object({
	message_id: optional(Snowflake),
	guild_id: optional(Snowflake),
	fail_if_not_exists: optional(boolean()),
});

export type MessageReferenceBase = InferOutput<typeof MessageReferenceBase>;
