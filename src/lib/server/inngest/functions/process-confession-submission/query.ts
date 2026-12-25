import { aliasedTable, and, eq, sql } from 'drizzle-orm';

import { AssertionError, assertOptional, assertSingle } from '#lib/server/assert.ts';
import { UnexpectedRowCountDatabaseError } from '#lib/server/database/errors.ts';
import type { Interface, Transaction } from '#lib/server/database/models/index.ts';
import * as schema from '#lib/server/database/models/schema.ts';
import { resolveApprovedChannelThread } from '#lib/server/inngest/functions/approved-thread.ts';
import type { Attachment } from '#lib/server/models/discord/attachment/index.ts';
import { Tracer } from '#lib/server/telemetry/tracer.ts';
import { normalizeDiscordAttachmentUrl } from '#lib/url/discord.ts';

const SERVICE_NAME = 'inngest.process-confession-submission.query';
const tracer = Tracer.byName(SERVICE_NAME);

export type InsertableAttachment = Pick<
	Attachment,
	'id' | 'filename' | 'content_type' | 'url' | 'proxy_url'
>;

export interface PersistableDurableAttachment {
	id: string;
	messageId: string;
	channelId: string;
	filename: string;
	contentType: string | null;
	url: string;
	proxyUrl: string;
	height: number | null;
	width: number | null;
}

interface NewConfessionData {
	createdAt: Date;
	guildId: bigint;
	channelId: bigint;
	authorId: bigint;
	content: string;
	approvedAt: Date | null;
	parentMessageId: bigint | null;
	attachment: InsertableAttachment | null;
}

interface CreateConfessionSubmissionParams {
	createdAt: Date;
	guildId: bigint;
	channelId: bigint;
	authorId: bigint;
	content: string;
	approvedAt: Date | null;
	parentMessageId: bigint | null;
	attachment: InsertableAttachment | null;
	newThreadTitle: string | null;
	existingThreadId: bigint | null;
	existingThreadTitle: string | null;
}

interface PendingChannelThreadTarget {
	channelId: bigint;
	parentMessageId: bigint | null;
}

export type ConfessionSubmissionChannelRow = Awaited<
	ReturnType<typeof loadConfessionSubmissionChannel>
>;
export async function loadConfessionSubmissionChannel(db: Interface, channelId: bigint) {
	return await tracer.asyncSpan('load-confession-submission-channel', async span => {
		span.setAttribute('spectro.channel.id', channelId.toString());
		const channel = assertOptional(
			await db
				.select({
					guildId: schema.channel.guildId,
					logChannelId: schema.channel.logChannelId,
					disabledAt: schema.channel.disabledAt,
					isApprovalRequired: schema.channel.isApprovalRequired,
					label: schema.channel.label,
					color: schema.channel.color,
				})
				.from(schema.channel)
				.where(eq(schema.channel.id, channelId))
				.limit(1),
		);
		if (typeof channel === 'undefined') {
			span.setAttribute('spectro.confession_channel.found', false);
			return;
		}
		span.setAttributes({
			'spectro.confession_channel.found': true,
			'spectro.discord.guild.id': channel.guildId.toString(),
		});
		if (channel.logChannelId !== null) {
			span.setAttribute('spectro.discord.log_channel.id', channel.logChannelId.toString());
		}
		return channel;
	});
}

export async function loadApprovedThreadTitle(db: Interface, channelId: bigint, threadId: bigint) {
	return await tracer.asyncSpan('load-approved-thread-title', async span => {
		span.setAttributes({
			'spectro.channel.id': channelId.toString(),
			'spectro.thread.id': threadId.toString(),
		});

		const { title } = assertSingle(
			await db
				.select({ title: schema.pendingChannelThreadTitle.title })
				.from(schema.approvedChannelThread)
				.innerJoin(
					schema.pendingChannelThreadTitle,
					eq(
						schema.approvedChannelThread.confessionInternalId,
						schema.pendingChannelThreadTitle.confessionInternalId,
					),
				)
				.innerJoin(
					schema.pendingChannelThread,
					eq(
						schema.pendingChannelThreadTitle.pendingChannelThreadId,
						schema.pendingChannelThread.id,
					),
				)
				.where(
					and(
						eq(schema.pendingChannelThread.channelId, channelId),
						eq(schema.approvedChannelThread.threadId, threadId),
					),
				)
				.limit(1),
		);
		return title;
	});
}

