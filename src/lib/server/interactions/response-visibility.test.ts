import { describe, expect, test } from 'vitest';

import { OPTION_BOOLEAN } from '#lib/server/models/discord/interaction/application-command/chat-input/option/base.ts';

import { parsePublic } from './response-visibility.ts';

describe(parsePublic, () => {
	test('answers privately unless the user asks for a public response', () => {
		expect.assertions(3);
		expect(parsePublic()).toBe(false);
		expect(parsePublic({ type: OPTION_BOOLEAN, name: 'public', value: false })).toBe(false);
		expect(parsePublic({ type: OPTION_BOOLEAN, name: 'public', value: true })).toBe(true);
	});
});
