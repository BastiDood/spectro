export const BUTTON_STYLE_PRIMARY = 1;
export const BUTTON_STYLE_SECONDARY = 2;
export const BUTTON_STYLE_SUCCESS = 3;
export const BUTTON_STYLE_DANGER = 4;
export const BUTTON_STYLE_LINK = 5;
export const BUTTON_STYLE_PREMIUM = 6;

export type MessageComponentButtonStyle =
	| typeof BUTTON_STYLE_PRIMARY
	| typeof BUTTON_STYLE_SECONDARY
	| typeof BUTTON_STYLE_SUCCESS
	| typeof BUTTON_STYLE_DANGER
	| typeof BUTTON_STYLE_LINK
	| typeof BUTTON_STYLE_PREMIUM;