export async function createConfessionSubmission(
	db: Transaction,
	params: CreateConfessionSubmissionParams,
) {
	return await tracer.asyncSpan('create-confession-submission', async span => {
		span.setAttributes({
			'spectro.channel.id': params.channelId.toString(),
			'spectro.author.id': params.authorId.toString(),
		});

		const { internalId, confessionId } = await insertConfession(db, {
			createdAt: params.createdAt,
			guildId: params.guildId,
			channelId: params.channelId,
			authorId: params.authorId,
			content: params.content,
			approvedAt: params.approvedAt,
			parentMessageId: params.parentMessageId,
			attachment: params.attachment,
		});
		span.setAttributes({
			'spectro.confession.internal.id': internalId.toString(),
			'spectro.confession.id': confessionId.toString(),
		});

		if (params.newThreadTitle !== null) {
			const pendingThread = await ensurePendingChannelThread(db, {
				channelId: params.channelId,
				parentMessageId: params.parentMessageId,
			});
			await insertPendingChannelThreadTitle(db, {
				confessionInternalId: internalId,
				pendingChannelThreadId: pendingThread.id,
				title: params.newThreadTitle,
			});
			return {
				internalId,
				confessionId,
				pendingThread: { ...pendingThread, title: params.newThreadTitle },
			};
		}

		if (params.existingThreadId === null) {
			return { internalId, confessionId, pendingThread: null };
		}
		if (params.existingThreadTitle === null) {
			AssertionError.throwNew('existing thread title missing');
		}

		let existing = await loadPendingChannelThreadForApprovedThread(
			db,
			params.channelId,
			params.existingThreadId,
		);
		if (typeof existing === 'undefined') {
			// Another submission can save the same thread before this one gets the lock.
			await db.execute(sql`select pg_advisory_xact_lock(${params.existingThreadId})`);
			existing = await loadPendingChannelThreadForApprovedThread(
				db,
				params.channelId,
				params.existingThreadId,
			);
		}
		if (typeof existing !== 'undefined') {
			await insertPendingChannelThreadTitle(db, {
				confessionInternalId: internalId,
				pendingChannelThreadId: existing.id,
				title: params.existingThreadTitle,
			});
			return {
				internalId,
				confessionId,
				pendingThread: { ...existing, title: params.existingThreadTitle },
			};
		}

		const pendingThread = await insertPendingChannelThread(db, {
			channelId: params.channelId,
			parentMessageId: null,
		});
		await insertPendingChannelThreadTitle(db, {
			confessionInternalId: internalId,
			pendingChannelThreadId: pendingThread.id,
			title: params.existingThreadTitle,
		});
		const { threadId } = await resolveApprovedChannelThread(db, {
			threadId: params.existingThreadId,
			confessionInternalId: internalId,
		});
		return {
			internalId,
			confessionId,
			pendingThread: {
				...pendingThread,
				title: params.existingThreadTitle,
				approved: { threadId },
			},
		};
	});
}

interface DiscardedConfession {
	guildId: bigint;
	internalId: bigint;
	confessionId: bigint;
}

/**
 * Deletes a confession that never reached the moderators. Its number returns to the server unless
 * a newer confession already took the next one.
 */
