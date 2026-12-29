import { eq } from 'drizzle-orm';
import { describe, expect } from 'vitest';

import { assertDefined, assertSingle } from '#lib/server/assert.ts';
import { test } from '#lib/server/database/fixture.ts';
import type { Transaction } from '#lib/server/database/models/index.ts';
import * as schema from '#lib/server/database/models/schema.ts';

import { confession, loadConfessionRecord } from './index.ts';

const STORED = {
	confessionId: 42n,
	channelId: 300n,
	authorId: 400n,
	content: 'hello world',
	createdAt: new Date('2026-05-15T00:00:00.000Z'),
	approvedAt: null,
	parentMessageId: null,
};

const STORED_CHANNEL = {
	guildId: 100n,
	logChannelId: 200n,
	disabledAt: null,
	label: 'Confession',
	color: null,
};

describe(loadConfessionRecord, () => {
	test('selects a plain confession', async ({ tx, channel }) => {
		expect.assertions(1);
		const internalId = await insertConfession(tx, { ...STORED, channelId: channel.id });

		await expect(
			loadConfessionRecord(tx, eq(confession.internalId, internalId)),
		).resolves.toStrictEqual({
			...STORED,
			channel: STORED_CHANNEL,
			thread: null,
			attachments: [],
		});
	});

	test('keeps a thread that Discord has not created', async ({ tx, channel }) => {
		expect.assertions(2);
		const internalId = await insertConfession(tx, { ...STORED, channelId: channel.id });

		await tx
			.insert(schema.confessionThread)
			.values({ confessionInternalId: internalId, title: 'Title' });

		const filter = eq(confession.internalId, internalId);
		const { thread: waiting } = assertDefined(await loadConfessionRecord(tx, filter));
		expect(waiting).toStrictEqual({ title: 'Title', threadId: null });

		await tx.update(schema.confessionThread).set({ threadId: 500n });

		const { thread: created } = assertDefined(await loadConfessionRecord(tx, filter));
		expect(created).toStrictEqual({ title: 'Title', threadId: 500n });
	});

	test('loads attachments in upload order and keeps any missing durable copy', async ({
		tx,
		channel,
	}) => {
		expect.assertions(2);
		const internalId = await insertConfession(tx, { ...STORED, channelId: channel.id });

		await tx.insert(schema.ephemeralAttachment).values([
			{
				id: 700n,
				confessionInternalId: internalId,
				position: 1,
				filename: 'second.png',
				url: 'https://cdn.discordapp.com/ephemeral-attachments/1/700/second.png',
				proxyUrl: 'https://media.discordapp.net/ephemeral-attachments/1/700/second.png',
				contentType: 'image/png',
			},
			{
				id: 701n,
				confessionInternalId: internalId,
				position: 0,
				filename: 'first.png',
				url: 'https://cdn.discordapp.com/ephemeral-attachments/1/701/first.png',
				proxyUrl: 'https://media.discordapp.net/ephemeral-attachments/1/701/first.png',
				contentType: 'image/png',
			},
		]);

		const filter = eq(confession.internalId, internalId);

		await expect(loadConfessionRecord(tx, filter)).resolves.toMatchObject({
			attachments: [
				{ id: 701n, durable: null },
				{ id: 700n, durable: null },
			],
		});

		// Every nullable column stays empty, so that the group depends on a required column.
		const durable = {
			id: 800n,
			messageId: 900n,
			channelId: 200n,
			filename: 'copy',
			title: null,
			url: 'https://cdn.discordapp.com/attachments/200/800/copy',
			contentType: null,
			height: null,
			width: null,
		};

		await tx.insert(schema.durableAttachment).values({
			ephemeralAttachmentId: 700n,
			...durable,
			proxyUrl: 'https://media.discordapp.net/attachments/200/800/copy',
		});

		const { attachments } = assertDefined(await loadConfessionRecord(tx, filter));

		expect(attachments).toStrictEqual([
			{ id: 701n, durable: null },
			{ id: 700n, durable },
		]);
	});
});

async function insertConfession(tx: Transaction, values: schema.NewConfession) {
	const { internalId } = assertSingle(
		await tx.insert(schema.confession).values(values).returning(),
	);
	return internalId;
}
