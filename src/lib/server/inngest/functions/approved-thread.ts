import { aliasedTable, and, eq, sql } from 'drizzle-orm';

import { AssertionError, assertSingle } from '#lib/server/assert.ts';
import { UnexpectedRowCountDatabaseError } from '#lib/server/database/errors.ts';
import type { Interface, Transaction } from '#lib/server/database/index.ts';
import * as schema from '#lib/server/database/models/index.ts';
import { Tracer } from '#lib/server/telemetry/tracer.ts';

const SERVICE_NAME = 'database';
const tracer = Tracer.byName(SERVICE_NAME);

interface FlatApprovedChannelThreadResolutionRow {
	pendingChannelThreadId: bigint;
	pendingApprovalTitleConfessionInternalId: bigint | null;
	pendingApprovalThreadId: bigint | null;
	threadApprovalPendingChannelThreadId: bigint | null;
	threadApprovalTitleConfessionInternalId: bigint | null;
	threadApprovalThreadId: bigint | null;
}

interface ResolvedApprovedChannelThread {
	pendingChannelThreadId: bigint;
	confessionInternalId: bigint;
	threadId: bigint;
}

interface ApprovedChannelThreadResolution {
	pendingChannelThreadId: bigint;
	approvedForPending: ResolvedApprovedChannelThread | null;
	approvedForThread: ResolvedApprovedChannelThread | null;
}

interface NullableResolvedApprovedChannelThreadRow {
	pendingChannelThreadId: bigint | null;
	confessionInternalId: bigint | null;
	threadId: bigint | null;
}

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

		const { approvedForPending, approvedForThread } = await loadApprovedChannelThreadResolution(
			db,
			{ threadId, confessionInternalId },
		);
		if (approvedForPending !== null) {
			span.setAttribute('spectro.approved_channel_thread.resolution', 'existing-pending');
			return approvedForPending;
		}

		if (approvedForThread !== null) {
			span.setAttribute('spectro.approved_channel_thread.resolution', 'existing-thread');
			return approvedForThread;
		}

		const { rowCount } = await db.insert(schema.approvedChannelThread).values({
			confessionInternalId,
			threadId,
		});
		if (rowCount !== null) span.setAttribute('spectro.database.affected_row_count', rowCount);
		switch (rowCount) {
			case null:
				return UnexpectedRowCountDatabaseError.throwNew();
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

		const row = assertSingle(
			await db
				.select({
					pendingChannelThreadId: schema.pendingChannelThreadTitle.pendingChannelThreadId,
					pendingApprovalTitleConfessionInternalId:
						approvedThreadForPending.confessionInternalId,
					pendingApprovalThreadId: approvedThreadForPending.threadId,
					threadApprovalPendingChannelThreadId:
						approvedThreadForThread.pendingChannelThreadId,
					threadApprovalTitleConfessionInternalId:
						approvedThreadForThread.confessionInternalId,
					threadApprovalThreadId: approvedThreadForThread.threadId,
				})
				.from(schema.pendingChannelThreadTitle)
				.leftJoin(
					approvedThreadForPending,
					eq(
						schema.pendingChannelThreadTitle.pendingChannelThreadId,
						approvedThreadForPending.pendingChannelThreadId,
					),
				)
				.leftJoin(
					approvedThreadForThread,
					and(
						eq(
							schema.pendingChannelThreadTitle.pendingChannelThreadId,
							approvedThreadForThread.pendingChannelThreadId,
						),
						eq(approvedThreadForThread.threadId, threadId),
					),
				)
				.where(
					eq(schema.pendingChannelThreadTitle.confessionInternalId, confessionInternalId),
				)
				.limit(1),
		);

		span.setAttribute(
			'spectro.pending.channel.thread.id',
			row.pendingChannelThreadId.toString(),
		);

		return createApprovedChannelThreadResolution(row);
	});
}

function createApprovedChannelThreadResolution({
	pendingChannelThreadId,
	pendingApprovalThreadId,
	pendingApprovalTitleConfessionInternalId,
	threadApprovalPendingChannelThreadId,
	threadApprovalTitleConfessionInternalId,
	threadApprovalThreadId,
}: FlatApprovedChannelThreadResolutionRow): ApprovedChannelThreadResolution {
	return {
		pendingChannelThreadId,
		approvedForPending: createResolvedApprovedChannelThread(
			{
				pendingChannelThreadId:
					pendingApprovalThreadId === null ? null : pendingChannelThreadId,
				confessionInternalId: pendingApprovalTitleConfessionInternalId,
				threadId: pendingApprovalThreadId,
			},
			pendingChannelThreadId,
		),
		approvedForThread: createResolvedApprovedChannelThread(
			{
				pendingChannelThreadId: threadApprovalPendingChannelThreadId,
				confessionInternalId: threadApprovalTitleConfessionInternalId,
				threadId: threadApprovalThreadId,
			},
			pendingChannelThreadId,
		),
	};
}

function createResolvedApprovedChannelThread(
	{
		threadId,
		pendingChannelThreadId,
		confessionInternalId,
	}: NullableResolvedApprovedChannelThreadRow,
	expectedPendingChannelThreadId: bigint | null,
) {
	if (threadId === null) {
		if (pendingChannelThreadId !== null) {
			AssertionError.throwNew(
				'invalid approved channel thread row: pending owner without thread',
			);
		}
		if (confessionInternalId === null) return null;
		AssertionError.throwNew('invalid approved channel thread row: title owner without thread');
	}

	if (pendingChannelThreadId === null) {
		AssertionError.throwNew('invalid approved channel thread row: pending owner missing');
	}
	if (
		expectedPendingChannelThreadId !== null &&
		pendingChannelThreadId !== expectedPendingChannelThreadId
	) {
		AssertionError.throwNew('invalid approved channel thread row: pending owner mismatch');
	}
	if (confessionInternalId === null) {
		AssertionError.throwNew('invalid approved channel thread row: title owner missing');
	}

	return {
		pendingChannelThreadId,
		confessionInternalId,
		threadId,
	};
}
