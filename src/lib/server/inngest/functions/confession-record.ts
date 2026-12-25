import { aliasedTable, eq } from 'drizzle-orm';

import type { Interface } from '#lib/server/database/models/index.ts';
import * as schema from '#lib/server/database/models/schema.ts';
import type { SerializedAttachment } from '#lib/server/inngest/functions/confession-payload.ts';

export interface DurableAttachmentRecord {
	id: bigint;
	filename: string;
	contentType: string | null;
	url: string;
	proxyUrl: string;
	height: number | null;
	width: number | null;
}

interface AttachmentRecord {
	id: bigint;
	/** Legacy attachments have no durable copy. */
	durable: DurableAttachmentRecord | null;
}

interface ThreadRecord {
	id: bigint;
	/** The title that this confession requested, which can differ from the title of the approved thread. */
	title: string;
	parentMessageId: bigint | null;
	/** The Discord thread, or `null` until a moderator approves a confession for it. */
	approvedThreadId: bigint | null;
}

interface ChannelRecord {
	guildId: bigint;
	logChannelId: bigint | null;
	disabledAt: Date | null;
	label: string;
	color: string | null;
}

export interface ConfessionRecord {
	confessionId: bigint;
	channelId: bigint;
	authorId: bigint;
	content: string;
	createdAt: Date;
	approvedAt: Date | null;
	parentMessageId: bigint | null;
	channel: ChannelRecord;
	thread: ThreadRecord | null;
	attachment: AttachmentRecord | null;
}

/** The unqualified name lets a query lock only this table with `for update of`. */
export const confession = aliasedTable(schema.confession, 'confession');

type ConfessionRow = Awaited<ReturnType<typeof selectConfession>>[number];
/** Selects confessions with their channel, thread, and attachment. Callers add the filter and the lock. */
export function selectConfession(db: Interface) {
	// Every title belongs to a pending thread, so join them first. A confession then has both or neither.
	const requestedThread = db
		.select({
			id: schema.pendingChannelThread.id,
			title: schema.pendingChannelThreadTitle.title,
			parentMessageId: schema.pendingChannelThread.parentMessageId,
			confessionInternalId: schema.pendingChannelThreadTitle.confessionInternalId,
		})
		.from(schema.pendingChannelThreadTitle)
		.innerJoin(
			schema.pendingChannelThread,
			eq(
				schema.pendingChannelThreadTitle.pendingChannelThreadId,
				schema.pendingChannelThread.id,
			),
		)
		.as('requested_thread');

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

	// Drizzle returns `null` for a joined group when its first column is null, so each group starts with a required column.
	return db
		.select({
			confessionId: confession.confessionId,
			channelId: confession.channelId,
			authorId: confession.authorId,
			content: confession.content,
			createdAt: confession.createdAt,
			approvedAt: confession.approvedAt,
			parentMessageId: confession.parentMessageId,
			channel: {
				guildId: schema.channel.guildId,
				logChannelId: schema.channel.logChannelId,
				disabledAt: schema.channel.disabledAt,
				label: schema.channel.label,
				color: schema.channel.color,
			},
			requestedThread: {
				id: requestedThread.id,
				title: requestedThread.title,
				parentMessageId: requestedThread.parentMessageId,
			},
			approvedThread: { threadId: approvedThread.threadId },
			attachment: { id: schema.ephemeralAttachment.id },
			durableAttachment: {
				id: schema.durableAttachment.id,
				filename: schema.durableAttachment.filename,
				contentType: schema.durableAttachment.contentType,
				url: schema.durableAttachment.url,
				proxyUrl: schema.durableAttachment.proxyUrl,
				height: schema.durableAttachment.height,
				width: schema.durableAttachment.width,
			},
		})
		.from(confession)
		.innerJoin(schema.channel, eq(confession.channelId, schema.channel.id))
		.leftJoin(requestedThread, eq(confession.internalId, requestedThread.confessionInternalId))
		.leftJoin(approvedThread, eq(requestedThread.id, approvedThread.pendingChannelThreadId))
		.leftJoin(
			schema.ephemeralAttachment,
			eq(confession.internalId, schema.ephemeralAttachment.confessionInternalId),
		)
		.leftJoin(
			schema.durableAttachment,
			eq(schema.ephemeralAttachment.id, schema.durableAttachment.ephemeralAttachmentId),
		);
}

export function createConfessionRecord({
	requestedThread,
	approvedThread,
	attachment,
	durableAttachment,
	...confession
}: ConfessionRow): ConfessionRecord {
	return {
		...confession,
		thread:
			requestedThread === null
				? null
				: { ...requestedThread, approvedThreadId: approvedThread?.threadId ?? null },
		attachment: attachment === null ? null : { id: attachment.id, durable: durableAttachment },
	};
}

export function serializeAttachmentRecord({
	id,
	...attachment
}: DurableAttachmentRecord): SerializedAttachment {
	return { id: id.toString(), ...attachment };
}
