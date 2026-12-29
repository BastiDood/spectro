import * as v from 'valibot';

import { Snowflake } from '#lib/server/models/discord/snowflake.ts';

// The combined upload must be strictly under 20 decimal MB.
export const UPLOAD_LIMIT_BYTES = 20_000_000;

export type Attachment = v.InferOutput<typeof Attachment>;
export const Attachment = v.object({
	id: Snowflake,
	filename: v.string(),
	title: v.optional(v.string()),
	content_type: v.optional(v.string()),
	size: v.number(),
	url: v.string(),
	proxy_url: v.string(),
});
