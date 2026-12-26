import * as v from 'valibot';
import { assert, expect, test } from 'vitest';

import { parseDiscordMessage } from './index.ts';

const LOG = { id: '300', channel_id: '100', timestamp: '2026-05-15T00:00:00.000Z' };

test('reads a moderator log file with an unknown content type', () => {
	expect.assertions(1);
	const file = {
		url: 'https://cdn.discordapp.com/attachments/100/200/drawing.pdn',
		content_type: null,
		width: null,
		height: null,
	};
	const components = [{ components: [{ file }] }];
	const { components: parsed } = parseDiscordMessage({ ...LOG, components });
	expect(parsed).toStrictEqual(components);
});

test.for(['url', 'proxy_url', 'attachment_id'])('reports a null `%s` by field path', field => {
	expect.assertions(2);
	const file = {
		url: 'https://cdn.discordapp.com/attachments/100/200/drawing.pdn',
		[field]: null,
	};

	let failure: unknown;
	try {
		parseDiscordMessage({ ...LOG, components: [{ components: [{ file }] }] });
	} catch (error) {
		failure = error;
	}

	assert.instanceOf(failure, TypeError);
	expect(failure.message).toContain(`components.0.components.0.file.${field}`);
	expect(failure.cause).toBeInstanceOf(v.ValiError);
});
