import * as v from 'valibot';
import { expect, test } from 'vitest';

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

test.for(['url', 'proxy_url', 'attachment_id'])(
	'reports a null `%s` by field path',
	field => {
		expect.assertions(1);
		const file = {
			url: 'https://cdn.discordapp.com/attachments/100/200/drawing.pdn',
			[field]: null,
		};
		expect(() =>
			parseDiscordMessage({ ...LOG, components: [{ components: [{ file }] }] }),
		).toThrow(
			expect.objectContaining({
				message: expect.stringContaining(
					`components.0.components.0.file.${field}`,
				) as unknown,
				cause: expect.any(v.ValiError) as unknown,
			}),
		);
	},
);
