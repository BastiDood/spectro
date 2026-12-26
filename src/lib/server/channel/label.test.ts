import { expect, test } from 'vitest';

import { escapeMetadata, LINE_BREAK } from './label.ts';

test('rejects line breaks that could introduce another metadata field', () => {
	expect.assertions(2);
	expect('Primary Confessions').not.toMatch(LINE_BREAK);
	expect('Title\r\n- Author: someone else').toMatch(LINE_BREAK);
});

test('escapes Discord mentions and timestamps alongside Markdown', () => {
	expect.assertions(1);
	expect(escapeMetadata('**News** <@123> <t:123:R>')).toBe(
		'\\*\\*News\\*\\* \\<@123\\> \\<t:123:R\\>',
	);
});

test('escapes each masked link in a label', () => {
	expect.assertions(1);
	expect(escapeMetadata('[a](https://a.org) [b](https://b.org)')).toBe(
		'\\[a](https://a.org) \\[b](https://b.org)',
	);
});
