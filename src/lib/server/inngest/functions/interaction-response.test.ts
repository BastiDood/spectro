import { describe, expect, test } from 'vitest';

import {
	ERROR_INVALID_WEBHOOK_TOKEN,
	ERROR_MISSING_ACCESS,
	ERROR_UNKNOWN_WEBHOOK,
} from '#lib/server/models/discord/errors.ts';

import { isInteractionExpired } from './interaction-response.ts';

describe(isInteractionExpired, () => {
	test.for([
		{ code: ERROR_UNKNOWN_WEBHOOK, expired: true },
		{ code: ERROR_INVALID_WEBHOOK_TOKEN, expired: true },
		{ code: ERROR_MISSING_ACCESS, expired: false },
		{ code: 0, expired: false },
	])('returns $expired for code $code', ({ code, expired }) => {
		expect.assertions(1);
		expect(isInteractionExpired(code)).toBe(expired);
	});
});
