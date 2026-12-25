import { type InferOutput, literal, object, optional } from 'valibot';

import {
	REFERENCE_DEFAULT,
	MessageReferenceBase,
} from '#lib/server/models/discord/message/reference/base.ts';
import { Snowflake } from '#lib/server/models/discord/snowflake.ts';

export const MessageReferenceDefault = object({
	...MessageReferenceBase.entries,
	type: literal(REFERENCE_DEFAULT),
	channel_id: optional(Snowflake),
});

export type MessageReferenceDefault = InferOutput<typeof MessageReferenceDefault>;
