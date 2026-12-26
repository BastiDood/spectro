import {
	array,
	type InferOutput,
	literal,
	number,
	object,
	optional,
	pipe,
	safeInteger,
} from 'valibot';

import { COMPONENT_CHANNEL_SELECT } from '#lib/server/models/discord/message/component/base.ts';
import { MessageComponentSelectBase } from '#lib/server/models/discord/message/component/select/base.ts';
import { Snowflake } from '#lib/server/models/discord/snowflake.ts';

export type ChannelSelectDefaultValue = InferOutput<typeof ChannelSelectDefaultValue>;
/**
 * Default value for a channel select menu.
 */
export const ChannelSelectDefaultValue = object({
	/** The ID of the channel. */
	id: Snowflake,
	/** The type of default value. */
	type: literal('channel'),
});

export type MessageComponentChannelSelect = InferOutput<typeof MessageComponentChannelSelect>;
/**
 * A select menu for selecting channels.
 * Available in messages and modals.
 */
export const MessageComponentChannelSelect = object({
	...MessageComponentSelectBase.entries,
	/** Component type identifier. */
	type: literal(COMPONENT_CHANNEL_SELECT),
	values: array(Snowflake),
	/** Channel types to include in the options. */
	channel_types: optional(array(pipe(number(), safeInteger()))),
	/** Default selected channels. */
	default_values: optional(array(ChannelSelectDefaultValue)),
});
