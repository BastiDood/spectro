import { describe, expect, test } from 'vitest';

import { assertSingle } from '#lib/server/assert.ts';
import type { CreateMessage } from '#lib/server/models/discord/message/index.ts';

import { createConfessionPayload, createLogPayload } from './confession-payload.ts';

const confession = {
	confessionId: '42',
	content: 'hello world',
	createdAt: '2026-05-15T00:00:00.000Z',
	parentMessageId: null,
	channel: {
		label: 'Confession',
		color: null,
	},
};

const logConfession = {
	...confession,
	channelId: '100000000000000001',
	publishChannelId: '100000000000000002',
	authorId: '100000000000000003',
	channel: {
		...confession.channel,
		guildId: '100000000000000004',
	},
	attachment: null,
	thread: null,
};

describe(createConfessionPayload, () => {
	test('serializes image attachments as embed images', () => {
		expect.assertions(2);
		const { embeds } = createConfessionPayload({
			...confession,
			attachment: {
				id: '1234567891233211234',
				filename: 'image.png',
				contentType: 'image/png',
				url: 'https://cdn.discordapp.com/attachments/1012345678900020080/1234567891233211234/image.png',
				height: 720,
				width: 1280,
			},
		});
		const { image, fields } = getEmbed(embeds);

		expect(image).toStrictEqual({
			url: 'https://cdn.discordapp.com/attachments/1012345678900020080/1234567891233211234/image.png',
			height: 720,
			width: 1280,
		});
		expect(fields).toBeUndefined();
	});

	test('serializes non-image attachments as embed fields', () => {
		expect.assertions(2);
		const { embeds } = createConfessionPayload({
			...confession,
			attachment: {
				id: '1234567891233211234',
				filename: 'notes.txt',
				contentType: 'text/plain',
				url: 'https://cdn.discordapp.com/attachments/1012345678900020080/1234567891233211234/notes.txt',
			},
		});
		const { fields, image } = getEmbed(embeds);

		expect(fields).toStrictEqual([
			{
				name: 'Attachment',
				value: 'https://cdn.discordapp.com/attachments/1012345678900020080/1234567891233211234/notes.txt',
				inline: true,
			},
		]);
		expect(image).toBeUndefined();
	});

	test('omits attachment rendering when no attachment exists', () => {
		expect.assertions(2);
		const { embeds } = createConfessionPayload({
			...confession,
			attachment: null,
		});
		const { image, fields } = getEmbed(embeds);
		expect(image).toBeUndefined();
		expect(fields).toBeUndefined();
	});
});

