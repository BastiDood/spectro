import { describe, expect, test } from 'vitest';

import {
	OPTION_INTEGER,
	OPTION_STRING,
} from '#lib/server/models/discord/interaction/application-command/chat-input/option/base.ts';

import { parseConfessionId } from './options.ts';

const CONFESSION = { type: OPTION_INTEGER, name: 'confession', value: 42 } as const;

describe(parseConfessionId, () => {
	test('reads the confession number', () => {
		expect.assertions(1);
		expect(parseConfessionId([CONFESSION])).toBe(42n);
	});

	test('rejects a missing option', () => {
		expect.assertions(1);
		expect(() => parseConfessionId([])).toThrow(
			expect.objectContaining({ code: 'ERR_ASSERTION' }),
		);
	});

	test.for([
		{ scenario: 'an extra option', options: [CONFESSION, CONFESSION], actual: 1, expected: 0 },
		{
			scenario: 'another option type',
			options: [{ type: OPTION_STRING, name: 'confession', value: '42' }] as const,
			actual: OPTION_STRING,
			expected: OPTION_INTEGER,
		},
		{
			scenario: 'another option name',
			options: [{ ...CONFESSION, name: 'other' }],
			actual: 'other',
			expected: 'confession',
		},
	])('rejects $scenario', ({ options, actual, expected }) => {
		expect.assertions(1);
		expect(() => parseConfessionId([...options])).toThrow(
			expect.objectContaining({
				code: 'ERR_ASSERTION',
				actual,
				expected,
				operator: 'strictEqual',
			}),
		);
	});
});
