import { type InferOutput, literal, object } from 'valibot';

import {
	REFERENCE_FORWARD,
	MessageReferenceBase,
} from '#lib/server/models/discord/message/reference/base.ts';
import { Snowflake } from '#lib/server/models/discord/snowflake.ts';

export const MessageReferenceForward = object({
	...MessageReferenceBase.entries,
	type: literal(REFERENCE_FORWARD),
	channel_id: Snowflake,
});

export type MessageReferenceForward = InferOutput<typeof MessageReferenceForward>;
