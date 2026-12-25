import { check, type InferOutput, number, object, pipe, safeInteger, string } from 'valibot';

export const ERROR_UNKNOWN_CHANNEL = 10003;
export const ERROR_UNKNOWN_WEBHOOK = 10015;
export const ERROR_MISSING_ACCESS = 50001;
export const ERROR_MISSING_PERMISSIONS = 50013;
export const ERROR_INVALID_WEBHOOK_TOKEN = 50027;
export const ERROR_INVALID_FORM_BODY = 50035;
export const ERROR_THREAD_ALREADY_CREATED_FOR_MESSAGE = 160004;
export const ERROR_THREAD_LOCKED = 160005;
export const ERROR_MAX_ACTIVE_THREADS_REACHED = 160006;

export type DiscordErrorCode =
	| typeof ERROR_UNKNOWN_CHANNEL
	| typeof ERROR_UNKNOWN_WEBHOOK
	| typeof ERROR_MISSING_ACCESS
	| typeof ERROR_MISSING_PERMISSIONS
	| typeof ERROR_INVALID_WEBHOOK_TOKEN
	| typeof ERROR_INVALID_FORM_BODY
	| typeof ERROR_THREAD_ALREADY_CREATED_FOR_MESSAGE
	| typeof ERROR_THREAD_LOCKED
	| typeof ERROR_MAX_ACTIVE_THREADS_REACHED;

/** Narrows a raw Discord error code to a known {@linkcode DiscordErrorCode}, or `null` if Spectro does not handle it. */
export function parseDiscordErrorCode(code: number) {
	switch (code) {
		case ERROR_UNKNOWN_CHANNEL:
		case ERROR_UNKNOWN_WEBHOOK:
		case ERROR_MISSING_ACCESS:
		case ERROR_MISSING_PERMISSIONS:
		case ERROR_INVALID_WEBHOOK_TOKEN:
		case ERROR_INVALID_FORM_BODY:
		case ERROR_THREAD_ALREADY_CREATED_FOR_MESSAGE:
		case ERROR_THREAD_LOCKED:
		case ERROR_MAX_ACTIVE_THREADS_REACHED:
			return code;
		default:
			return null;
	}
}

export const DiscordErrorResponse = object({
	code: pipe(
		number(),
		safeInteger(),
		check(num => num >= 0),
	),
	message: string(),
});

export type DiscordErrorResponse = InferOutput<typeof DiscordErrorResponse>;

export class DiscordError extends Error {
	override name = 'DiscordError';

	constructor(
		public readonly code: number,
		message: string,
	) {
		super(`Discord returned error code ${code}: ${message}`);
	}
}
