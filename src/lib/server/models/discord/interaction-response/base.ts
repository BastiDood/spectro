/** Acknowledge a ping interaction. */
export const RESPONSE_PONG = 1;
/** Respond to an interaction with a message. */
export const RESPONSE_CHANNEL_MESSAGE_WITH_SOURCE = 4;
/** Acknowledge the interaction and edit the response later. User sees a loading state. */
export const RESPONSE_DEFERRED_CHANNEL_MESSAGE_WITH_SOURCE = 5;
/** Acknowledge the interaction, but edit the response later. User does not see loading state. */
export const RESPONSE_DEFERRED_UPDATE_MESSAGE = 6;
/** For components, edit the message the component was attached to. */
export const RESPONSE_UPDATE_MESSAGE = 7;
/** Respond to an autocomplete interaction with suggested choices. */
export const RESPONSE_APPLICATION_COMMAND_AUTOCOMPLETE_RESULT = 8;
/** Respond to an interaction with a popup modal. */
export const RESPONSE_MODAL = 9;
/**
 * Launch the Activity associated with the app. Only available for apps with [Activities] enabled.
 *
 * [Activities]: https://discord.com/developers/docs/activities/overview
 */
export const RESPONSE_LAUNCH_ACTIVITY = 12;

export type InteractionResponseType =
	| typeof RESPONSE_PONG
	| typeof RESPONSE_CHANNEL_MESSAGE_WITH_SOURCE
	| typeof RESPONSE_DEFERRED_CHANNEL_MESSAGE_WITH_SOURCE
	| typeof RESPONSE_DEFERRED_UPDATE_MESSAGE
	| typeof RESPONSE_UPDATE_MESSAGE
	| typeof RESPONSE_APPLICATION_COMMAND_AUTOCOMPLETE_RESULT
	| typeof RESPONSE_MODAL
	| typeof RESPONSE_LAUNCH_ACTIVITY;
