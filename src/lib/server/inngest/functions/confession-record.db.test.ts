import { describe, expect } from 'vitest';

import { assertSingle } from '#lib/server/assert.ts';
import { test } from '#lib/server/database/fixture.ts';
import type { Transaction } from '#lib/server/database/models/index.ts';
import * as schema from '#lib/server/database/models/schema.ts';

import { selectConfession } from './confession-record.ts';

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

describe(selectConfession, () => {
	test('selects a plain confession', async ({ tx, channel }) => {
		expect.assertions(1);
		await tx.insert(schema.confession).values({ ...STORED, channelId: channel.id });
		await expect(selectConfession(tx)).resolves.toStrictEqual([
			{
				...STORED,
				channel: STORED_CHANNEL,
				thread: null,
				attachment: null,
				durableAttachment: null,
			},
		]);
	});

	test('keeps a thread that Discord has not created', async ({ tx, channel }) => {
		expect.assertions(2);
		const internalId = await insertConfession(tx, { ...STORED, channelId: channel.id });
		await tx
			.insert(schema.confessionThread)
			.values({ confessionInternalId: internalId, title: 'Title' });
		const { thread: waiting } = assertSingle(await selectConfession(tx));
		expect(waiting).toStrictEqual({ title: 'Title', threadId: null });

		await tx.update(schema.confessionThread).set({ threadId: 500n });
		const { thread: created } = assertSingle(await selectConfession(tx));
		expect(created).toStrictEqual({ title: 'Title', threadId: 500n });
	});

	test('separates an attachment from its durable copy', async ({ tx, channel }) => {
		expect.assertions(2);
		const internalId = await insertConfession(tx, { ...STORED, channelId: channel.id });
		await tx.insert(schema.ephemeralAttachment).values({
			id: 700n,
			confessionInternalId: internalId,
			position: 0,
			filename: 'upload.png',
			contentType: 'image/png',
			url: 'https://cdn.discordapp.com/ephemeral-attachments/1/700/upload.png',
			proxyUrl: 'https://media.discordapp.net/ephemeral-attachments/1/700/upload.png',
		});
		const legacy = assertSingle(await selectConfession(tx));
		expect(legacy).toMatchObject({ attachment: { id: 700n }, durableAttachment: null });

		// Every nullable column stays empty, so that the group depends on a required column.
		const durable = {
			id: 800n,
			filename: 'copy',
			contentType: null,
			url: 'https://cdn.discordapp.com/attachments/200/800/copy',
			proxyUrl: 'https://media.discordapp.net/attachments/200/800/copy',
			height: null,
			width: null,
		};
		await tx.insert(schema.durableAttachment).values({
			...durable,
			ephemeralAttachmentId: 700n,
			messageId: 900n,
			channelId: 200n,
		});
		const { durableAttachment } = assertSingle(await selectConfession(tx));
		expect(durableAttachment).toStrictEqual(durable);
	});
});

async function insertConfession(tx: Transaction, values: schema.NewConfession) {
	const { internalId } = assertSingle(
		await tx.insert(schema.confession).values(values).returning(),
	);
	return internalId;
}
