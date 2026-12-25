import { aliasedTable, eq } from 'drizzle-orm';

import { AssertionError, assertOptional, assertSingle } from '#lib/server/assert.ts';
import type { Interface, Transaction } from '#lib/server/database/index.ts';
import * as schema from '#lib/server/database/models/index.ts';
import { Tracer } from '#lib/server/telemetry/tracer.ts';

import type { ApprovedConfessionState, ConfessionVerdictConfessionState } from './state.ts';

const SERVICE_NAME = 'inngest.process-confession-verdict.query';
const tracer = Tracer.byName(SERVICE_NAME);

interface FlatConfessionVerdictConfessionRow {
	disabledAt: Date | null;
	label: string;
	color: string | null;
	guildId: bigint;
	channelId: bigint;
	authorId: bigint;
	approvedAt: Date | null;
	content: string;
	confessionId: bigint;
	parentMessageId: bigint | null;
	ephemeralAttachmentId: bigint | null;
	durableAttachmentId: bigint | null;
	attachmentFilename: string | null;
	attachmentContentType: string | null;
	attachmentUrl: string | null;
	attachmentProxyUrl: string | null;
	attachmentHeight: number | null;
	attachmentWidth: number | null;
	pendingChannelThreadId: bigint | null;
	requestedThreadTitle: string | null;
	threadPendingChannelThreadId: bigint | null;
	threadParentMessageId: bigint | null;
	approvedPendingChannelThreadId: bigint | null;
	approvedThreadTitle: string | null;
	approvedThreadId: bigint | null;
}

type ConfessionVerdictAttachmentRow = Pick<
	FlatConfessionVerdictConfessionRow,
	| 'attachmentContentType'
	| 'attachmentFilename'
	| 'attachmentHeight'
	| 'attachmentProxyUrl'
	| 'attachmentUrl'
	| 'attachmentWidth'
	| 'durableAttachmentId'
	| 'ephemeralAttachmentId'
>;

type ConfessionVerdictThreadRow = Pick<
	FlatConfessionVerdictConfessionRow,
	| 'approvedPendingChannelThreadId'
	| 'approvedThreadId'
	| 'approvedThreadTitle'
	| 'pendingChannelThreadId'
	| 'requestedThreadTitle'
	| 'threadParentMessageId'
	| 'threadPendingChannelThreadId'
>;

interface FlatApprovedConfessionRow {
	confessionId: bigint;
	channelId: bigint;
	authorId: bigint;
	pendingChannelThreadId: bigint | null;
	content: string;
	createdAt: Date;
	approvedAt: Date | null;
	parentMessageId: bigint | null;
	guildId: bigint;
	label: string;
	color: string | null;
	threadPendingChannelThreadId: bigint | null;
	requestedThreadTitle: string | null;
	approvedThreadTitle: string | null;
	threadParentMessageId: bigint | null;
	approvedPendingChannelThreadId: bigint | null;
	approvedThreadTitleConfessionInternalId: bigint | null;
	approvedThreadId: bigint | null;
	attachmentId: bigint | null;
	durableAttachmentId: bigint | null;
	durableAttachmentEphemeralId: bigint | null;
	durableAttachmentFilename: string | null;
	durableAttachmentContentType: string | null;
	durableAttachmentUrl: string | null;
	durableAttachmentProxyUrl: string | null;
	durableAttachmentHeight: number | null;
	durableAttachmentWidth: number | null;
}

type DurableAttachmentRow = Pick<
	FlatApprovedConfessionRow,
	| 'attachmentId'
	| 'durableAttachmentContentType'
	| 'durableAttachmentEphemeralId'
	| 'durableAttachmentFilename'
	| 'durableAttachmentHeight'
	| 'durableAttachmentId'
	| 'durableAttachmentProxyUrl'
	| 'durableAttachmentUrl'
	| 'durableAttachmentWidth'
>;

type AttachmentRow = DurableAttachmentRow;

