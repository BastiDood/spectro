import { describe, expect, test } from 'vitest';

import {
	DiscordError,
	ERROR_INVALID_WEBHOOK_TOKEN,
	ERROR_UNKNOWN_WEBHOOK,
} from '#lib/server/models/discord/errors.ts';

import { assertAlreadyDeleted } from './deletion.ts';

describe(assertAlreadyDeleted, () => {
	test('accepts a webhook that is already gone', () => {
		expect.assertions(1);
		expect(() =>
			assertAlreadyDeleted({ code: ERROR_UNKNOWN_WEBHOOK, message: 'Unknown Webhook' }),
		).not.toThrow();
	});

	test.for([
		{ code: ERROR_INVALID_WEBHOOK_TOKEN, message: 'Invalid Webhook Token' },
		{ code: 0, message: '500: Internal Server Error' },
	])('rejects code $code', ({ code, message }) => {
		expect.assertions(1);
		expect(() => assertAlreadyDeleted({ code, message })).toThrow(
			new DiscordError(code, message),
		);
	});
});
