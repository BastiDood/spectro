import process from 'node:process';

import { POSTGRES_DATABASE_URL, SPECTRO_DATABASE_DRIVER } from '$app/env/private';
import { aliasedTable, and, eq, sql } from 'drizzle-orm';

import { AssertionError, assertSingle, UnreachableCodeError } from '#lib/server/assert.ts';
import { Logger } from '#lib/server/telemetry/logger/index.ts';
import { Tracer } from '#lib/server/telemetry/tracer.ts';

import { UnexpectedRowCountDatabaseError } from './errors.ts';
import * as schema from './models/index.ts';

const SERVICE_NAME = 'database';
const logger = Logger.byName(SERVICE_NAME);
const tracer = Tracer.byName(SERVICE_NAME);

export type Database = typeof db;
export type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];
export const db = await init();

async function init() {
	// eslint-disable-next-line slopstopper/prefer-switch -- Separate branches let the static driver tree-shake the unused one.
	if (SPECTRO_DATABASE_DRIVER === 'pg') {
		const [{ drizzle }, { Pool }] = await Promise.all([
			import('drizzle-orm/node-postgres'),
			import('pg'),
		]);
		const pool = new Pool({ connectionString: POSTGRES_DATABASE_URL });
		// eslint-disable-next-line @typescript-eslint/no-misused-promises, @typescript-eslint/strict-void-return -- The emitter ignores the returned promise.
		process.once('sveltekit:shutdown', async () => {
			await tracer.asyncSpan('shutdown-pg-database', async () => {
				await pool.end();
			});
		});
		return drizzle(pool, { schema });
	}

	// eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- Kept so the static driver tree-shakes the unused branch.
	if (SPECTRO_DATABASE_DRIVER === 'neon') {
		const [{ drizzle }, { Pool }] = await Promise.all([
			import('drizzle-orm/neon-serverless'),
			import('@neondatabase/serverless'),
		]);
		const pool = new Pool({ connectionString: POSTGRES_DATABASE_URL });
		// eslint-disable-next-line @typescript-eslint/no-misused-promises, @typescript-eslint/strict-void-return -- The emitter ignores the returned promise.
		process.once('sveltekit:shutdown', async () => {
			await tracer.asyncSpan('shutdown-neon-database', async () => {
				await pool.end();
			});
		});
		return drizzle(pool, { schema });
	}

	return UnreachableCodeError.throwNew();
}
export type Interface = Database | Transaction;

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

export async function resolveApprovedChannelThread(
	db: Transaction,
	threadId: bigint,
	confessionInternalId: bigint,
) {
	return await tracer.asyncSpan('resolve-approved-channel-thread', async span => {
		span.setAttributes({
			'spectro.pending.channel.thread.title.confession.internal.id':
				confessionInternalId.toString(),
			'spectro.thread.id': threadId.toString(),
		});

		const resolution = await loadApprovedChannelThreadResolution(
			db,
			confessionInternalId,
			threadId,
		);
		const { pendingChannelThreadId } = resolution;
		span.setAttribute('spectro.pending.channel.thread.id', pendingChannelThreadId.toString());
		if (resolution.approvedForPending !== null) {
			span.setAttribute('spectro.approved_channel_thread.resolution', 'existing-pending');
			return resolution.approvedForPending;
		}

		await db.execute(sql`select pg_advisory_xact_lock(${pendingChannelThreadId})`);

		const { approvedForPending, approvedForThread } = await loadApprovedChannelThreadResolution(
			db,
			confessionInternalId,
			threadId,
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
	confessionInternalId: bigint,
	threadId: bigint,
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

/** @throws {UnexpectedRowCountDatabaseError} If the update affects more than one row. */
export async function resetLogChannel(db: Interface, channelId: bigint) {
	return await tracer.asyncSpan('reset-log-channel', async span => {
		span.setAttribute('spectro.channel.id', channelId.toString());

		const { rowCount } = await db
			.update(schema.channel)
			.set({ logChannelId: null })
			.where(eq(schema.channel.id, channelId));
		if (rowCount !== null) span.setAttribute('spectro.database.affected_row_count', rowCount);
		switch (rowCount) {
			case null:
				return UnexpectedRowCountDatabaseError.throwNew();
			case 0:
				span.setAttribute('spectro.log_channel.reset', false);
				logger.debug(
					'Confession channel was not found for log reset',
					'spectro.database.log_channel_reset_missing',
				);
				return false;
			case 1:
				span.setAttribute('spectro.log_channel.reset', true);
				return true;
			default:
				return UnexpectedRowCountDatabaseError.throwNew(rowCount);
		}
	});
}
