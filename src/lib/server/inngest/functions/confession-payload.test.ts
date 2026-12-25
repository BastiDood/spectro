import { describe, expect, test } from 'vitest';

import { assertSingle } from '#lib/server/assert.ts';
import {
	ERROR_MAX_ACTIVE_THREADS_REACHED,
	ERROR_MISSING_PERMISSIONS,
	ERROR_THREAD_ALREADY_CREATED_FOR_MESSAGE,
} from '#lib/server/models/discord/errors.ts';
import type { CreateMessage } from '#lib/server/models/discord/message/index.ts';

import {
	createConfessionPayload,
	createLogPayload,
	getThreadCreationErrorMessage,
} from './confession-payload.ts';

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
	pendingThreadTitle: null,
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
					id: '100000000000000002',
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
					id: '100000000000000002',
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
				pendingThreadTitle: 'A pending thread title',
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
					id: '100000000000000008',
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

function getEmbed(embeds: CreateMessage['embeds']) {
	return assertSingle(embeds ?? []);
}

describe(getThreadCreationErrorMessage, () => {
	test('explains when Discord already has a thread for the selected message', () => {
		expect.assertions(1);
		expect(
			getThreadCreationErrorMessage(ERROR_THREAD_ALREADY_CREATED_FOR_MESSAGE, {
				label: 'Confession',
				confessionId: '42',
			}),
		).toBe(
			'Confession #42 has been submitted, but Discord already has a thread for the selected message.',
		);
	});

	test('explains when Spectro cannot create more active threads', () => {
		expect.assertions(1);
		expect(
			getThreadCreationErrorMessage(ERROR_MAX_ACTIVE_THREADS_REACHED, {
				label: 'Confession',
				confessionId: '42',
			}),
		).toBe(
			'Confession #42 has been submitted, but Discord has reached the maximum number of active threads for this server.',
		);
	});

	test('explains when Spectro lacks Discord permissions to create a thread', () => {
		expect.assertions(1);
		expect(
			getThreadCreationErrorMessage(ERROR_MISSING_PERMISSIONS, {
				label: 'Confession',
				confessionId: '42',
			}),
		).toBe(
			'Confession #42 has been submitted, but Spectro does not have permission to create the thread.',
		);
	});
});
