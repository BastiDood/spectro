import { AssertionError as NodeAssertionError } from 'node:assert/strict';

import { describe, expect, test } from 'vitest';

import { AssertionError } from '#lib/server/assert.ts';

import { type DurableAttachmentMessage, extractDurableAttachmentMetadata } from './durable.ts';

const BASE_MESSAGE = {
	id: '987654321987654321',
	channel_id: '1012345678900020080',
};

describe(extractDurableAttachmentMetadata, () => {
	test('extracts durable metadata from returned message attachments', () => {
		expect.assertions(1);
		const message = {
			...BASE_MESSAGE,
			attachments: [
				{
					id: '1234567891233211234',
					filename: 'notes.txt',
					content_type: 'text/plain',
					size: 12,
					url: 'https://cdn.discordapp.com/attachments/1012345678900020080/1234567891233211234/notes.txt',
					proxy_url:
						'https://media.discordapp.net/attachments/1012345678900020080/1234567891233211234/notes.txt',
				},
			],
		} satisfies DurableAttachmentMessage;

		expect(extractDurableAttachmentMetadata(message)).toStrictEqual({
			id: '1234567891233211234',
			messageId: '987654321987654321',
			channelId: '1012345678900020080',
			filename: 'notes.txt',
			contentType: 'text/plain',
			url: 'https://cdn.discordapp.com/attachments/1012345678900020080/1234567891233211234/notes.txt',
			proxyUrl:
				'https://media.discordapp.net/attachments/1012345678900020080/1234567891233211234/notes.txt',
			height: null,
			width: null,
		});
	});

	test('extracts durable metadata from returned embed images', () => {
		expect.assertions(1);
		const message = {
			...BASE_MESSAGE,
			attachments: [],
			embeds: [
				{
					image: {
						url: 'https://cdn.discordapp.com/attachments/1012345678900020080/1234567891233211234/image.png',
						proxy_url:
							'https://media.discordapp.net/attachments/1012345678900020080/1234567891233211234/image.png',
						content_type: 'image/png',
						height: 720,
						width: 1280,
					},
				},
			],
		} satisfies DurableAttachmentMessage;

		expect(extractDurableAttachmentMetadata(message)).toStrictEqual({
			id: '1234567891233211234',
			messageId: '987654321987654321',
			channelId: '1012345678900020080',
			filename: 'image.png',
			contentType: 'image/png',
			url: 'https://cdn.discordapp.com/attachments/1012345678900020080/1234567891233211234/image.png',
			proxyUrl:
				'https://media.discordapp.net/attachments/1012345678900020080/1234567891233211234/image.png',
			height: 720,
			width: 1280,
		});
	});

	test('returns null when no durable attachment shape is present', () => {
		expect.assertions(1);
		const message = {
			...BASE_MESSAGE,
			attachments: [],
			embeds: [],
		} satisfies DurableAttachmentMessage;

		expect(extractDurableAttachmentMetadata(message)).toBeNull();
	});

	test('rejects multiple returned attachments', () => {
		expect.assertions(1);
		const message = {
			...BASE_MESSAGE,
			attachments: [
				{
					id: '1234567891233211234',
					filename: 'first.txt',
					size: 12,
					url: 'https://cdn.discordapp.com/attachments/1012345678900020080/1234567891233211234/first.txt',
					proxy_url:
						'https://media.discordapp.net/attachments/1012345678900020080/1234567891233211234/first.txt',
				},
				{
					id: '2234567891233211234',
					filename: 'second.txt',
					size: 12,
					url: 'https://cdn.discordapp.com/attachments/1012345678900020080/2234567891233211234/second.txt',
					proxy_url:
						'https://media.discordapp.net/attachments/1012345678900020080/2234567891233211234/second.txt',
				},
			],
		} satisfies DurableAttachmentMessage;

		expect(() => extractDurableAttachmentMetadata(message)).toThrow(
			new AssertionError('expected at most one value'),
		);
	});

	test('rejects embed image URLs outside the durable attachment CDN namespace', () => {
		expect.assertions(1);
		const message = {
			...BASE_MESSAGE,
			attachments: [],
			embeds: [
				{
					image: {
						url: 'https://cdn.discordapp.com/ephemeral-attachments/1012345678900020080/1234567891233211234/image.png',
						proxy_url:
							'https://media.discordapp.net/ephemeral-attachments/1012345678900020080/1234567891233211234/image.png',
					},
				},
			],
		} satisfies DurableAttachmentMessage;

		expect(() => extractDurableAttachmentMetadata(message)).toThrow(
			new NodeAssertionError({
				actual: 'ephemeral-attachments',
				expected: 'attachments',
				operator: 'strictEqual',
			}),
		);
	});

	test('rejects embed images owned by a different channel', () => {
		expect.assertions(1);
		const message = {
			...BASE_MESSAGE,
			attachments: [],
			embeds: [
				{
					image: {
						url: 'https://cdn.discordapp.com/attachments/2012345678900020080/1234567891233211234/image.png',
						proxy_url:
							'https://media.discordapp.net/attachments/2012345678900020080/1234567891233211234/image.png',
					},
				},
			],
		} satisfies DurableAttachmentMessage;

		expect(() => extractDurableAttachmentMetadata(message)).toThrow(
			new NodeAssertionError({
				actual: '2012345678900020080',
				expected: '1012345678900020080',
				operator: 'strictEqual',
			}),
		);
	});

	test('keeps unknown details of an attachment unknown', () => {
		expect.assertions(1);
		expect(
			extractDurableAttachmentMetadata({
				id: '1',
				channel_id: '2',
				attachments: [
					{
						id: '3',
						filename: 'notes.txt',
						size: 5,
						url: 'https://cdn.discordapp.com/attachments/2/3/notes.txt',
						proxy_url: 'https://media.discordapp.net/attachments/2/3/notes.txt',
					},
				],
			}),
		).toMatchObject({ contentType: null, height: null, width: null });
	});

	test('keeps unknown details of an embed image unknown', () => {
		expect.assertions(1);
		expect(
			extractDurableAttachmentMetadata({
				id: '1',
				channel_id: '2',
				embeds: [
					{
						image: {
							url: 'https://cdn.discordapp.com/attachments/2/3/photo.png',
							proxy_url: 'https://media.discordapp.net/attachments/2/3/photo.png',
						},
					},
				],
			}),
		).toMatchObject({ contentType: null, height: null, width: null });
	});

	test('finds nothing in a message without attachments and embeds', () => {
		expect.assertions(1);
		expect(extractDurableAttachmentMetadata({ id: '1', channel_id: '2' })).toBeNull();
	});
});
