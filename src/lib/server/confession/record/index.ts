import { type SQL, aliasedTable, eq } from 'drizzle-orm';

import { assertDefined } from '#lib/server/assert.ts';
import type { SerializedDurableAttachment } from '#lib/server/confession/attachment.ts';
import type { SerializedThread } from '#lib/server/confession/thread.ts';
import type { Interface, Transaction } from '#lib/server/database/models/index.ts';
import * as schema from '#lib/server/database/models/schema.ts';

export type DurableAttachmentRecord = Omit<
	schema.DurableAttachment,
	'ephemeralAttachmentId' | 'proxyUrl'
>;

interface AttachmentRecord {
	id: bigint;
	/** A missing log copy blocks approval and resend. */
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
	attachments: AttachmentRecord[];
}

/** The unqualified name lets a query lock only this table with `for update of`. */
export const confession = aliasedTable(schema.confession, 'confession');

/** Loads a confession and its attachments in submission order. The filter must identify one confession. */
export function loadConfessionRecord(
	db: Interface,
	filter: SQL | undefined,
): Promise<ConfessionRecord | undefined>;

export function loadConfessionRecord(
	db: Transaction,
	filter: SQL | undefined,
	lock: 'update',
): Promise<ConfessionRecord | undefined>;

export async function loadConfessionRecord(
	db: Interface,
	filter: SQL | undefined,
	lock?: 'update',
) {
	// Drizzle returns `null` for a joined group when its first column is null, so each group starts with a required column.
	const query = db
		.select({
			confession: {
				confessionId: confession.confessionId,
				channelId: confession.channelId,
				authorId: confession.authorId,
				content: confession.content,
				createdAt: confession.createdAt,
				approvedAt: confession.approvedAt,
				parentMessageId: confession.parentMessageId,
			},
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
			durable: {
				id: schema.durableAttachment.id,
				url: schema.durableAttachment.url,
				messageId: schema.durableAttachment.messageId,
				channelId: schema.durableAttachment.channelId,
				filename: schema.durableAttachment.filename,
				contentType: schema.durableAttachment.contentType,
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
		)
		.where(assertDefined(filter))
		.orderBy(schema.ephemeralAttachment.position);
	const selected = lock === 'update' ? query.for('update', { of: confession }) : query;
	const [row, ...remaining] = await selected;
	if (typeof row === 'undefined') return;

	return {
		...row.confession,
		channel: row.channel,
		thread: row.thread,
		attachments: [row, ...remaining].reduce<AttachmentRecord[]>(
			(result, { attachment, durable }) => {
				if (attachment !== null) result.push({ id: attachment.id, durable });
				return result;
			},
			[],
		),
	};
}

export function serializeThreadRecord({ title, threadId }: ThreadRecord): SerializedThread {
	return { title, threadId: threadId?.toString() ?? null };
}

export function serializeAttachmentRecord({
	id,
	messageId,
	channelId,
	...attachment
}: DurableAttachmentRecord): SerializedDurableAttachment {
	return {
		id: id.toString(),
		messageId: messageId.toString(),
		channelId: channelId.toString(),
		...attachment,
	};
}
