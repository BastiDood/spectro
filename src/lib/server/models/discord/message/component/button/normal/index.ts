import { COMPONENT_BUTTON } from '#lib/server/models/discord/message/component/base.ts';
import {
	BUTTON_STYLE_DANGER,
	BUTTON_STYLE_PRIMARY,
	BUTTON_STYLE_SECONDARY,
	BUTTON_STYLE_SUCCESS,
} from '#lib/server/models/discord/message/component/button/base.ts';
import type { Emoji } from '#lib/server/models/discord/message/component/emoji.ts';

/**
 * Outbound interface for a normal (non-link, non-premium) button.
 */
export interface MessageComponentButtonNormal {
	type: typeof COMPONENT_BUTTON;
	style:
		| typeof BUTTON_STYLE_PRIMARY
		| typeof BUTTON_STYLE_SECONDARY
		| typeof BUTTON_STYLE_SUCCESS
		| typeof BUTTON_STYLE_DANGER;
	custom_id: string;
	label?: string;
	disabled?: boolean;
	emoji?: Emoji;
}

/** Alias for backward compatibility. */
export type CreateButtonNormal = MessageComponentButtonNormal;
