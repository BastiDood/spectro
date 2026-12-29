import { eq } from 'drizzle-orm';
import { describe, expect } from 'vitest';

import { assertSingle } from '#lib/server/assert.ts';
import { test } from '#lib/server/database/fixture.ts';
import type { Transaction } from '#lib/server/database/models/index.ts';
import * as schema from '#lib/server/database/models/schema.ts';

import {
	type CreateConfessionSubmissionParams,
	createConfessionSubmission,
	discardConfession,
	upsertDurableAttachmentData,
} from './query.ts';

const CREATED_AT = new Date('2026-05-15T00:00:00.000Z');

const ATTACHMENT = {
	id: '700',
	filename: 'photo.png',
	title: 'photo.png',
	contentType: 'image/png',
	url: 'https://cdn.discordapp.com/ephemeral-attachments/1/700/photo.png?ex=1',
	proxyUrl: 'https://media.discordapp.net/ephemeral-attachments/1/700/photo.png?ex=2#frag',
};

const SECOND_ATTACHMENT = {
	id: '699',
	filename: 'report.pdf',
	title: 'report.pdf',
	contentType: 'application/pdf',
	url: 'https://cdn.discordapp.com/ephemeral-attachments/1/699/report.pdf',
	proxyUrl: 'https://media.discordapp.net/ephemeral-attachments/1/699/report.pdf',
};

const DURABLE = {
	id: '800',
	messageId: '900',
	url: 'https://cdn.discordapp.com/attachments/200/800/photo.png',
	proxyUrl: 'https://media.discordapp.net/attachments/200/800/photo.png',
	channelId: '200',
	filename: 'photo.png',
	contentType: 'image/png',
	height: 20,
	width: 10,
};

describe(createConfessionSubmission, () => {
	test('shares numbers between the channels of one server', async ({ tx, channel }) => {
		expect.assertions(3);
		const submission = createSubmission(channel);

		await insertChannel(tx, { id: 301n, guildId: submission.guildId });
		await insertGuild(tx, 101n);
		await insertChannel(tx, { id: 302n, guildId: 101n });

		const { confessionId: first } = await createConfessionSubmission(tx, submission);
		const { confessionId: sibling } = await createConfessionSubmission(tx, {
			...submission,
			channelId: 301n,
		});
		const { confessionId: foreign } = await createConfessionSubmission(tx, {
			...submission,
			guildId: 101n,
			channelId: 302n,
		});

		expect(first).toBe(1n);
		expect(sibling).toBe(2n);
		expect(foreign).toBe(1n);
	});

	test('saves upload order without retaining signed modal URLs', async ({ tx, channel }) => {
		expect.assertions(1);
		const submission = createSubmission(channel);
		const { internalId } = await createConfessionSubmission(tx, {
			...submission,
			attachments: [ATTACHMENT, SECOND_ATTACHMENT],
		});

		await expect(
			tx
				.select()
				.from(schema.ephemeralAttachment)
				.orderBy(schema.ephemeralAttachment.position),
		).resolves.toStrictEqual([
			{
				id: 700n,
				confessionInternalId: internalId,
				position: 0,
				filename: ATTACHMENT.filename,
				contentType: ATTACHMENT.contentType,
				url: 'https://cdn.discordapp.com/ephemeral-attachments/1/700/photo.png',
				proxyUrl: 'https://media.discordapp.net/ephemeral-attachments/1/700/photo.png',
			},
			{
				id: 699n,
				confessionInternalId: internalId,
				position: 1,
				filename: SECOND_ATTACHMENT.filename,
				contentType: SECOND_ATTACHMENT.contentType,
				url: SECOND_ATTACHMENT.url,
				proxyUrl: SECOND_ATTACHMENT.proxyUrl,
			},
		]);
	});

	test.for([
		{ scenario: 'no thread', thread: null },
		{ scenario: 'a new thread', thread: { title: 'Title', threadId: null } },
		{ scenario: 'an existing thread', thread: { title: 'Title', threadId: 500n } },
	])('saves a confession for $scenario', async ({ thread }, { tx, channel }) => {
		expect.assertions(1);
		const submission = createSubmission(channel);
		const { internalId } = await createConfessionSubmission(tx, { ...submission, thread });

		await expect(tx.select().from(schema.confessionThread)).resolves.toStrictEqual(
			thread === null ? [] : [{ confessionInternalId: internalId, ...thread }],
		);
	});
});