type PendingThreadRow = Pick<
	FlatApprovedConfessionRow,
	| 'approvedPendingChannelThreadId'
	| 'approvedThreadId'
	| 'approvedThreadTitle'
	| 'approvedThreadTitleConfessionInternalId'
	| 'pendingChannelThreadId'
	| 'requestedThreadTitle'
	| 'threadParentMessageId'
	| 'threadPendingChannelThreadId'
>;

export async function loadVerdictConfession(tx: Transaction, internalId: bigint) {
	return await tracer.asyncSpan('load-verdict-confession', async span => {
		span.setAttribute('spectro.confession.internal.id', internalId.toString());

		const lockedConfession = aliasedTable(schema.confession, 'confession');
		const requestedTitle = aliasedTable(schema.pendingChannelThreadTitle, 'requested_title');
		const approvedTitle = aliasedTable(schema.pendingChannelThreadTitle, 'approved_title');
		const approvedThreadForPending = tx
			.select({
				approvedPendingChannelThreadId: approvedTitle.pendingChannelThreadId,
				approvedThreadTitle: approvedTitle.title,
				approvedThreadId: schema.approvedChannelThread.threadId,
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

		const row = assertSingle(
			await tx
				.select({
					disabledAt: schema.channel.disabledAt,
					label: schema.channel.label,
					color: schema.channel.color,
					guildId: schema.channel.guildId,
					channelId: lockedConfession.channelId,
					authorId: lockedConfession.authorId,
					approvedAt: lockedConfession.approvedAt,
					content: lockedConfession.content,
					confessionId: lockedConfession.confessionId,
					parentMessageId: lockedConfession.parentMessageId,
					ephemeralAttachmentId: schema.ephemeralAttachment.id,
					durableAttachmentId: schema.durableAttachment.id,
					attachmentFilename: schema.durableAttachment.filename,
					attachmentContentType: schema.durableAttachment.contentType,
					attachmentUrl: schema.durableAttachment.url,
					attachmentProxyUrl: schema.durableAttachment.proxyUrl,
					attachmentHeight: schema.durableAttachment.height,
					attachmentWidth: schema.durableAttachment.width,
					pendingChannelThreadId: requestedTitle.pendingChannelThreadId,
					requestedThreadTitle: requestedTitle.title,
					threadPendingChannelThreadId: schema.pendingChannelThread.id,
					threadParentMessageId: schema.pendingChannelThread.parentMessageId,
					approvedPendingChannelThreadId:
						approvedThreadForPending.approvedPendingChannelThreadId,
					approvedThreadTitle: approvedThreadForPending.approvedThreadTitle,
					approvedThreadId: approvedThreadForPending.approvedThreadId,
				})
				.from(lockedConfession)
				.innerJoin(schema.channel, eq(lockedConfession.channelId, schema.channel.id))
				.leftJoin(
					requestedTitle,
					eq(lockedConfession.internalId, requestedTitle.confessionInternalId),
				)
				.leftJoin(
					schema.pendingChannelThread,
					eq(requestedTitle.pendingChannelThreadId, schema.pendingChannelThread.id),
				)
				.leftJoin(
					approvedThreadForPending,
					eq(
						requestedTitle.pendingChannelThreadId,
						approvedThreadForPending.approvedPendingChannelThreadId,
					),
				)
				.leftJoin(
					schema.ephemeralAttachment,
					eq(
						lockedConfession.internalId,
						schema.ephemeralAttachment.confessionInternalId,
					),
				)
				.leftJoin(
					schema.durableAttachment,
					eq(
						schema.ephemeralAttachment.id,
						schema.durableAttachment.ephemeralAttachmentId,
					),
				)
				.where(eq(lockedConfession.internalId, internalId))
				.limit(1)
				.for('update', { of: lockedConfession }),
		);

		span.setAttributes({
			'spectro.confession.id': row.confessionId.toString(),
			'spectro.discord.channel.id': row.channelId.toString(),
			'spectro.confession.approved': row.approvedAt !== null,
			'spectro.confession.attachment.present': row.ephemeralAttachmentId !== null,
		});

		return createConfessionVerdictConfession(row);
	});
}

function createConfessionVerdictConfession(
	row: FlatConfessionVerdictConfessionRow,
): ConfessionVerdictConfessionState {
	const { attachment, missingAttachmentId } = createConfessionVerdictAttachment(row);

	return {
		disabledAt: row.disabledAt,
		label: row.label,
		color: row.color,
		guildId: row.guildId,
		channelId: row.channelId,
		authorId: row.authorId,
		approvedAt: row.approvedAt,
		content: row.content,
		confessionId: row.confessionId,
		parentMessageId: row.parentMessageId,
		thread: createConfessionVerdictThread(row),
		attachment,
		missingAttachmentId,
	};
}

function createConfessionVerdictAttachment({
	ephemeralAttachmentId,
	durableAttachmentId,
	attachmentFilename,
	attachmentContentType,
	attachmentUrl,
	attachmentProxyUrl,
	attachmentHeight,
	attachmentWidth,
}: ConfessionVerdictAttachmentRow) {
	if (ephemeralAttachmentId === null) {
		if (durableAttachmentId !== null) {
			AssertionError.throwNew('invalid confession verdict row: orphan durable attachment');
		}
		if (attachmentFilename !== null) {
			AssertionError.throwNew('invalid confession verdict row: orphan attachment filename');
		}
		if (attachmentContentType !== null) {
			AssertionError.throwNew(
				'invalid confession verdict row: orphan attachment content type',
			);
		}
		if (attachmentUrl !== null) {
			AssertionError.throwNew('invalid confession verdict row: orphan attachment url');
		}
		if (attachmentProxyUrl !== null) {
			AssertionError.throwNew('invalid confession verdict row: orphan attachment proxy url');
		}
		if (attachmentHeight !== null) {
			AssertionError.throwNew('invalid confession verdict row: orphan attachment height');
		}
		if (attachmentWidth !== null) {
			AssertionError.throwNew('invalid confession verdict row: orphan attachment width');
		}
		return {
			attachment: null,
			missingAttachmentId: null,
		};
	}

	if (durableAttachmentId === null) {
		if (attachmentFilename !== null) {
			AssertionError.throwNew('invalid confession verdict row: durable filename without id');
		}
		if (attachmentContentType !== null) {
			AssertionError.throwNew(
				'invalid confession verdict row: durable content type without id',
			);
		}
		if (attachmentUrl !== null) {
			AssertionError.throwNew('invalid confession verdict row: durable url without id');
		}
		if (attachmentProxyUrl !== null) {
			AssertionError.throwNew('invalid confession verdict row: durable proxy url without id');
		}
		if (attachmentHeight !== null) {
			AssertionError.throwNew('invalid confession verdict row: durable height without id');
		}
		if (attachmentWidth !== null) {
			AssertionError.throwNew('invalid confession verdict row: durable width without id');
		}
		return {
			attachment: null,
			missingAttachmentId: ephemeralAttachmentId,
		};
	}

	if (attachmentFilename === null) {
		AssertionError.throwNew(
			'invalid confession verdict row: durable attachment missing filename',
		);
	}
	if (attachmentUrl === null) {
		AssertionError.throwNew('invalid confession verdict row: durable attachment missing url');
	}
	if (attachmentProxyUrl === null) {
		AssertionError.throwNew(
			'invalid confession verdict row: durable attachment missing proxy url',
		);
	}

	return {
		attachment: {
			id: durableAttachmentId,
			filename: attachmentFilename,
			contentType: attachmentContentType,
			url: attachmentUrl,
			proxyUrl: attachmentProxyUrl,
			height: attachmentHeight,
			width: attachmentWidth,
		},
		missingAttachmentId: null,
	};
}

function createConfessionVerdictThread({
	pendingChannelThreadId,
	threadPendingChannelThreadId,
	threadParentMessageId,
	requestedThreadTitle,
	approvedPendingChannelThreadId,
	approvedThreadTitle,
	approvedThreadId,
}: ConfessionVerdictThreadRow) {
	if (pendingChannelThreadId === null) {
		if (threadPendingChannelThreadId !== null) {
			AssertionError.throwNew('invalid confession verdict row: orphan pending thread row');
		}
		if (threadParentMessageId !== null) {
			AssertionError.throwNew('invalid confession verdict row: orphan thread parent message');
		}
		if (requestedThreadTitle !== null) {
			AssertionError.throwNew(
				'invalid confession verdict row: orphan requested thread title',
			);
		}
		if (approvedPendingChannelThreadId !== null) {
			AssertionError.throwNew('invalid confession verdict row: orphan approved thread owner');
		}
		if (approvedThreadTitle !== null) {
			AssertionError.throwNew('invalid confession verdict row: orphan approved thread title');
		}
		if (approvedThreadId !== null) {
			AssertionError.throwNew('invalid confession verdict row: orphan approved thread id');
		}
		return null;
	}

	if (threadPendingChannelThreadId === null) {
		AssertionError.throwNew('invalid confession verdict row: pending thread row missing');
	}
	if (threadPendingChannelThreadId !== pendingChannelThreadId) {
		AssertionError.throwNew('invalid confession verdict row: pending thread id mismatch');
	}
	if (requestedThreadTitle === null) {
		AssertionError.throwNew('invalid confession verdict row: requested thread title missing');
	}

	if (approvedThreadId === null) {
		if (approvedPendingChannelThreadId !== null) {
			AssertionError.throwNew(
				'invalid confession verdict row: approved owner without thread id',
			);
		}
		if (approvedThreadTitle !== null) {
			AssertionError.throwNew(
				'invalid confession verdict row: approved title without thread id',
			);
		}
		return {
			title: requestedThreadTitle,
			threadId: null,
		};
	}

	if (approvedPendingChannelThreadId === null) {
		AssertionError.throwNew('invalid confession verdict row: approved thread owner missing');
	}
	if (approvedPendingChannelThreadId !== pendingChannelThreadId) {
		AssertionError.throwNew('invalid confession verdict row: approved thread owner mismatch');
	}
	if (approvedThreadTitle === null) {
		AssertionError.throwNew('invalid confession verdict row: approved thread title missing');
	}

	return {
		title: requestedThreadTitle,
		threadId: approvedThreadId,
	};
}

export async function loadApprovedConfession(db: Interface, internalId: bigint) {
	return await tracer.asyncSpan('load-approved-confession', async span => {
		span.setAttribute('spectro.confession.internal.id', internalId.toString());

		const requestedTitle = aliasedTable(schema.pendingChannelThreadTitle, 'requested_title');
		const approvedTitle = aliasedTable(schema.pendingChannelThreadTitle, 'approved_title');
		const approvedThreadForPending = db
			.select({
				approvedPendingChannelThreadId: approvedTitle.pendingChannelThreadId,
				approvedThreadTitle: approvedTitle.title,
				approvedThreadTitleConfessionInternalId:
					schema.approvedChannelThread.confessionInternalId,
				approvedThreadId: schema.approvedChannelThread.threadId,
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

		const row = assertOptional(
			await db
				.select({
					confessionId: schema.confession.confessionId,
					channelId: schema.confession.channelId,
					authorId: schema.confession.authorId,
					pendingChannelThreadId: requestedTitle.pendingChannelThreadId,
					content: schema.confession.content,
					createdAt: schema.confession.createdAt,
					approvedAt: schema.confession.approvedAt,
					parentMessageId: schema.confession.parentMessageId,
					guildId: schema.channel.guildId,
					label: schema.channel.label,
					color: schema.channel.color,
					threadPendingChannelThreadId: schema.pendingChannelThread.id,
					requestedThreadTitle: requestedTitle.title,
					threadParentMessageId: schema.pendingChannelThread.parentMessageId,
					approvedPendingChannelThreadId:
						approvedThreadForPending.approvedPendingChannelThreadId,
					approvedThreadTitle: approvedThreadForPending.approvedThreadTitle,
					approvedThreadTitleConfessionInternalId:
						approvedThreadForPending.approvedThreadTitleConfessionInternalId,
					approvedThreadId: approvedThreadForPending.approvedThreadId,
					attachmentId: schema.ephemeralAttachment.id,
					durableAttachmentId: schema.durableAttachment.id,
					durableAttachmentEphemeralId: schema.durableAttachment.ephemeralAttachmentId,
					durableAttachmentFilename: schema.durableAttachment.filename,
					durableAttachmentContentType: schema.durableAttachment.contentType,
					durableAttachmentUrl: schema.durableAttachment.url,
					durableAttachmentProxyUrl: schema.durableAttachment.proxyUrl,
					durableAttachmentHeight: schema.durableAttachment.height,
					durableAttachmentWidth: schema.durableAttachment.width,
				})
				.from(schema.confession)
				.innerJoin(schema.channel, eq(schema.confession.channelId, schema.channel.id))
				.leftJoin(
					requestedTitle,
					eq(schema.confession.internalId, requestedTitle.confessionInternalId),
				)
				.leftJoin(
					schema.pendingChannelThread,
					eq(requestedTitle.pendingChannelThreadId, schema.pendingChannelThread.id),
				)
				.leftJoin(
					approvedThreadForPending,
					eq(
						requestedTitle.pendingChannelThreadId,
						approvedThreadForPending.approvedPendingChannelThreadId,
					),
				)
				.leftJoin(
					schema.ephemeralAttachment,
					eq(
						schema.confession.internalId,
						schema.ephemeralAttachment.confessionInternalId,
					),
				)
				.leftJoin(
					schema.durableAttachment,
					eq(
						schema.ephemeralAttachment.id,
						schema.durableAttachment.ephemeralAttachmentId,
					),
				)
				.where(eq(schema.confession.internalId, internalId))
				.limit(1),
		);
		if (typeof row === 'undefined') {
			span.setAttribute('spectro.confession.found', false);
			return;
		}

		span.setAttributes({
			'spectro.confession.found': true,
			'spectro.confession.id': row.confessionId.toString(),
			'spectro.discord.channel.id': row.channelId.toString(),
		});

		return createApprovedConfession(row);
	});
}

function createApprovedConfession(row: FlatApprovedConfessionRow): ApprovedConfessionState {
	if (row.approvedAt === null) {
		AssertionError.throwNew('invalid approved confession row: confession not approved');
	}
	return {
		confessionId: row.confessionId,
		channelId: row.channelId,
		authorId: row.authorId,
		content: row.content,
		createdAt: row.createdAt,
		approvedAt: row.approvedAt,
		parentMessageId: row.parentMessageId,
		channel: {
			guildId: row.guildId,
			label: row.label,
			color: row.color,
		},
		pendingThread: createPendingThread(row),
		attachment: createAttachment(row),
	};
}

function createPendingThread({
	pendingChannelThreadId,
	threadPendingChannelThreadId,
	requestedThreadTitle,
	approvedThreadTitle,
	approvedThreadTitleConfessionInternalId,
	approvedPendingChannelThreadId,
	approvedThreadId,
	threadParentMessageId,
}: PendingThreadRow) {
	if (pendingChannelThreadId === null) {
		if (threadPendingChannelThreadId !== null) {
			AssertionError.throwNew('invalid approved confession row: orphan pending thread row');
		}
		if (requestedThreadTitle !== null) {
			AssertionError.throwNew(
				'invalid approved confession row: orphan requested thread title',
			);
		}
		if (approvedThreadTitle !== null) {
			AssertionError.throwNew(
				'invalid approved confession row: orphan approved thread title',
			);
		}
		if (approvedThreadTitleConfessionInternalId !== null) {
			AssertionError.throwNew('invalid approved confession row: orphan approved title owner');
		}
		if (approvedPendingChannelThreadId !== null) {
			AssertionError.throwNew(
				'invalid approved confession row: orphan approved thread owner',
			);
		}
		if (approvedThreadId !== null) {
			AssertionError.throwNew('invalid approved confession row: orphan approved thread row');
		}
		return null;
	}

	if (threadPendingChannelThreadId === null) {
		AssertionError.throwNew('invalid approved confession row: pending thread row missing');
	}
	if (threadPendingChannelThreadId !== pendingChannelThreadId) {
		AssertionError.throwNew('invalid approved confession row: pending thread id mismatch');
	}
	if (requestedThreadTitle === null) {
		AssertionError.throwNew('invalid approved confession row: requested thread title missing');
	}

	if (approvedThreadId === null) {
		if (approvedPendingChannelThreadId !== null) {
			AssertionError.throwNew(
				'invalid approved confession row: approved thread owner without thread id',
			);
		}
		if (approvedThreadTitleConfessionInternalId !== null) {
			AssertionError.throwNew(
				'invalid approved confession row: approved title without thread id',
			);
		}
		if (approvedThreadTitle !== null) {
			AssertionError.throwNew(
				'invalid approved confession row: approved title without thread id',
			);
		}
		return {
			id: pendingChannelThreadId,
			title: requestedThreadTitle,
			parentMessageId: threadParentMessageId,
			approved: null,
		};
	}

	if (approvedPendingChannelThreadId === null) {
		AssertionError.throwNew('invalid approved confession row: approved thread owner missing');
	}
	if (approvedPendingChannelThreadId !== pendingChannelThreadId) {
		AssertionError.throwNew('invalid approved confession row: approved thread owner mismatch');
	}
	if (approvedThreadTitleConfessionInternalId === null) {
		AssertionError.throwNew('invalid approved confession row: approved title owner missing');
	}
	if (approvedThreadTitle === null) {
		AssertionError.throwNew('invalid approved confession row: approved thread title missing');
	}
	return {
		id: pendingChannelThreadId,
		title: requestedThreadTitle,
		parentMessageId: threadParentMessageId,
		approved: {
			threadId: approvedThreadId,
		},
	};
}

function createAttachment(row: AttachmentRow) {
	if (row.attachmentId === null) return null;

	const durable = createDurableAttachment(row);
	if (durable === null) {
		AssertionError.throwNew(
			'invalid approved confession row: confession attachment missing durable copy',
		);
	}

	return {
		id: row.attachmentId,
		durable,
	};
}

function createDurableAttachment({
	durableAttachmentId,
	attachmentId,
	durableAttachmentEphemeralId,
	durableAttachmentFilename,
	durableAttachmentUrl,
	durableAttachmentProxyUrl,
	durableAttachmentContentType,
	durableAttachmentHeight,
	durableAttachmentWidth,
}: DurableAttachmentRow) {
	if (durableAttachmentId === null) return null;

	if (attachmentId === null) {
		AssertionError.throwNew(
			'invalid approved confession row: durable attachment missing ephemeral owner',
		);
	}
	if (durableAttachmentEphemeralId === null) {
		AssertionError.throwNew(
			'invalid approved confession row: durable attachment missing ephemeral id',
		);
	}
	if (durableAttachmentEphemeralId !== attachmentId) {
		AssertionError.throwNew(
			'invalid approved confession row: durable attachment owner mismatch',
		);
	}
	if (durableAttachmentFilename === null) {
		AssertionError.throwNew(
			'invalid approved confession row: durable attachment missing filename',
		);
	}
	if (durableAttachmentUrl === null) {
		AssertionError.throwNew('invalid approved confession row: durable attachment missing url');
	}
	if (durableAttachmentProxyUrl === null) {
		AssertionError.throwNew(
			'invalid approved confession row: durable attachment missing proxy url',
		);
	}

	return {
		id: durableAttachmentId,
		filename: durableAttachmentFilename,
		contentType: durableAttachmentContentType,
		url: durableAttachmentUrl,
		proxyUrl: durableAttachmentProxyUrl,
		height: durableAttachmentHeight,
		width: durableAttachmentWidth,
	};
}
