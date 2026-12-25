import { describe, expect, test } from 'vitest';

import { normalizeDiscordAttachmentUrl, parseDiscordAttachmentCdnUrl } from './discord.ts';

describe(parseDiscordAttachmentCdnUrl, () => {
	test('parses signed Discord attachment CDN URLs', () => {
		expect.assertions(2);
		const parsed = parseDiscordAttachmentCdnUrl(
			'https://cdn.discordapp.com/attachments/1012345678900020080/1234567891233211234/my_image.png?ex=65d903de&is=65c68ede&hm=2481f30dd67f503f54d020ae3b5533b9987fae4e55f2b4e3926e08a3fa3ee24f&',
		);

		expect(parsed).toMatchObject({
			attachmentId: '1234567891233211234',
			channelId: '1012345678900020080',
			filename: 'my_image.png',
			namespace: 'attachments',
		});
		expect(parsed?.url.search).toBe(
			'?ex=65d903de&is=65c68ede&hm=2481f30dd67f503f54d020ae3b5533b9987fae4e55f2b4e3926e08a3fa3ee24f&',
		);
	});

	test('parses signed Discord ephemeral attachment CDN URLs', () => {
		expect.assertions(1);
		const parsed = parseDiscordAttachmentCdnUrl(
			'https://cdn.discordapp.com/ephemeral-attachments/1012345678900020080/1234567891233211234/my_image.png?ex=65d903de&is=65c68ede&hm=2481f30dd67f503f54d020ae3b5533b9987fae4e55f2b4e3926e08a3fa3ee24f&',
		);

		expect(parsed).toMatchObject({
			attachmentId: '1234567891233211234',
			channelId: '1012345678900020080',
			filename: 'my_image.png',
			namespace: 'ephemeral-attachments',
		});
	});

	test('rejects non-HTTPS URLs', () => {
		expect.assertions(1);
		expect(
			parseDiscordAttachmentCdnUrl(
				'http://cdn.discordapp.com/attachments/1012345678900020080/1234567891233211234/my_image.png',
			),
		).toBeNull();
	});

	test('rejects non-CDN hosts', () => {
		expect.assertions(1);
		expect(
			parseDiscordAttachmentCdnUrl(
				'https://discord.com/attachments/1012345678900020080/1234567891233211234/my_image.png',
			),
		).toBeNull();
	});

	test('rejects non-attachment CDN paths', () => {
		expect.assertions(1);
		expect(
			parseDiscordAttachmentCdnUrl(
				'https://cdn.discordapp.com/avatars/374495340902088704/aa236a66d815d3d204b28806e6305064.png',
			),
		).toBeNull();
	});

	test('rejects unknown attachment namespaces', () => {
		expect.assertions(1);
		expect(
			parseDiscordAttachmentCdnUrl(
				'https://cdn.discordapp.com/permanent-attachments/1012345678900020080/1234567891233211234/my_image.png',
			),
		).toBeNull();
	});

	test('rejects attachment paths with missing channel IDs', () => {
		expect.assertions(1);
		expect(
			parseDiscordAttachmentCdnUrl(
				'https://cdn.discordapp.com/attachments//1234567891233211234/my_image.png',
			),
		).toBeNull();
	});

	test('rejects attachment paths with missing attachment IDs', () => {
		expect.assertions(1);
		expect(
			parseDiscordAttachmentCdnUrl(
				'https://cdn.discordapp.com/attachments/1012345678900020080//my_image.png',
			),
		).toBeNull();
	});

	test('rejects attachment paths with missing filenames', () => {
		expect.assertions(1);
		expect(
			parseDiscordAttachmentCdnUrl(
				'https://cdn.discordapp.com/attachments/1012345678900020080/1234567891233211234/',
			),
		).toBeNull();
	});

	test('rejects attachment paths with extra segments', () => {
		expect.assertions(1);
		expect(
			parseDiscordAttachmentCdnUrl(
				'https://cdn.discordapp.com/attachments/1012345678900020080/1234567891233211234/my_image.png/extra',
			),
		).toBeNull();
	});

	test('rejects malformed URLs', () => {
		expect.assertions(1);
		expect(parseDiscordAttachmentCdnUrl('not a url')).toBeNull();
	});
});

describe(normalizeDiscordAttachmentUrl, () => {
	test('removes query parameters', () => {
		expect.assertions(1);
		expect(
			normalizeDiscordAttachmentUrl(
				'https://cdn.discordapp.com/attachments/1012345678900020080/1234567891233211234/my_image.png?ex=65d903de&is=65c68ede&hm=2481f30dd67f503f54d020ae3b5533b9987fae4e55f2b4e3926e08a3fa3ee24f&',
			),
		).toBe(
			'https://cdn.discordapp.com/attachments/1012345678900020080/1234567891233211234/my_image.png',
		);
	});
});
