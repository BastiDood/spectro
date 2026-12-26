import {
	type InferOutput,
	array,
	integer,
	maxValue,
	minValue,
	nullable,
	number,
	pipe,
	string,
	literal,
	object,
	variant,
} from 'valibot';

import {
	COMPONENT_STRING_SELECT,
	COMPONENT_CHANNEL_SELECT,
	COMPONENT_COLOR_PICKER,
	COMPONENT_LABEL,
} from '#lib/server/models/discord/message/component/base.ts';
import {
	type CreateMessageComponentFileUpload,
	MessageComponentFileUpload,
} from '#lib/server/models/discord/message/component/file-upload/index.ts';
import {
	MessageComponentChannelSelect,
	MessageComponentMentionableSelect,
	MessageComponentRoleSelect,
	MessageComponentUserSelect,
} from '#lib/server/models/discord/message/component/select/index.ts';
import {
	type CreateMessageComponentTextInput,
	MessageComponentTextInput,
} from '#lib/server/models/discord/message/component/text-input/index.ts';

export type LabelChildComponent = InferOutput<typeof LabelChildComponent>;
/**
 * Inbound Valibot variant for child components that can be wrapped by a Label.
 * Used for parsing modal submission responses.
 */
export const LabelChildComponent = variant('type', [
	object({
		type: literal(COMPONENT_STRING_SELECT),
		custom_id: string(),
		values: array(string()),
	}),
	object({
		type: literal(COMPONENT_COLOR_PICKER),
		custom_id: string(),
		value: nullable(pipe(number(), integer(), minValue(0), maxValue(0xff_ff_ff))),
	}),
	MessageComponentTextInput,
	MessageComponentUserSelect,
	MessageComponentRoleSelect,
	MessageComponentMentionableSelect,
	MessageComponentChannelSelect,
	MessageComponentFileUpload,
]);

/**
 * Outbound type for child components that can be wrapped by a Label.
 * Used for creating modal components.
 */
export type CreateLabelChildComponent =
	| CreateMessageComponentTextInput
	| CreateMessageComponentFileUpload
	| CreateColorPicker
	| CreateChannelSelect
	| CreateStringSelect;

interface CreateStringSelect {
	type: typeof COMPONENT_STRING_SELECT;
	custom_id: string;
	options: { label: string; value: string }[];
	placeholder: string;
	min_values: number;
	max_values: number;
	required: boolean;
}

interface CreateChannelSelect {
	type: typeof COMPONENT_CHANNEL_SELECT;
	custom_id: string;
	placeholder?: string;
	channel_types: number[];
	required: boolean;
	min_values: number;
	max_values: number;
}

interface CreateColorPicker {
	type: typeof COMPONENT_COLOR_PICKER;
	custom_id: string;
	required: boolean;
}

export type MessageComponentLabel = InferOutput<typeof MessageComponentLabel>;
/**
 * Inbound schema for Label component from modal submissions.
 * Only includes fields actually accessed. Discord strips: label, description.
 * We also omit id (never accessed).
 */
export const MessageComponentLabel = object({
	/** Component type identifier. */
	type: literal(COMPONENT_LABEL),
	/** The wrapped component. */
	component: LabelChildComponent,
});

/**
 * Outbound interface for creating a Label component in a modal.
 * The label field is required when sending modals.
 */
export interface CreateMessageComponentLabel {
	/** Component type identifier. */
	type: typeof COMPONENT_LABEL;
	/** Optional identifier for the component. */
	id?: number;
	/** The label text displayed above the component. Required when sending. */
	label: string;
	/** Optional description text displayed below the label. */
	description?: string;
	/** The wrapped component. */
	component: CreateLabelChildComponent;
}
