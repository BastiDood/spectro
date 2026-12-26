import * as v from 'valibot';

import { Snowflake } from '#lib/server/models/discord/snowflake.ts';

export type Attachment = v.InferOutput<typeof Attachment>;
export const Attachment = v.object({
	id: Snowflake,
	filename: v.string(),
	content_type: v.optional(v.string()),
	size: v.number(),
	url: v.string(),
	proxy_url: v.string(),
});
