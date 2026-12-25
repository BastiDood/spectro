import { NonRetriableError } from 'inngest';

import type { SerializedAttachment } from '#lib/server/inngest/functions/confession-payload.ts';
import { Logger } from '#lib/server/telemetry/logger/index.ts';

const SERVICE_NAME = 'inngest.process-confession-verdict.state';
const logger = Logger.byName(SERVICE_NAME);

export class MissingVerdictDispatchConfessionError extends NonRetriableError {
	override name = 'MissingVerdictDispatchConfessionError';
	readonly internalId: string;

	constructor(internalId: string) {
		super(`Confession ${internalId} was not found for dispatch.`);
		this.internalId = internalId;
	}

	static throwNew(internalId: string): never {
		const error = new MissingVerdictDispatchConfessionError(internalId);
		logger.error(
			error.message,
			'spectro.inngest.confession_verdict.dispatch_confession_missing.exception',
			{ attributes: { 'spectro.confession.internal.id': error.internalId }, error },
		);
		throw error;
	}
}

export class UnavailableApprovedThreadDestinationError extends NonRetriableError {
	override name = 'UnavailableApprovedThreadDestinationError';
	readonly confessionId: string;

	constructor(confessionId: string) {
		super(`Approved thread destination is unavailable for confession ${confessionId}.`);
		this.confessionId = confessionId;
	}

	static throwNew(confessionId: string): never {
		const error = new UnavailableApprovedThreadDestinationError(confessionId);
		logger.error(
			error.message,
			'spectro.inngest.confession_verdict.approved_thread_destination_unavailable.exception',
			{ attributes: { 'spectro.confession.id': error.confessionId }, error },
		);
		throw error;
	}
}

export abstract class ConfessionVerdictError extends Error {
	override name = 'ConfessionVerdictError';
}

export class DisabledChannelConfessError extends ConfessionVerdictError {
	override name = 'DisabledChannelConfessError';
	readonly disabledAt: string;

	constructor(disabledAt: Date) {
		const timestamp = Math.floor(disabledAt.valueOf() / 1000);
		super(`The confession channel has been temporarily disabled since <t:${timestamp}:R>.`);
		this.disabledAt = disabledAt.toISOString();
	}

	static throwNew(disabledAt: Date): never {
		const error = new DisabledChannelConfessError(disabledAt);
		logger.error(
			error.message,
			'spectro.inngest.confession_verdict.channel_disabled.exception',
			{
				attributes: {
					'spectro.channel.disabled_at': error.disabledAt,
				},
				error,
			},
		);
		throw error;
	}
}

export class AlreadyApprovedApprovalError extends ConfessionVerdictError {
	override name = 'AlreadyApprovedApprovalError';
	readonly approvedAt: string;

	constructor(approvedAt: Date) {
		const timestamp = Math.floor(approvedAt.valueOf() / 1000);
		super(`This confession has already been approved since <t:${timestamp}:R>.`);
		this.approvedAt = approvedAt.toISOString();
	}

	static throwNew(approvedAt: Date): never {
		const error = new AlreadyApprovedApprovalError(approvedAt);
		logger.error(
			error.message,
			'spectro.inngest.confession_verdict.already_approved.exception',
			{
				attributes: {
					'spectro.confession.approved_at': error.approvedAt,
				},
				error,
			},
		);
		throw error;
	}
}

export class MissingDurableAttachmentApprovalError extends ConfessionVerdictError {
	override name = 'MissingDurableAttachmentApprovalError';

	constructor() {
		super(
			'This legacy confession includes an attachment that is no longer available in the Discord CDN, so it cannot be approved.',
		);
	}

	static throwNew(): never {
		const error = new MissingDurableAttachmentApprovalError();
		logger.error(
			error.message,
			'spectro.inngest.confession_verdict.durable_attachment_missing.exception',
			{ error },
		);
		throw error;
	}
}

interface DurableAttachmentState {
	id: bigint;
	filename: string;
	contentType: string | null;
	url: string;
	proxyUrl: string;
	height: number | null;
	width: number | null;
}

interface AttachmentState {
	id: bigint;
	durable: DurableAttachmentState;
}

interface ApprovedThreadState {
	threadId: bigint;
}

interface PendingThreadState {
	id: bigint;
	title: string;
	parentMessageId: bigint | null;
	approved: ApprovedThreadState | null;
}

export interface ApprovedConfessionState {
	confessionId: bigint;
	channelId: bigint;
	authorId: bigint;
	content: string;
	createdAt: Date;
	approvedAt: Date;
	parentMessageId: bigint | null;
	channel: {
		guildId: bigint;
		label: string;
		color: string | null;
	};
	pendingThread: PendingThreadState | null;
	attachment: AttachmentState | null;
}

interface ConfessionVerdictDurableAttachmentState {
	id: bigint;
	filename: string;
	contentType: string | null;
	url: string;
	proxyUrl: string;
	height: number | null;
	width: number | null;
}

