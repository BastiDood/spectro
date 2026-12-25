import { type InferOutput, literal, object, optional, string } from 'valibot';

import { COMPONENT_TEXT_INPUT } from '#lib/server/models/discord/message/component/base.ts';

export const TEXT_INPUT_SHORT = 1;
export const TEXT_INPUT_LONG = 2;

export type MessageComponentTextInputStyle = typeof TEXT_INPUT_SHORT | typeof TEXT_INPUT_LONG;

/**
 * Inbound schema for TextInput - only fields Discord returns on modal submit.
 * Discord strips: style, label, min_length, max_length, required, placeholder.
 */
export const MessageComponentTextInput = object({
	type: literal(COMPONENT_TEXT_INPUT),
	custom_id: string(),
	value: optional(string()),
});

export type MessageComponentTextInput = InferOutput<typeof MessageComponentTextInput>;

/**
 * Outbound interface for creating a TextInput in modals.
 * All configuration fields are available when sending.
 */
export interface CreateMessageComponentTextInput {
	type: typeof COMPONENT_TEXT_INPUT;
	custom_id: string;
	style?: MessageComponentTextInputStyle;
	label?: string;
	min_length?: number;
	max_length?: number;
	required?: boolean;
	value?: string;
	placeholder?: string;
}
