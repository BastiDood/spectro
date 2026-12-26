import * as v from 'valibot';

import { assertSingle } from '#lib/server/assert.ts';
import type { AllowedMentions } from '#lib/server/models/discord/allowed-mentions.ts';
import { Attachment } from '#lib/server/models/discord/attachment/index.ts';
import { Channel } from '#lib/server/models/discord/channel.ts';
import { Embed } from '#lib/server/models/discord/embed.ts';
import { Snowflake } from '#lib/server/models/discord/snowflake.ts';

import { MessageBase } from './base.ts';
import type { MessageComponent } from './component/index.ts';
import type { MessageReference } from './reference/index.ts';

export type ReturnedMedia = v.InferOutput<typeof Media>;
const Media = v.object({
	url: v.string(),
	proxy_url: v.optional(v.string()),
	content_type: v.optional(v.string()),
	width: v.nullish(v.number()),
	height: v.nullish(v.number()),
	attachment_id: v.optional(Snowflake),
});
const MediaComponent = v.object({
	items: v.optional(
		v.array(
			v.union([
				v.object({ media: Media }),
				v.object({ label: v.string(), components: v.array(v.unknown()) }),
			]),
		),
	),
	file: v.optional(Media),
});
const ReturnedComponent = v.object({
	...MediaComponent.entries,
	components: v.optional(v.array(MediaComponent)),
});
export type Message = v.InferOutput<typeof Message>;
/**
 * Inbound schema for parsed Message responses.
 * Only includes fields that are actually accessed in the codebase.
 */
export const Message = v.object({
	...MessageBase.entries,
	components: v.optional(v.array(ReturnedComponent)),
	attachments: v.optional(v.array(Attachment)),
	embeds: v.optional(v.array(Embed)),
	thread: v.optional(Channel),
});

export interface CreateMessageAttachment {
	id: number | string;
	filename: string;
	description?: string;
}

/**
 * Outbound interface for creating messages.
 * Includes all fields needed when sending to Discord.
 */
export interface CreateMessage {
	content?: string;
	nonce?: string;
	enforce_nonce?: boolean;
	/** Bitwise OR of the flags in `flags.ts`. */
	flags?: number;
	allowed_mentions?: Partial<AllowedMentions>;
	embeds?: Embed[];
	components?: MessageComponent[];
	message_reference?: MessageReference;
	attachments?: CreateMessageAttachment[];
}

/** Report only the failing field, never message contents or signed attachment URLs. */
export function parseDiscordMessage(input: unknown) {
	try {
		// Telemetry includes the cause stack, so keep input values out of its message.
		return v.parse(Message, input, { abortEarly: true, message: 'Invalid Discord message' });
	} catch (error) {
		if (!v.isValiError(error)) throw error;

		const issue = assertSingle(error.issues);
		throw new TypeError(
			`Invalid Discord message at ${v.getDotPath(issue) ?? 'root'} (expected ${issue.expected ?? issue.type})`,
			{ cause: error },
		);
	}
}