export async function discardConfession(
	db: Transaction,
	{ guildId, internalId, confessionId }: DiscardedConfession,
) {
	await tracer.asyncSpan('discard-confession', async span => {
		span.setAttributes({
			'spectro.guild.id': guildId.toString(),
			'spectro.confession.internal.id': internalId.toString(),
			'spectro.confession.id': confessionId.toString(),
		});

		const { rowCount } = await db
			.delete(schema.confession)
			.where(eq(schema.confession.internalId, internalId));
		if (rowCount !== null) span.setAttribute('spectro.database.affected_row_count', rowCount);
		switch (rowCount) {
			case null:
				return UnexpectedRowCountDatabaseError.throwNew();
			case 0:
				// An earlier attempt already committed.
				return;
			case 1:
				break;
			default:
				return UnexpectedRowCountDatabaseError.throwNew(rowCount);
		}

		const { rowCount: reclaimed } = await db
			.update(schema.guild)
			.set({ lastConfessionId: sql`${schema.guild.lastConfessionId} - 1` })
			.where(
				and(eq(schema.guild.id, guildId), eq(schema.guild.lastConfessionId, confessionId)),
			);
		span.setAttribute('spectro.confession.id_reclaimed', reclaimed === 1);
	});
}

async function ensurePendingChannelThread(db: Transaction, target: PendingChannelThreadTarget) {
	return await tracer.asyncSpan('ensure-pending-channel-thread', async span => {
		span.setAttribute('spectro.channel.id', target.channelId.toString());
		if (target.parentMessageId !== null) {
			span.setAttribute('spectro.parent.message.id', target.parentMessageId.toString());
			await db.execute(sql`select pg_advisory_xact_lock(${target.parentMessageId})`);

			const existing = await loadPendingChannelThreadByReplyTarget(
				db,
				target.channelId,
				target.parentMessageId,
			);
			if (typeof existing !== 'undefined') {
				span.setAttributes({
					'spectro.pending.channel.thread.id': existing.id.toString(),
					'spectro.pending.channel.thread.resolution': 'existing-reply',
				});
				return existing;
			}

			const approved = await loadPendingChannelThreadForApprovedThread(
				db,
				target.channelId,
				target.parentMessageId,
			);
			if (typeof approved !== 'undefined') {
				span.setAttributes({
					'spectro.pending.channel.thread.id': approved.id.toString(),
					'spectro.pending.channel.thread.resolution': 'existing-approved',
				});
				return approved;
			}
		}

		const created = await insertPendingChannelThread(db, target);
		span.setAttributes({
			'spectro.pending.channel.thread.id': created.id.toString(),
			'spectro.pending.channel.thread.resolution': 'created',
		});
		return created;
	});
}