interface ConfessionVerdictThreadState {
	title: string;
	threadId: bigint | null;
}

export interface ConfessionVerdictConfessionState {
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
	thread: ConfessionVerdictThreadState | null;
	attachment: ConfessionVerdictDurableAttachmentState | null;
	missingAttachmentId: bigint | null;
}

export interface ConfessionVerdictLogConfession {
	confessionId: string;
	channelId: string;
	publishChannelId: string;
	authorId: string;
	content: string;
	createdAt: string;
	parentMessageId: string | null;
	pendingThreadTitle: string | null;
	channel: {
		guildId: string;
		label: string;
		color: string | null;
	};
	thread: {
		id: string;
		title: string;
	} | null;
	attachment: SerializedAttachment | null;
}

interface LoadedPendingThread {
	id: string;
	title: string;
	parentMessageId: string | null;
	approvedThreadId: string | null;
}

export interface LoadedApprovedConfession {
	confessionId: string;
	channelId: string;
	authorId: string;
	content: string;
	createdAt: string;
	parentMessageId: string | null;
	channel: {
		guildId: string;
		label: string;
		color: string | null;
	};
	pendingThread: LoadedPendingThread | null;
	attachment: SerializedAttachment | null;
}

export interface ApprovedConfession {
	confessionId: string;
	channelId: string;
	pendingChannelThreadId: string | null;
	publishChannelId: string;
	authorId: string;
	content: string;
	createdAt: string;
	parentMessageId: string | null;
	pendingThreadTitle: string | null;
	channel: {
		guildId: string;
		label: string;
		color: string | null;
	};
	thread: {
		id: string;
		title: string;
	} | null;
	attachment: SerializedAttachment | null;
}

export function serializeLoadedApprovedConfession({
	attachment: loadedAttachment,
	authorId,
	channel,
	channelId,
	confessionId,
	content,
	createdAt,
	parentMessageId,
	pendingThread,
}: ApprovedConfessionState): LoadedApprovedConfession {
	let attachment: SerializedAttachment | null = null;
	if (loadedAttachment !== null) {
		const { durable } = loadedAttachment;
		attachment = {
			id: durable.id.toString(),
			filename: durable.filename,
			contentType: durable.contentType,
			url: durable.url,
			proxyUrl: durable.proxyUrl,
			height: durable.height,
			width: durable.width,
		};
	}

	let loadedPendingThread: LoadedPendingThread | null = null;
	if (pendingThread !== null) {
		loadedPendingThread = {
			id: pendingThread.id.toString(),
			title: pendingThread.title,
			parentMessageId: pendingThread.parentMessageId?.toString() ?? null,
			approvedThreadId: pendingThread.approved?.threadId.toString() ?? null,
		};
	}

	return {
		confessionId: confessionId.toString(),
		channelId: channelId.toString(),
		authorId: authorId.toString(),
		content,
		createdAt: createdAt.toISOString(),
		parentMessageId: parentMessageId?.toString() ?? null,
		channel: {
			guildId: channel.guildId.toString(),
			label: channel.label,
			color: channel.color,
		},
		pendingThread: loadedPendingThread,
		attachment,
	};
}

export function serializeDeletedLogConfession(
	{
		attachment: verdictAttachment,
		authorId,
		channelId,
		color,
		confessionId,
		guildId,
		label,
		content,
		parentMessageId,
		thread: verdictThread,
	}: ConfessionVerdictConfessionState,
	createdAt: Date,
): ConfessionVerdictLogConfession {
	let publishChannelId = channelId.toString();
	let pendingThreadTitle: string | null = null;
	let thread: ConfessionVerdictLogConfession['thread'] = null;
	if (verdictThread !== null) {
		pendingThreadTitle = verdictThread.title;
		const { threadId } = verdictThread;
		if (threadId !== null) {
			publishChannelId = threadId.toString();
			thread = {
				id: publishChannelId,
				title: verdictThread.title,
			};
		}
	}

	let attachment: SerializedAttachment | null = null;
	if (verdictAttachment !== null) {
		attachment = {
			id: verdictAttachment.id.toString(),
			filename: verdictAttachment.filename,
			contentType: verdictAttachment.contentType,
			url: verdictAttachment.url,
			proxyUrl: verdictAttachment.proxyUrl,
			height: verdictAttachment.height,
			width: verdictAttachment.width,
		};
	}

	return {
		confessionId: confessionId.toString(),
		channelId: channelId.toString(),
		publishChannelId,
		authorId: authorId.toString(),
		content,
		createdAt: createdAt.toISOString(),
		parentMessageId: parentMessageId?.toString() ?? null,
		pendingThreadTitle,
		channel: {
			guildId: guildId.toString(),
			label,
			color,
		},
		thread,
		attachment,
	};
}
