import {
	RESPONSE_CHANNEL_MESSAGE_WITH_SOURCE,
	RESPONSE_DEFERRED_CHANNEL_MESSAGE_WITH_SOURCE,
	RESPONSE_DEFERRED_UPDATE_MESSAGE,
	RESPONSE_UPDATE_MESSAGE,
} from '#lib/server/models/discord/interaction-response/base.ts';
import type { CreateMessage } from '#lib/server/models/discord/message/index.ts';

export interface InteractionResponseMessage {
	type:
		| typeof RESPONSE_CHANNEL_MESSAGE_WITH_SOURCE
		| typeof RESPONSE_DEFERRED_CHANNEL_MESSAGE_WITH_SOURCE
		| typeof RESPONSE_DEFERRED_UPDATE_MESSAGE
		| typeof RESPONSE_UPDATE_MESSAGE;
	data?: Partial<CreateMessage>;
}
