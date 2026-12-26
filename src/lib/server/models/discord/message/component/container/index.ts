import type { MessageComponentActionRowButtons } from '#lib/server/models/discord/message/component/action-row/index.ts';
import {
	COMPONENT_COLLAPSIBLE,
	COMPONENT_CONTAINER,
} from '#lib/server/models/discord/message/component/base.ts';
import type { MessageComponentFile } from '#lib/server/models/discord/message/component/file/index.ts';
import type { MessageComponentMediaGallery } from '#lib/server/models/discord/message/component/media-gallery/index.ts';
import type { MessageComponentSection } from '#lib/server/models/discord/message/component/section/index.ts';
import type { MessageComponentSeparator } from '#lib/server/models/discord/message/component/separator/index.ts';
import type { MessageComponentTextDisplay } from '#lib/server/models/discord/message/component/text-display/index.ts';

type CollapsibleChild =
	| MessageComponentActionRowButtons
	| MessageComponentTextDisplay
	| MessageComponentSection
	| MessageComponentMediaGallery
	| MessageComponentSeparator
	| MessageComponentFile;

interface CollapsibleItem {
	label: string;
	components: CollapsibleChild[];
}

export interface MessageComponentCollapsible {
	type: typeof COMPONENT_COLLAPSIBLE;
	items: CollapsibleItem[];
}
export type ContainerChildComponent = CollapsibleChild | MessageComponentCollapsible;

/**
 * Outbound interface for a container component.
 * A layout component that visually groups a set of components.
 * Displays a border similar to an embed with an optional accent color.
 * Only available in messages with the IS_COMPONENTS_V2 flag.
 */
export interface MessageComponentContainer {
	/** Component type identifier. */
	type: typeof COMPONENT_CONTAINER;
	/** The child components inside the container. */
	components: ContainerChildComponent[];
	/** The accent color as RGB integer (0x000000 to 0xFFFFFF). */
	accent_color?: number | null;
	/** Whether the container should be blurred out as a spoiler. */
	spoiler?: boolean;
}
