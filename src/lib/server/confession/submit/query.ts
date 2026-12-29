import { ok } from 'node:assert/strict';

import { and, eq, sql } from 'drizzle-orm';

import { assertOptional, assertSingle } from '#lib/server/assert.ts';
import type { LogUpload } from '#lib/server/confession/attachment.ts';
import { UnexpectedRowCountDatabaseError } from '#lib/server/database/errors.ts';
import type { Interface, Transaction } from '#lib/server/database/models/index.ts';
import * as schema from '#lib/server/database/models/schema.ts';
import { Tracer } from '#lib/server/telemetry/tracer.ts';
import { normalizeDiscordAttachmentUrl } from '#lib/url/discord.ts';

import type { RequestedAttachmentData } from './event.ts';

const SERVICE_NAME = 'inngest.process-confession-submission.query';
const tracer = Tracer.byName(SERVICE_NAME);

interface NewConfessionData {
	createdAt: Date;
	guildId: bigint;
	channelId: bigint;
	authorId: bigint;
	content: string;
	approvedAt: Date | null;
	parentMessageId: bigint | null;
	attachments: readonly RequestedAttachmentData[];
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

async function insertConfession(
	db: Transaction,
	{
		createdAt,
		guildId,
		channelId,
		authorId,
		content,
		approvedAt,
		parentMessageId,
		attachments,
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

		if (attachments.length > 0) await insertAttachments(db, internalId, attachments);

		span.setAttributes({
			'spectro.confession.internal.id': internalId.toString(),
			'spectro.confession.id': confessionId.toString(),
		});

		return { internalId, confessionId };
	});
}

async function insertAttachments(
	db: Transaction,
	confessionInternalId: bigint,
	attachments: readonly RequestedAttachmentData[],
) {
	await tracer.asyncSpan('insert-attachments', async span => {
		span.setAttribute('spectro.confession.internal.id', confessionInternalId.toString());

		const { rowCount = null } = await db.insert(schema.ephemeralAttachment).values(
			attachments.map(({ id, filename, contentType, url, proxyUrl }, position) => ({
				id: BigInt(id),
				confessionInternalId,
				position,
				filename,
				contentType,
				url: normalizeDiscordAttachmentUrl(url),
				proxyUrl: normalizeDiscordAttachmentUrl(proxyUrl),
			})),
		);
		ok(rowCount !== null);
		span.setAttribute('spectro.database.affected_row_count', rowCount);
		if (rowCount !== attachments.length) {
			return UnexpectedRowCountDatabaseError.throwNew(rowCount);
		}
	});
}

export async function upsertDurableAttachmentData(
	db: Interface,
	uploads: readonly { attachmentId: string; durableAttachment: LogUpload }[],
) {
	await tracer.asyncSpan('upsert-durable-attachments', async span => {
		span.setAttribute('spectro.attachment.count', uploads.length);

		const { rowCount = null } = await db
			.insert(schema.durableAttachment)
			.values(
				uploads.map(({ attachmentId, durableAttachment }) => ({
					id: BigInt(durableAttachment.id),
					ephemeralAttachmentId: BigInt(attachmentId),
					messageId: BigInt(durableAttachment.messageId),
					channelId: BigInt(durableAttachment.channelId),
					filename: durableAttachment.filename,
					title: durableAttachment.title,
					url: durableAttachment.url,
					proxyUrl: durableAttachment.proxyUrl,
					contentType: durableAttachment.contentType,
					height: durableAttachment.height,
					width: durableAttachment.width,
				})),
			)
			.onConflictDoUpdate({
				target: schema.durableAttachment.ephemeralAttachmentId,
				set: {
					id: sql`excluded.${sql.identifier(schema.durableAttachment.id.name)}`,
					messageId: sql`excluded.${sql.identifier(schema.durableAttachment.messageId.name)}`,
					channelId: sql`excluded.${sql.identifier(schema.durableAttachment.channelId.name)}`,
					filename: sql`excluded.${sql.identifier(schema.durableAttachment.filename.name)}`,
					title: sql`excluded.${sql.identifier(schema.durableAttachment.title.name)}`,
					url: sql`excluded.${sql.identifier(schema.durableAttachment.url.name)}`,
					proxyUrl: sql`excluded.${sql.identifier(schema.durableAttachment.proxyUrl.name)}`,
					contentType: sql`excluded.${sql.identifier(schema.durableAttachment.contentType.name)}`,
					height: sql`excluded.${sql.identifier(schema.durableAttachment.height.name)}`,
					width: sql`excluded.${sql.identifier(schema.durableAttachment.width.name)}`,
				},
			});
		ok(rowCount !== null);
		span.setAttribute('spectro.database.affected_row_count', rowCount);
		if (rowCount !== uploads.length) return UnexpectedRowCountDatabaseError.throwNew(rowCount);
	});
}
