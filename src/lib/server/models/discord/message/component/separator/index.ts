import { COMPONENT_SEPARATOR } from '#lib/server/models/discord/message/component/base.ts';

export const SEPARATOR_SPACING_SMALL = 1;
export const SEPARATOR_SPACING_LARGE = 2;

export type SeparatorSpacing = typeof SEPARATOR_SPACING_SMALL | typeof SEPARATOR_SPACING_LARGE;

/**
 * Outbound interface for a separator component.
 * A layout component that adds vertical padding between other components.
 * Only available in messages with the IS_COMPONENTS_V2 flag.
 */
export interface MessageComponentSeparator {
	/** Component type identifier. */
	type: typeof COMPONENT_SEPARATOR;
	/** Whether to display a visual divider line. Defaults to true. */
	divider?: boolean;
	/** The size of the separator padding. Defaults to Small. */
	spacing?: SeparatorSpacing;
}
