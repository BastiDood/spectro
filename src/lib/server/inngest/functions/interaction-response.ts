import { NonRetriableError } from 'inngest';

import {
	DiscordError,
	ERROR_INVALID_WEBHOOK_TOKEN,
	ERROR_UNKNOWN_WEBHOOK,
} from '#lib/server/models/discord/errors.ts';
import type { Message } from '#lib/server/models/discord/message/index.ts';
import type { Logger } from '#lib/server/telemetry/logger/index.ts';

interface InteractionResponseContext {
	logger: Logger;
	/** Names the rejected operation in the log and the error, such as `verdict failure follow-up`. */
	operation: string;
	eventName: string;
}

/**
 * Sends a response through an interaction webhook. Its token never becomes valid again after
 * Discord rejects it, so that failure is not retried.
 *
 * @throws {NonRetriableError} If the interaction webhook has expired.
 */
export async function respondToInteraction(
	{ logger, operation, eventName }: InteractionResponseContext,
	send: () => Promise<Message>,
) {
	try {
		await send();
	} catch (error) {
		if (!(error instanceof DiscordError) || !isInteractionExpired(error.code)) throw error;

		const wrapped = new NonRetriableError(`discord rejected ${operation}`, { cause: error });
		logger.error(`Discord rejected ${operation}`, eventName, {
			attributes: { 'spectro.discord.error.code': error.code },
			error: wrapped,
		});
		throw wrapped;
	}
}

/** Discord never accepts an interaction webhook again after it returns one of these codes. */
export function isInteractionExpired(code: number) {
	switch (code) {
		case ERROR_UNKNOWN_WEBHOOK:
		case ERROR_INVALID_WEBHOOK_TOKEN:
			return true;
		default:
			return false;
	}
}
