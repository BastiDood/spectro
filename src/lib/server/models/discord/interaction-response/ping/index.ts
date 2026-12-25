import { RESPONSE_PONG } from '#lib/server/models/discord/interaction-response/base.ts';

export interface InteractionResponsePing {
	type: typeof RESPONSE_PONG;
}
