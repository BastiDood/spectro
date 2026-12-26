import { ok } from 'node:assert/strict';

import { and, eq, sql } from 'drizzle-orm';

import { assertOptional, assertSingle } from '#lib/server/assert.ts';
import { UnexpectedRowCountDatabaseError } from '#lib/server/database/errors.ts';
import type { Interface, Transaction } from '#lib/server/database/models/index.ts';
import * as schema from '#lib/server/database/models/schema.ts';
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

export interface SubmissionThread {
	/** The title that the author submitted. */
	title: string;
	/** The Discord thread, or `null` until Spectro creates it. */
	threadId: bigint | null;
}

export interface CreateConfessionSubmissionParams extends NewConfessionData {
	thread: SubmissionThread | null;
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

export async function createConfessionSubmission(
	db: Transaction,
	{ thread, ...confession }: CreateConfessionSubmissionParams,
) {
	return await tracer.asyncSpan('create-confession-submission', async span => {
		span.setAttributes({
			'spectro.channel.id': confession.channelId.toString(),
			'spectro.author.id': confession.authorId.toString(),
		});

		const { internalId, confessionId } = await insertConfession(db, confession);
		span.setAttributes({
			'spectro.confession.internal.id': internalId.toString(),
			'spectro.confession.id': confessionId.toString(),
		});

		if (thread !== null) {
			await insertConfessionThread(db, { confessionInternalId: internalId, ...thread });
		}
		return { internalId, confessionId };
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

		const { rowCount = null } = await db
			.delete(schema.confession)
			.where(eq(schema.confession.internalId, internalId));
		ok(rowCount !== null);
		span.setAttribute('spectro.database.affected_row_count', rowCount);
		switch (rowCount) {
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

async function insertConfessionThread(
	db: Interface,
	{ confessionInternalId, title, threadId }: schema.ConfessionThread,
) {
	await tracer.asyncSpan('insert-confession-thread', async span => {
		span.setAttribute('spectro.confession.internal.id', confessionInternalId.toString());
		if (threadId !== null) span.setAttribute('spectro.thread.id', threadId.toString());

		const { rowCount = null } = await db
			.insert(schema.confessionThread)
			.values({ confessionInternalId, title, threadId });
		ok(rowCount !== null);
		span.setAttribute('spectro.database.affected_row_count', rowCount);
		switch (rowCount) {
			case 1:
				return;
			default:
				return UnexpectedRowCountDatabaseError.throwNew(rowCount);
		}
	});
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

		const { rowCount = null } = await db.insert(schema.ephemeralAttachment).values({
			id: BigInt(ephemeralAttachment.id),
			confessionInternalId,
			position: 0,
			filename: ephemeralAttachment.filename,
			contentType: ephemeralAttachment.content_type,
			url: normalizeDiscordAttachmentUrl(ephemeralAttachment.url),
			proxyUrl: normalizeDiscordAttachmentUrl(ephemeralAttachment.proxy_url),
		});
		ok(rowCount !== null);
		span.setAttribute('spectro.database.affected_row_count', rowCount);
		switch (rowCount) {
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
		const { rowCount = null } = await db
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
					id: sql`excluded.${sql.identifier(schema.durableAttachment.id.name)}`,
					messageId: sql`excluded.${sql.identifier(schema.durableAttachment.messageId.name)}`,
					channelId: sql`excluded.${sql.identifier(schema.durableAttachment.channelId.name)}`,
					filename: sql`excluded.${sql.identifier(schema.durableAttachment.filename.name)}`,
					contentType: sql`excluded.${sql.identifier(schema.durableAttachment.contentType.name)}`,
					url: sql`excluded.${sql.identifier(schema.durableAttachment.url.name)}`,
					proxyUrl: sql`excluded.${sql.identifier(schema.durableAttachment.proxyUrl.name)}`,
					height: sql`excluded.${sql.identifier(schema.durableAttachment.height.name)}`,
					width: sql`excluded.${sql.identifier(schema.durableAttachment.width.name)}`,
				},
			});
		ok(rowCount !== null);
		span.setAttribute('spectro.database.affected_row_count', rowCount);
	});
}
