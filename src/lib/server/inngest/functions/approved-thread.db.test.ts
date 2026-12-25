import { eq } from 'drizzle-orm';
import { assert, describe, expect } from 'vitest';

import { assertSingle } from '#lib/server/assert.ts';
import { test } from '#lib/server/database/fixture.ts';
import type { Transaction } from '#lib/server/database/models/index.ts';
import * as schema from '#lib/server/database/models/schema.ts';
import { confession, selectConfession } from '#lib/server/inngest/functions/confession-record.ts';

import { resolveApprovedChannelThread } from './approved-thread.ts';

describe(resolveApprovedChannelThread, () => {
	test('keeps the first Discord thread for every confession that requested it', async ({
		tx,
		channel,
	}) => {
		expect.assertions(4);
		const { id: pendingChannelThreadId } = assertSingle(
			await tx
				.insert(schema.pendingChannelThread)
				.values({ channelId: channel.id, kind: 'new-thread' })
				.returning(),
		);
		const first = await requestThread(tx, { confessionId: 1n, pendingChannelThreadId });
		const second = await requestThread(tx, { confessionId: 2n, pendingChannelThreadId });

		const approved = { pendingChannelThreadId, confessionInternalId: first, threadId: 500n };
		await expect(
			resolveApprovedChannelThread(tx, { threadId: 500n, confessionInternalId: first }),
		).resolves.toStrictEqual(approved);
		// A retry can create another Discord thread before it reaches this query.
		await expect(
			resolveApprovedChannelThread(tx, { threadId: 501n, confessionInternalId: first }),
		).resolves.toStrictEqual(approved);
		await expect(
			resolveApprovedChannelThread(tx, { threadId: 502n, confessionInternalId: second }),
		).resolves.toStrictEqual(approved);
		await expect(tx.select().from(schema.approvedChannelThread)).resolves.toHaveLength(1);
	});

	test('reuses a `thread_id` that another `pending_channel_thread` has', async ({
		tx,
		channel,
	}) => {
		expect.assertions(2);
		const requests = await tx
			.insert(schema.pendingChannelThread)
			.values([
				{ channelId: channel.id, kind: 'new-thread' },
				{ channelId: channel.id, kind: 'new-thread-reply', parentMessageId: 600n },
			])
			.returning();
		const [opened, reply, ...rest] = requests.map(({ id }) => id);
		assert(typeof opened !== 'undefined');
		assert(typeof reply !== 'undefined');
		assert(rest.length === 0);

		// A user created the thread in Discord, and a confession inside it inserted the `thread_id`.
		const inside = await requestThread(tx, {
			confessionId: 1n,
			pendingChannelThreadId: opened,
		});
		await resolveApprovedChannelThread(tx, { threadId: 600n, confessionInternalId: inside });

		const waiting = await requestThread(tx, {
			confessionId: 2n,
			pendingChannelThreadId: reply,
		});
		const { threadId } = await resolveApprovedChannelThread(tx, {
			threadId: 600n,
			confessionInternalId: waiting,
		});
		expect(threadId).toBe(600n);
		const { approvedThread } = assertSingle(
			await selectConfession(tx).where(eq(confession.internalId, waiting)),
		);
		expect(approvedThread).toStrictEqual({ threadId: 600n });
	});
});

interface ThreadRequest {
	confessionId: bigint;
	pendingChannelThreadId: bigint;
}

async function requestThread(
	tx: Transaction,
	{ confessionId, pendingChannelThreadId }: ThreadRequest,
) {
	const { internalId } = assertSingle(
		await tx
			.insert(schema.confession)
			.values({
				channelId: 300n,
				confessionId,
				createdAt: new Date(),
				authorId: 400n,
				content: 'hello world',
			})
			.returning(),
	);
	await tx.insert(schema.pendingChannelThreadTitle).values({
		confessionInternalId: internalId,
		pendingChannelThreadId,
		title: 'Title',
	});
	return internalId;
}
