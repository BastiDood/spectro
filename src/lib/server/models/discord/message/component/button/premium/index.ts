import { COMPONENT_BUTTON } from '#lib/server/models/discord/message/component/base.ts';
import { BUTTON_STYLE_PREMIUM } from '#lib/server/models/discord/message/component/button/base.ts';
import type { Emoji } from '#lib/server/models/discord/message/component/emoji.ts';

/**
 * Outbound interface for a premium button (used for SKU purchases).
 */
export interface MessageComponentButtonPremium {
	type: typeof COMPONENT_BUTTON;
	style: typeof BUTTON_STYLE_PREMIUM;
	sku_id: string;
	label?: string;
	disabled?: boolean;
	emoji?: Emoji;
}

/** Alias for backward compatibility. */
export type CreateButtonPremium = MessageComponentButtonPremium;