describe(createLogPayload, () => {
	test('orders thread reply log fields', () => {
		expect.assertions(1);
		const { embeds } = createLogPayload(
			{
				...logConfession,
				parentMessageId: '100000000000000005',
				thread: {
					threadId: '100000000000000002',
					title: 'A thread title',
				},
			},
			{ type: 'published' },
		);
		const { fields } = getEmbed(embeds);

		expect(fields).toStrictEqual([
			{
				name: 'Authored by',
				value: '||<@100000000000000003>||',
				inline: true,
			},
			{
				name: 'Parent Channel',
				value: '<#100000000000000001>',
				inline: true,
			},
			{
				name: 'Thread Channel',
				value: '<#100000000000000002>',
				inline: true,
			},
			{
				name: 'Reply To',
				value: 'https://discord.com/channels/100000000000000004/100000000000000001/100000000000000005',
				inline: true,
			},
			{
				name: 'Thread Title',
				value: 'A thread title',
				inline: true,
			},
		]);
	});

	test('orders resent thread log fields', () => {
		expect.assertions(1);
		const { embeds } = createLogPayload(
			{
				...logConfession,
				thread: {
					threadId: '100000000000000002',
					title: 'A thread title',
				},
			},
			{
				type: 'resent',
				moderatorId: 100_000_000_000_000_006n,
				timestamp: new Date('2026-05-15T01:00:00.000Z'),
			},
		);
		const { fields } = getEmbed(embeds);

		expect(fields).toStrictEqual([
			{
				name: 'Authored by',
				value: '||<@100000000000000003>||',
				inline: true,
			},
			{
				name: 'Resent by',
				value: '<@100000000000000006>',
				inline: true,
			},
			{
				name: 'Parent Channel',
				value: '<#100000000000000001>',
				inline: true,
			},
			{
				name: 'Thread Channel',
				value: '<#100000000000000002>',
				inline: true,
			},
			{
				name: 'Thread Title',
				value: 'A thread title',
				inline: true,
			},
		]);
	});

	test('orders pending thread log fields before the Discord thread exists', () => {
		expect.assertions(1);
		const { embeds } = createLogPayload(
			{
				...logConfession,
				parentMessageId: '100000000000000005',
				thread: { title: 'A pending thread title', threadId: null },
			},
			{ type: 'pending', internalId: 100_000_000_000_000_007n },
		);
		const { fields } = getEmbed(embeds);

		expect(fields).toStrictEqual([
			{
				name: 'Authored by',
				value: '||<@100000000000000003>||',
				inline: true,
			},
			{
				name: 'Thread Channel',
				value: '<#100000000000000002>',
				inline: true,
			},
			{
				name: 'Reply To',
				value: 'https://discord.com/channels/100000000000000004/100000000000000001/100000000000000005',
				inline: true,
			},
			{
				name: 'Thread Title',
				value: 'A pending thread title',
				inline: true,
			},
		]);
	});

	test('omits thread-only fields for channel logs', () => {
		expect.assertions(1);
		const { embeds } = createLogPayload(logConfession, { type: 'published' });
		const { fields } = getEmbed(embeds);

		expect(fields).toStrictEqual([
			{
				name: 'Authored by',
				value: '||<@100000000000000003>||',
				inline: true,
			},
			{
				name: 'Thread Channel',
				value: '<#100000000000000002>',
				inline: true,
			},
		]);
	});

	test('orders verdict channel log fields', () => {
		expect.assertions(3);
		const { components, embeds } = createLogPayload(logConfession, {
			type: 'verdict-deleted',
			moderatorId: 100_000_000_000_000_006n,
			timestamp: new Date('2026-05-15T01:00:00.000Z'),
		});
		const { timestamp, fields } = getEmbed(embeds);
		expect(components).toStrictEqual([]);
		expect(timestamp).toBe('2026-05-15T01:00:00.000Z');
		expect(fields).toStrictEqual([
			{
				name: 'Authored by',
				value: '||<@100000000000000003>||',
				inline: true,
			},
			{
				name: 'Deleted by',
				value: '<@100000000000000006>',
				inline: true,
			},
			{
				name: 'Thread Channel',
				value: '<#100000000000000002>',
				inline: true,
			},
		]);
	});

	test('orders verdict thread log fields with the resolved thread channel', () => {
		expect.assertions(2);
		const { components, embeds } = createLogPayload(
			{
				...logConfession,
				publishChannelId: '100000000000000008',
				thread: {
					threadId: '100000000000000008',
					title: 'A thread title',
				},
			},
			{
				type: 'verdict-approved',
				moderatorId: 100_000_000_000_000_006n,
				timestamp: new Date('2026-05-15T01:00:00.000Z'),
			},
		);
		const { fields } = getEmbed(embeds);
		expect(components).toStrictEqual([]);
		expect(fields).toStrictEqual([
			{
				name: 'Authored by',
				value: '||<@100000000000000003>||',
				inline: true,
			},
			{
				name: 'Approved by',
				value: '<@100000000000000006>',
				inline: true,
			},
			{
				name: 'Parent Channel',
				value: '<#100000000000000001>',
				inline: true,
			},
			{
				name: 'Thread Channel',
				value: '<#100000000000000008>',
				inline: true,
			},
			{
				name: 'Thread Title',
				value: 'A thread title',
				inline: true,
			},
		]);
	});
});

const IMAGE = {
	id: '700',
	filename: 'photo.png',
	contentType: 'image/png',
	url: 'https://cdn.discordapp.com/attachments/1/700/photo.png',
	proxyUrl: 'https://media.discordapp.net/attachments/1/700/photo.png',
	height: 20,
	width: 10,
};