async function loadPendingChannelThreadByReplyTarget(
	db: Interface,
	channelId: bigint,
	parentMessageId: bigint,
) {
	return await tracer.asyncSpan('load-pending-channel-thread-by-reply-target', async span => {
		span.setAttributes({
			'spectro.channel.id': channelId.toString(),
			'spectro.parent.message.id': parentMessageId.toString(),
		});

		const approvedTitle = aliasedTable(schema.pendingChannelThreadTitle, 'approved_title');
		const approvedThread = db
			.select({
				pendingChannelThreadId: approvedTitle.pendingChannelThreadId,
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
			.as('approved_thread');

		const pendingThread = assertOptional(
			await db
				.select({
					id: schema.pendingChannelThread.id,
					parentMessageId: schema.pendingChannelThread.parentMessageId,
					approved: { threadId: approvedThread.threadId },
				})
				.from(schema.pendingChannelThread)
				.leftJoin(
					approvedThread,
					eq(schema.pendingChannelThread.id, approvedThread.pendingChannelThreadId),
				)
				.where(
					and(
						eq(schema.pendingChannelThread.channelId, channelId),
						eq(schema.pendingChannelThread.parentMessageId, parentMessageId),
					),
				)
				.limit(1),
		);
		if (typeof pendingThread === 'undefined') {
			span.setAttribute('spectro.pending.channel.thread.found', false);
			return;
		}
		span.setAttributes({
			'spectro.pending.channel.thread.found': true,
			'spectro.pending.channel.thread.id': pendingThread.id.toString(),
		});
		return pendingThread;
	});
}

async function insertPendingChannelThreadTitle(
	db: Interface,
	{ confessionInternalId, pendingChannelThreadId, title }: schema.NewPendingChannelThreadTitle,
) {
	await tracer.asyncSpan('insert-pending-channel-thread-title', async span => {
		span.setAttributes({
			'spectro.confession.internal.id': confessionInternalId.toString(),
			'spectro.pending.channel.thread.id': pendingChannelThreadId.toString(),
		});

		const { rowCount } = await db.insert(schema.pendingChannelThreadTitle).values({
			confessionInternalId,
			pendingChannelThreadId,
			title,
		});
		if (rowCount !== null) span.setAttribute('spectro.database.affected_row_count', rowCount);
		switch (rowCount) {
			case null:
				return UnexpectedRowCountDatabaseError.throwNew();
			case 1:
				return;
			default:
				return UnexpectedRowCountDatabaseError.throwNew(rowCount);
		}
	});
}

async function loadPendingChannelThreadForApprovedThread(
	db: Interface,
	channelId: bigint,
	threadId: bigint,
) {
	return await tracer.asyncSpan('load-pending-channel-thread-for-approved-thread', async span => {
		span.setAttributes({
			'spectro.channel.id': channelId.toString(),
			'spectro.thread.id': threadId.toString(),
		});

		const pendingThread = assertOptional(
			await db
				.select({
					id: schema.pendingChannelThread.id,
					parentMessageId: schema.pendingChannelThread.parentMessageId,
					approved: { threadId: schema.approvedChannelThread.threadId },
				})
				.from(schema.approvedChannelThread)
				.innerJoin(
					schema.pendingChannelThreadTitle,
					eq(
						schema.approvedChannelThread.confessionInternalId,
						schema.pendingChannelThreadTitle.confessionInternalId,
					),
				)
				.innerJoin(
					schema.pendingChannelThread,
					eq(
						schema.pendingChannelThreadTitle.pendingChannelThreadId,
						schema.pendingChannelThread.id,
					),
				)
				.where(
					and(
						eq(schema.pendingChannelThread.channelId, channelId),
						eq(schema.approvedChannelThread.threadId, threadId),
					),
				)
				.limit(1),
		);
		if (typeof pendingThread === 'undefined') {
			span.setAttribute('spectro.pending.channel.thread.found', false);
			return;
		}

		span.setAttributes({
			'spectro.pending.channel.thread.found': true,
			'spectro.pending.channel.thread.id': pendingThread.id.toString(),
		});
		return pendingThread;
	});
}

async function insertPendingChannelThread(db: Interface, target: PendingChannelThreadTarget) {
	return await tracer.asyncSpan('insert-pending-channel-thread', async span => {
		span.setAttribute('spectro.channel.id', target.channelId.toString());

		if (target.parentMessageId !== null) {
			span.setAttribute('spectro.parent.message.id', target.parentMessageId.toString());
		}

		const { id } = assertSingle(
			await db
				.insert(schema.pendingChannelThread)
				.values({
					channelId: target.channelId,
					kind: getPendingThreadKind(target.parentMessageId),
					parentMessageId: target.parentMessageId,
				})
				.returning({ id: schema.pendingChannelThread.id }),
		);

		span.setAttribute('spectro.pending.channel.thread.id', id.toString());

		return {
			id,
			parentMessageId: target.parentMessageId,
			approved: null,
		};
	});
}

export function getPendingThreadKind(parentMessageId: bigint | null) {
	return parentMessageId === null ? 'new-thread' : 'new-thread-reply';
}

export async function insertConfession(
	db: Transaction,
	{
		createdAt,
		guildId,
		channelId,
		authorId,
		content,
		approvedAt,
		parentMessageId,
		attachment,
	}: NewConfessionData,
) {
	return await tracer.asyncSpan('insert-confession', async span => {
		span.setAttributes({
			'spectro.guild.id': guildId.toString(),
			'spectro.channel.id': channelId.toString(),
			'spectro.author.id': authorId.toString(),
		});

		const { confessionId } = assertSingle(
			await db
				.update(schema.guild)
				.set({ lastConfessionId: sql`${schema.guild.lastConfessionId} + 1` })
				.where(eq(schema.guild.id, guildId))
				.returning({ confessionId: schema.guild.lastConfessionId }),
		);

		const { internalId } = assertSingle(
			await db
				.insert(schema.confession)
				.values({
					createdAt,
					channelId,
					authorId,
					confessionId,
					content,
					approvedAt,
					parentMessageId,
				})
				.returning({ internalId: schema.confession.internalId }),
		);

		if (attachment !== null) await insertAttachmentData(db, internalId, attachment);

		span.setAttributes({
			'spectro.confession.internal.id': internalId.toString(),
			'spectro.confession.id': confessionId.toString(),
		});

		return { internalId, confessionId };
	});
}

async function insertAttachmentData(
	db: Interface,
	confessionInternalId: bigint,
	ephemeralAttachment: InsertableAttachment,
) {
	await tracer.asyncSpan('insert-attachment', async span => {
		span.setAttributes({
			'spectro.attachment.id': ephemeralAttachment.id,
			'spectro.confession.internal.id': confessionInternalId.toString(),
		});

		const { rowCount } = await db.insert(schema.ephemeralAttachment).values({
			id: BigInt(ephemeralAttachment.id),
			confessionInternalId,
			filename: ephemeralAttachment.filename,
			contentType: ephemeralAttachment.content_type,
			url: ephemeralAttachment.url,
			proxyUrl: ephemeralAttachment.proxy_url,
		});
		if (rowCount !== null) span.setAttribute('spectro.database.affected_row_count', rowCount);
		switch (rowCount) {
			case null:
				return UnexpectedRowCountDatabaseError.throwNew();
			case 1:
				break;
			default:
				return UnexpectedRowCountDatabaseError.throwNew(rowCount);
		}
	});
}

export async function upsertDurableAttachmentData(
	db: Interface,
	ephemeralAttachmentId: bigint,
	durableAttachment: PersistableDurableAttachment,
) {
	await tracer.asyncSpan('upsert-durable-attachment', async span => {
		span.setAttributes({
			'spectro.attachment.id': ephemeralAttachmentId.toString(),
			'spectro.durable.attachment.id': durableAttachment.id,
			'spectro.durable.message.id': durableAttachment.messageId,
			'spectro.durable.channel.id': durableAttachment.channelId,
		});
		const { rowCount } = await db
			.insert(schema.durableAttachment)
			.values({
				id: BigInt(durableAttachment.id),
				ephemeralAttachmentId,
				messageId: BigInt(durableAttachment.messageId),
				channelId: BigInt(durableAttachment.channelId),
				filename: durableAttachment.filename,
				contentType: durableAttachment.contentType,
				url: normalizeDiscordAttachmentUrl(durableAttachment.url),
				proxyUrl: normalizeDiscordAttachmentUrl(durableAttachment.proxyUrl),
				height: durableAttachment.height,
				width: durableAttachment.width,
			})
			.onConflictDoUpdate({
				target: schema.durableAttachment.ephemeralAttachmentId,
				set: {
					id: sql`excluded.${sql.raw(schema.durableAttachment.id.name)}`,
					messageId: sql`excluded.${sql.raw(schema.durableAttachment.messageId.name)}`,
					channelId: sql`excluded.${sql.raw(schema.durableAttachment.channelId.name)}`,
					filename: sql`excluded.${sql.raw(schema.durableAttachment.filename.name)}`,
					contentType: sql`excluded.${sql.raw(schema.durableAttachment.contentType.name)}`,
					url: sql`excluded.${sql.raw(schema.durableAttachment.url.name)}`,
					proxyUrl: sql`excluded.${sql.raw(schema.durableAttachment.proxyUrl.name)}`,
					height: sql`excluded.${sql.raw(schema.durableAttachment.height.name)}`,
					width: sql`excluded.${sql.raw(schema.durableAttachment.width.name)}`,
				},
			});
		if (rowCount !== null) span.setAttribute('spectro.database.affected_row_count', rowCount);
	});
}
