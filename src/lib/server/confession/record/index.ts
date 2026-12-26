import { aliasedTable, eq } from 'drizzle-orm';

import type { Interface } from '#lib/server/database/models/index.ts';
import * as schema from '#lib/server/database/models/schema.ts';
import type {
	SerializedAttachment,
	SerializedThread,
} from '#lib/server/inngest/functions/confession-payload.ts';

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
	/** The title that the author submitted. */
	title: string;
	/** The Discord thread, or `null` until Spectro creates it. */
	threadId: bigint | null;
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
			thread: {
				title: schema.confessionThread.title,
				threadId: schema.confessionThread.threadId,
			},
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
		.leftJoin(
			schema.confessionThread,
			eq(confession.internalId, schema.confessionThread.confessionInternalId),
		)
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
	attachment,
	durableAttachment,
	...confession
}: ConfessionRow): ConfessionRecord {
	return {
		...confession,
		attachment: attachment === null ? null : { id: attachment.id, durable: durableAttachment },
	};
}

export function serializeThreadRecord({ title, threadId }: ThreadRecord): SerializedThread {
	return { title, threadId: threadId?.toString() ?? null };
}

export function serializeAttachmentRecord({
	id,
	...attachment
}: DurableAttachmentRecord): SerializedAttachment {
	return { id: id.toString(), ...attachment };
}
