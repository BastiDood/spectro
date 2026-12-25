import {
	DiscordError,
	type DiscordErrorResponse,
	ERROR_UNKNOWN_WEBHOOK,
	parseDiscordErrorCode,
} from '#lib/server/models/discord/errors.ts';

/** Accepts a refused deletion only if there is nothing left to delete. */
export function assertAlreadyDeleted({ code, message }: DiscordErrorResponse) {
	if (parseDiscordErrorCode(code) !== ERROR_UNKNOWN_WEBHOOK) {
		throw new DiscordError(code, message);
	}
}
