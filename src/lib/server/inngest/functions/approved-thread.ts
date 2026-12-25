import { ok } from 'node:assert/strict';

import { aliasedTable, eq, sql } from 'drizzle-orm';

import { assertSingle } from '#lib/server/assert.ts';
import { UnexpectedRowCountDatabaseError } from '#lib/server/database/errors.ts';
import type { Interface, Transaction } from '#lib/server/database/models/index.ts';
import * as schema from '#lib/server/database/models/schema.ts';
import { Tracer } from '#lib/server/telemetry/tracer.ts';

const SERVICE_NAME = 'database';
const tracer = Tracer.byName(SERVICE_NAME);

interface ChannelThreadApproval {
	/** The Discord thread. */
	threadId: bigint;
	/** The confession that requested the thread. */
	confessionInternalId: bigint;
}

export async function resolveApprovedChannelThread(
	db: Transaction,
	{ threadId, confessionInternalId }: ChannelThreadApproval,
) {
	return await tracer.asyncSpan('resolve-approved-channel-thread', async span => {
		span.setAttributes({
			'spectro.pending.channel.thread.title.confession.internal.id':
				confessionInternalId.toString(),
			'spectro.thread.id': threadId.toString(),
		});

		const resolution = await loadApprovedChannelThreadResolution(db, {
			threadId,
			confessionInternalId,
		});
		const { pendingChannelThreadId } = resolution;
		span.setAttribute('spectro.pending.channel.thread.id', pendingChannelThreadId.toString());
		if (resolution.approvedForPending !== null) {
			span.setAttribute('spectro.approved_channel_thread.resolution', 'existing-pending');
			return resolution.approvedForPending;
		}

		await db.execute(sql`select pg_advisory_xact_lock(${pendingChannelThreadId})`);

		const existing = selectApprovedThread(
			await loadApprovedChannelThreadResolution(db, { threadId, confessionInternalId }),
		);
		if (existing !== null) {
			const { resolution, approved } = existing;
			span.setAttribute('spectro.approved_channel_thread.resolution', resolution);
			if (approved.pendingChannelThreadId !== pendingChannelThreadId) {
				// Another `pending_channel_thread` has this `thread_id`, such as after a user created the thread in Discord.
				await mergePendingChannelThread(
					db,
					pendingChannelThreadId,
					approved.pendingChannelThreadId,
				);
			}
			return approved;
		}

		const { rowCount = null } = await db.insert(schema.approvedChannelThread).values({
			confessionInternalId,
			threadId,
		});
		ok(rowCount !== null);
		span.setAttribute('spectro.database.affected_row_count', rowCount);
		switch (rowCount) {
			case 1:
				span.setAttribute('spectro.approved_channel_thread.resolution', 'created');
				return {
					pendingChannelThreadId,
					confessionInternalId,
					threadId,
				};
			default:
				return UnexpectedRowCountDatabaseError.throwNew(rowCount);
		}
	});
}

interface ApprovedThread {
	pendingChannelThreadId: bigint;
	confessionInternalId: bigint;
	threadId: bigint;
}

interface ApprovedThreadCandidates {
	approvedForPending: ApprovedThread | null;
	approvedForThread: ApprovedThread | null;
}

/** Prefers the Discord thread that this pending thread already has. */
export function selectApprovedThread({
	approvedForPending,
	approvedForThread,
}: ApprovedThreadCandidates) {
	if (approvedForPending !== null) {
		return { resolution: 'existing-pending', approved: approvedForPending };
	}
	return approvedForThread === null
		? null
		: { resolution: 'existing-thread', approved: approvedForThread };
}

/** Points every `pending_channel_thread_title` of one `pending_channel_thread` at another. */
async function mergePendingChannelThread(db: Interface, from: bigint, into: bigint) {
	await tracer.asyncSpan('merge-pending-channel-thread', async span => {
		span.setAttributes({
			'spectro.pending.channel.thread.id': from.toString(),
			'spectro.pending.channel.thread.merged_into.id': into.toString(),
		});

		const { rowCount = null } = await db
			.update(schema.pendingChannelThreadTitle)
			.set({ pendingChannelThreadId: into })
			.where(eq(schema.pendingChannelThreadTitle.pendingChannelThreadId, from));
		ok(rowCount !== null);
		span.setAttribute('spectro.database.affected_row_count', rowCount);
	});
}

async function loadApprovedChannelThreadResolution(
	db: Interface,
	{ threadId, confessionInternalId }: ChannelThreadApproval,
) {
	return await tracer.asyncSpan('load-approved-channel-thread-resolution', async span => {
		span.setAttributes({
			'spectro.pending.channel.thread.title.confession.internal.id':
				confessionInternalId.toString(),
			'spectro.thread.id': threadId.toString(),
		});

		const approvedTitle = aliasedTable(schema.pendingChannelThreadTitle, 'approved_title');
		const approvedThreadForPending = db
			.select({
				pendingChannelThreadId: approvedTitle.pendingChannelThreadId,
				confessionInternalId: schema.approvedChannelThread.confessionInternalId,
				threadId: schema.approvedChannelThread.threadId,
			})
			.from(schema.approvedChannelThread)
			.innerJoin(
				approvedTitle,
				eq(
					schema.approvedChannelThread.confessionInternalId,
					approvedTitle.confessionInternalId,
				),
			)
			.as('approved_thread_for_pending');

		const approvedThreadTitle = aliasedTable(
			schema.pendingChannelThreadTitle,
			'approved_thread_title',
		);
		const approvedThreadForThread = db
			.select({
				pendingChannelThreadId: approvedThreadTitle.pendingChannelThreadId,
				confessionInternalId: schema.approvedChannelThread.confessionInternalId,
				threadId: schema.approvedChannelThread.threadId,
			})
			.from(schema.approvedChannelThread)
			.innerJoin(
				approvedThreadTitle,
				eq(
					schema.approvedChannelThread.confessionInternalId,
					approvedThreadTitle.confessionInternalId,
				),
			)
			.where(eq(schema.approvedChannelThread.threadId, threadId))
			.as('approved_thread_for_thread');

		const resolution = assertSingle(
			await db
				.select({
					pendingChannelThreadId: schema.pendingChannelThreadTitle.pendingChannelThreadId,
					approvedForPending: {
						pendingChannelThreadId: approvedThreadForPending.pendingChannelThreadId,
						confessionInternalId: approvedThreadForPending.confessionInternalId,
						threadId: approvedThreadForPending.threadId,
					},
					approvedForThread: {
						pendingChannelThreadId: approvedThreadForThread.pendingChannelThreadId,
						confessionInternalId: approvedThreadForThread.confessionInternalId,
						threadId: approvedThreadForThread.threadId,
					},
				})
				.from(schema.pendingChannelThreadTitle)
				.leftJoin(
					approvedThreadForPending,
					eq(
						schema.pendingChannelThreadTitle.pendingChannelThreadId,
						approvedThreadForPending.pendingChannelThreadId,
					),
				)
				.leftJoin(approvedThreadForThread, eq(approvedThreadForThread.threadId, threadId))
				.where(
					eq(schema.pendingChannelThreadTitle.confessionInternalId, confessionInternalId),
				)
				.limit(1),
		);

		span.setAttribute(
			'spectro.pending.channel.thread.id',
			resolution.pendingChannelThreadId.toString(),
		);

		return resolution;
	});
}
