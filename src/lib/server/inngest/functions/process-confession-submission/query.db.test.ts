import { eq } from 'drizzle-orm';
import { describe, expect } from 'vitest';

import { assertSingle } from '#lib/server/assert.ts';
import { test } from '#lib/server/database/fixture.ts';
import type { Transaction } from '#lib/server/database/models/index.ts';
import * as schema from '#lib/server/database/models/schema.ts';
import { resolveApprovedChannelThread } from '#lib/server/inngest/functions/approved-thread.ts';

import {
	type CreateConfessionSubmissionParams,
	createConfessionSubmission,
	discardConfession,
	loadApprovedThreadTitle,
	upsertDurableAttachmentData,
} from './query.ts';

const CREATED_AT = new Date('2026-05-15T00:00:00.000Z');

const ATTACHMENT = {
	id: '700',
	filename: 'photo.png',
	content_type: 'image/png',
	url: 'https://cdn.discordapp.com/ephemeral-attachments/1/700/photo.png',
	proxy_url: 'https://media.discordapp.net/ephemeral-attachments/1/700/photo.png',
};

const DURABLE = {
	id: '800',
	messageId: '900',
	channelId: '200',
	filename: 'photo.png',
	contentType: 'image/png',
	url: 'https://cdn.discordapp.com/attachments/200/800/photo.png?ex=1',
	proxyUrl: 'https://media.discordapp.net/attachments/200/800/photo.png?ex=1',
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

	test('saves the uploaded attachment', async ({ tx, channel }) => {
		expect.assertions(1);
		const submission = createSubmission(channel);
		const { internalId } = await createConfessionSubmission(tx, {
			...submission,
			attachment: ATTACHMENT,
		});
		await expect(tx.select().from(schema.ephemeralAttachment)).resolves.toStrictEqual([
			{
				id: 700n,
				confessionInternalId: internalId,
				filename: ATTACHMENT.filename,
				contentType: ATTACHMENT.content_type,
				url: ATTACHMENT.url,
				proxyUrl: ATTACHMENT.proxy_url,
			},
		]);
	});

	test('requests one thread for all replies to a message', async ({ tx, channel }) => {
		expect.assertions(2);
		const submission = createSubmission(channel);
		const reply = { ...submission, parentMessageId: 600n };
		const { pendingThread: first } = await createConfessionSubmission(tx, {
			...reply,
			newThreadTitle: 'First',
		});
		const { pendingThread: second } = await createConfessionSubmission(tx, {
			...reply,
			newThreadTitle: 'Second',
		});
		expect(first).toMatchObject({ title: 'First', approved: null });
		expect(second).toStrictEqual({ ...first, title: 'Second' });
	});

	test('requests separate threads without a message to reply to', async ({ tx, channel }) => {
		expect.assertions(1);
		const submission = createSubmission(channel);
		const thread = { ...submission, newThreadTitle: 'Title' };
		const { pendingThread: first } = await createConfessionSubmission(tx, thread);
		const { pendingThread: second } = await createConfessionSubmission(tx, thread);
		expect(second?.id).not.toBe(first?.id);
	});

	test('adopts an existing Discord thread only once', async ({ tx, channel }) => {
		expect.assertions(2);
		const submission = createSubmission(channel);
		const message = { ...submission, existingThreadId: 500n };
		const { pendingThread: first } = await createConfessionSubmission(tx, {
			...message,
			existingThreadTitle: 'Old',
		});
		const { pendingThread: second } = await createConfessionSubmission(tx, {
			...message,
			existingThreadTitle: 'Renamed',
		});
		expect(first).toMatchObject({ title: 'Old', approved: { threadId: 500n } });
		expect(second).toStrictEqual({
			id: first?.id,
			parentMessageId: null,
			title: 'Renamed',
			approved: { threadId: 500n },
		});
	});

	test('reuses the thread that the message already started', async ({ tx, channel }) => {
		expect.assertions(1);
		const submission = createSubmission(channel);
		// Discord gives a thread the same ID as the message that started it.
		const { pendingThread: existing } = await createConfessionSubmission(tx, {
			...submission,
			existingThreadId: 600n,
			existingThreadTitle: 'Existing',
		});
		const { pendingThread: reply } = await createConfessionSubmission(tx, {
			...submission,
			parentMessageId: 600n,
			newThreadTitle: 'Reply',
		});
		expect(reply).toStrictEqual({ ...existing, title: 'Reply' });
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
			attachment: ATTACHMENT,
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
	test('keeps only the newest copy, without expiring URLs', async ({ tx, channel }) => {
		expect.assertions(1);
		const submission = createSubmission(channel);
		await createConfessionSubmission(tx, { ...submission, attachment: ATTACHMENT });
		await upsertDurableAttachmentData(tx, 700n, DURABLE);
		await upsertDurableAttachmentData(tx, 700n, {
			id: '801',
			messageId: '901',
			channelId: '201',
			filename: 'retry.webp',
			contentType: 'image/webp',
			url: 'https://cdn.discordapp.com/attachments/201/801/retry.webp?ex=2',
			proxyUrl: 'https://media.discordapp.net/attachments/201/801/retry.webp?ex=2',
			height: 40,
			width: 30,
		});
		await expect(tx.select().from(schema.durableAttachment)).resolves.toStrictEqual([
			{
				id: 801n,
				ephemeralAttachmentId: 700n,
				messageId: 901n,
				channelId: 201n,
				filename: 'retry.webp',
				contentType: 'image/webp',
				url: 'https://cdn.discordapp.com/attachments/201/801/retry.webp',
				proxyUrl: 'https://media.discordapp.net/attachments/201/801/retry.webp',
				height: 40,
				width: 30,
			},
		]);
	});
});

describe(loadApprovedThreadTitle, () => {
	test('returns the title that opened the thread', async ({ tx, channel }) => {
		expect.assertions(1);
		const submission = createSubmission(channel);
		const reply = { ...submission, parentMessageId: 600n };
		await createConfessionSubmission(tx, { ...reply, newThreadTitle: 'Waiting' });
		const { internalId } = await createConfessionSubmission(tx, {
			...reply,
			newThreadTitle: 'Opened',
		});
		await resolveApprovedChannelThread(tx, {
			threadId: 500n,
			confessionInternalId: internalId,
		});
		await expect(loadApprovedThreadTitle(tx, submission.channelId, 500n)).resolves.toBe(
			'Opened',
		);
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
		attachment: null,
		newThreadTitle: null,
		existingThreadId: null,
		existingThreadTitle: null,
	};
}
