import { describe, expect, test } from 'vitest';

import { serializeAttachmentRecord } from './index.ts';

describe(serializeAttachmentRecord, () => {
	test('preserves the exact Discord attachment and message identifiers in serialized jobs', () => {
		expect.assertions(1);
		const file = {
			filename: 'report.pdf',
			title: 'Annual report.pdf',
			url: 'https://cdn.discordapp.com/attachments/133456789012345678/123456789012345678/report.pdf',
			contentType: 'application/pdf',
			height: null,
			width: null,
		};

		expect(
			serializeAttachmentRecord({
				...file,
				id: 123_456_789_012_345_678n,
				messageId: 128_456_789_012_345_678n,
				channelId: 133_456_789_012_345_678n,
			}),
		).toStrictEqual({
			...file,
			id: '123456789012345678',
			messageId: '128456789012345678',
			channelId: '133456789012345678',
		});
	});
});
