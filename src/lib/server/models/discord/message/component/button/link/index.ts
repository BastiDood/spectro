import { COMPONENT_BUTTON } from '#lib/server/models/discord/message/component/base.ts';
import { BUTTON_STYLE_LINK } from '#lib/server/models/discord/message/component/button/base.ts';
import type { Emoji } from '#lib/server/models/discord/message/component/emoji.ts';

/**
 * Outbound interface for a link button.
 * Note: Link buttons don't trigger interactions - they open URLs directly.
 */
export interface MessageComponentButtonLink {
	type: typeof COMPONENT_BUTTON;
	style: typeof BUTTON_STYLE_LINK;
	url: string;
	label?: string;
	disabled?: boolean;
	emoji?: Emoji;
}

/** Alias for backward compatibility. */
export type CreateButtonLink = MessageComponentButtonLink;
