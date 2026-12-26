import * as v from 'valibot';
import { expect, test } from 'vitest';

import { parseDiscordMessage } from './index.ts';

const LOG = { id: '300', channel_id: '100', timestamp: '2026-05-15T00:00:00.000Z' };

test('reads file metadata from a returned container', () => {
	expect.assertions(1);
	const file = {
		url: 'https://cdn.discordapp.com/attachments/100/200/drawing.pdn',
		proxy_url: null,
		content_type: null,
	};
	const components = [{ components: [{ file }] }];
	const { components: parsed } = parseDiscordMessage({ ...LOG, components });
	expect(parsed).toStrictEqual(components);
});

test('reports a missing media URL by field path without logging the payload', () => {
	expect.assertions(1);
	expect(() =>
		parseDiscordMessage({ ...LOG, components: [{ components: [{ file: { url: null } }] }] }),
	).toThrow(
		expect.objectContaining({
			message: expect.stringContaining('components.0.components.0.file.url') as unknown,
			cause: expect.any(v.ValiError) as unknown,
		}),
	);
});