describe('confession embeds', () => {
	test('converts the stored color bits', () => {
		expect.assertions(1);
		const channel = { ...confession.channel, color: '000000001111111100000000' };
		const { embeds } = createConfessionPayload({ ...confession, channel, attachment: null });
		const { color } = getEmbed(embeds);
		expect(color).toBe(0x00_ff_00);
	});

	test('replies to the parent message', () => {
		expect.assertions(1);
		const { message_reference } = createConfessionPayload({
			...confession,
			parentMessageId: '600',
			attachment: null,
		});
		expect(message_reference).toStrictEqual({
			type: 0,
			message_id: '600',
			fail_if_not_exists: false,
		});
	});

	test('omits unknown image dimensions', () => {
		expect.assertions(1);
		const attachment = { ...IMAGE, height: null, width: null };
		const { embeds } = createConfessionPayload({ ...confession, attachment });
		const { image } = getEmbed(embeds);
		expect(image).toStrictEqual({ url: IMAGE.url });
	});

	test('links an attachment without a content type', () => {
		expect.assertions(1);
		const attachment = { ...IMAGE, contentType: null };
		const { embeds } = createConfessionPayload({ ...confession, attachment });
		const { fields } = getEmbed(embeds);
		expect(fields).toStrictEqual([{ name: 'Attachment', value: IMAGE.url, inline: true }]);
	});
});

describe('log embeds', () => {
	const timestamp = new Date('2026-05-16T00:00:00.000Z');

	test.for([
		{
			mode: { type: 'pending', internalId: 9n },
			color: 0xf7_95_1d,
			dated: confession.createdAt,
		},
		{ mode: { type: 'published' }, color: 0x2d_7d_46, dated: confession.createdAt },
		{
			mode: { type: 'resent', moderatorId: 8n, timestamp },
			color: 0x63_67_b5,
			dated: timestamp.toISOString(),
		},
		{
			mode: { type: 'verdict-approved', moderatorId: 8n, timestamp },
			color: 0x2d_7d_46,
			dated: timestamp.toISOString(),
		},
		{
			mode: { type: 'verdict-deleted', moderatorId: 8n, timestamp },
			color: 0xed_42_45,
			dated: timestamp.toISOString(),
		},
	] as const)('colors and dates a $mode.type log', ({ mode, color, dated }) => {
		expect.assertions(1);
		const { embeds } = createLogPayload(logConfession, mode);
		expect(getEmbed(embeds)).toMatchObject({ color, timestamp: dated });
	});

	test('offers the verdict buttons only while a confession is pending', () => {
		expect.assertions(3);
		const { components } = createLogPayload(logConfession, { type: 'pending', internalId: 9n });
		expect(components).toMatchObject([
			{ components: [{ custom_id: 'publish:9' }, { custom_id: 'delete:9' }] },
		]);

		const published = createLogPayload(logConfession, { type: 'published' });
		expect(published).not.toHaveProperty('components');

		const mode = { type: 'resent', moderatorId: 8n, timestamp } as const;
		expect(createLogPayload(logConfession, mode)).not.toHaveProperty('components');
	});

	test('shows the durable copy of an image', () => {
		expect.assertions(1);
		const { embeds } = createLogPayload(
			{ ...logConfession, attachment: IMAGE },
			{ type: 'published' },
			'attachment://photo.png',
		);
		const { image } = getEmbed(embeds);
		expect(image).toStrictEqual({
			url: 'attachment://photo.png',
			height: 20,
			width: 10,
		});
	});

	test('omits unknown dimensions of the durable image', () => {
		expect.assertions(1);
		const { embeds } = createLogPayload(
			{ ...logConfession, attachment: { ...IMAGE, height: null, width: null } },
			{ type: 'published' },
			'attachment://photo.png',
		);
		const { image } = getEmbed(embeds);
		expect(image).toStrictEqual({ url: 'attachment://photo.png' });
	});

	test.for([
		{ scenario: 'no durable copy', attachment: IMAGE, args: [] },
		{
			scenario: 'another file type',
			attachment: { ...IMAGE, contentType: 'application/pdf' },
			args: ['attachment://photo.png'],
		},
		{
			scenario: 'no content type',
			attachment: { ...IMAGE, contentType: null },
			args: ['attachment://photo.png'],
		},
	] as const)('shows no image for an attachment with $scenario', ({ attachment, args }) => {
		expect.assertions(1);
		const { embeds } = createLogPayload(
			{ ...logConfession, attachment },
			{ type: 'published' },
			...args,
		);
		const { image } = getEmbed(embeds);
		expect(image).toBeUndefined();
	});
});

function getEmbed(embeds: CreateMessage['embeds']) {
	return assertSingle(embeds ?? []);
}
