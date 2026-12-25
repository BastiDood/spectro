import {
	boolean,
	type InferOutput,
	maxValue,
	minValue,
	number,
	object,
	optional,
	pipe,
	safeInteger,
	string,
} from 'valibot';

const MaxItems = maxValue<number, 25>(25);

export type MessageComponentSelectBase = InferOutput<typeof MessageComponentSelectBase>;
/**
 * Base properties shared by all select menu components.
 */
export const MessageComponentSelectBase = object({
	/** A developer-defined identifier for the select menu. */
	custom_id: string(),
	/** Placeholder text shown when nothing is selected. */
	placeholder: optional(string()),
	/** Minimum number of items that must be chosen. Defaults to 1. */
	min_values: optional(pipe(number(), safeInteger(), minValue(0), MaxItems)),
	/** Maximum number of items that can be chosen. Defaults to 1. */
	max_values: optional(pipe(number(), safeInteger(), minValue(1), MaxItems)),
	/** Whether the select menu is disabled. */
	disabled: optional(boolean()),
});
