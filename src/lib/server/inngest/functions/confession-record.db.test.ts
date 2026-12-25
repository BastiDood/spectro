import { eq } from 'drizzle-orm';
import { describe, expect } from 'vitest';

import { assertSingle } from '#lib/server/assert.ts';
import { test } from '#lib/server/database/fixture.ts';
import type { Transaction } from '#lib/server/database/models/index.ts';
import * as schema from '#lib/server/database/models/schema.ts';

import { confession, selectConfession } from './confession-record.ts';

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
				requestedThread: null,
				approvedThread: null,
				attachment: null,
				durableAttachment: null,
			},
		]);
	});

	test('finds the thread that another confession opened', async ({ tx, channel }) => {
		expect.assertions(1);
		const opener = await insertConfession(tx, { ...STORED, channelId: channel.id });
		const follower = await insertConfession(tx, {
			...STORED,
			channelId: channel.id,
			confessionId: 43n,
		});
		const { id } = assertSingle(
			await tx
				.insert(schema.pendingChannelThread)
				.values({ channelId: channel.id, parentMessageId: 600n, kind: 'new-thread-reply' })
				.returning(),
		);
		await tx.insert(schema.pendingChannelThreadTitle).values([
			{ confessionInternalId: opener, pendingChannelThreadId: id, title: 'Old' },
			{ confessionInternalId: follower, pendingChannelThreadId: id, title: 'New' },
		]);
		await tx
			.insert(schema.approvedChannelThread)
			.values({ threadId: 500n, confessionInternalId: opener });

		const { requestedThread, approvedThread } = assertSingle(
			await selectConfession(tx).where(eq(confession.internalId, follower)),
		);
		expect({ requestedThread, approvedThread }).toStrictEqual({
			requestedThread: { id, title: 'New', parentMessageId: 600n },
			approvedThread: { threadId: 500n },
		});
	});

	test('separates an attachment from its durable copy', async ({ tx, channel }) => {
		expect.assertions(2);
		const internalId = await insertConfession(tx, { ...STORED, channelId: channel.id });
		await tx.insert(schema.ephemeralAttachment).values({
			id: 700n,
			confessionInternalId: internalId,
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
