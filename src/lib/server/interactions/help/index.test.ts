import { describe, expect, test } from 'vitest';

import { OPTION_BOOLEAN } from '#lib/server/models/discord/interaction/application-command/chat-input/option/base.ts';

import { handleHelp } from './index.ts';

const ORIGIN = 'https://spectro.example';
const SILENT_COMPONENTS = 36_864;
const PRIVATE_SILENT_COMPONENTS = 36_928;

describe(handleHelp, () => {
	test('answers privately by default', () => {
		expect.assertions(1);
		const { flags } = handleHelp(ORIGIN, []);
		expect(flags).toBe(PRIVATE_SILENT_COMPONENTS);
	});

	test('answers publicly on request', () => {
		expect.assertions(1);
		const { flags } = handleHelp(ORIGIN, [
			{ type: OPTION_BOOLEAN, name: 'public', value: true },
		]);
		expect(flags).toBe(SILENT_COMPONENTS);
	});
});