describe(discardConfession, () => {
	test('frees the number of the newest confession', async ({ tx, channel }) => {
		expect.assertions(3);
		const submission = createSubmission(channel);

		await insertGuild(tx, 101n, 1n);

		const { guildId } = submission;
		const discarded = await createConfessionSubmission(tx, {
			...submission,
			attachments: [ATTACHMENT],
		});

		await discardConfession(tx, { guildId, ...discarded });
		await expect(tx.select().from(schema.confession)).resolves.toStrictEqual([]);

		const { confessionId } = await createConfessionSubmission(tx, submission);
		expect(confessionId).toBe(discarded.confessionId);

		await expect(loadLastNumber(tx, 101n)).resolves.toBe(1n);
	});

	test('leaves a gap when a newer confession exists', async ({ tx, channel }) => {
		expect.assertions(2);
		const submission = createSubmission(channel);
		const { guildId } = submission;
		const discarded = await createConfessionSubmission(tx, submission);
		const { internalId, confessionId } = await createConfessionSubmission(tx, submission);

		await discardConfession(tx, { guildId, ...discarded });

		const remaining = tx
			.select({ internalId: schema.confession.internalId })
			.from(schema.confession);

		await expect(remaining).resolves.toStrictEqual([{ internalId }]);
		await expect(loadLastNumber(tx, guildId)).resolves.toBe(confessionId);
	});

	test('does not free a reused number when it runs again', async ({ tx, channel }) => {
		expect.assertions(2);
		const submission = createSubmission(channel);
		const { guildId } = submission;
		const discarded = await createConfessionSubmission(tx, submission);

		await discardConfession(tx, { guildId, ...discarded });

		const { confessionId } = await createConfessionSubmission(tx, submission);
		expect(confessionId).toBe(discarded.confessionId);

		await discardConfession(tx, { guildId, ...discarded });
		await expect(loadLastNumber(tx, guildId)).resolves.toBe(confessionId);
	});
});

describe(upsertDurableAttachmentData, () => {
	test('updates only the durable copy on retry and preserves the original upload', async ({
		tx,
		channel,
	}) => {
		expect.assertions(2);
		const submission = createSubmission(channel);
		await createConfessionSubmission(tx, {
			...submission,
			attachments: [ATTACHMENT],
		});
		await upsertDurableAttachmentData(tx, [
			{ attachmentId: '700', durableAttachment: DURABLE },
		]);
		await upsertDurableAttachmentData(tx, [
			{
				attachmentId: '700',
				durableAttachment: {
					id: '801',
					messageId: '901',
					url: 'https://cdn.discordapp.com/attachments/201/801/retry.webp',
					proxyUrl: 'https://media.discordapp.net/attachments/201/801/retry.webp',
					channelId: '201',
					filename: 'retry.webp',
					title: 'Sunset.webp',
					contentType: 'image/webp',
					height: 40,
					width: 30,
				},
			},
		]);
		await expect(tx.select().from(schema.ephemeralAttachment)).resolves.toMatchObject([
			{
				id: 700n,
				filename: ATTACHMENT.filename,
				contentType: ATTACHMENT.contentType,
				position: 0,
			},
		]);
		await expect(tx.select().from(schema.durableAttachment)).resolves.toStrictEqual([
			{
				id: 801n,
				ephemeralAttachmentId: 700n,
				messageId: 901n,
				url: 'https://cdn.discordapp.com/attachments/201/801/retry.webp',
				proxyUrl: 'https://media.discordapp.net/attachments/201/801/retry.webp',
				channelId: 201n,
				filename: 'retry.webp',
				title: 'Sunset.webp',
				contentType: 'image/webp',
				height: 40,
				width: 30,
			},
		]);
	});
});

async function insertGuild(tx: Transaction, id: bigint, lastConfessionId = 0n) {
	await tx.insert(schema.guild).values({ id, createdAt: CREATED_AT, lastConfessionId });
}

async function insertChannel(tx: Transaction, values: schema.NewChannel) {
	await tx.insert(schema.channel).values(values);
}

async function loadLastNumber(tx: Transaction, guildId: bigint) {
	const { lastConfessionId } = assertSingle(
		await tx
			.select({ lastConfessionId: schema.guild.lastConfessionId })
			.from(schema.guild)
			.where(eq(schema.guild.id, guildId)),
	);
	return lastConfessionId;
}

/** Creates a plain message for a channel. */
function createSubmission({ id, guildId }: schema.Channel): CreateConfessionSubmissionParams {
	return {
		createdAt: CREATED_AT,
		guildId,
		channelId: id,
		authorId: 400n,
		content: 'hello world',
		approvedAt: null,
		parentMessageId: null,
		attachments: [],
		thread: null,
	};
}
