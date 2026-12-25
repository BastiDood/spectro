import { NonRetriableError } from 'inngest';

import type {
	LogPayloadMode,
	SerializedAttachment,
} from '#lib/server/inngest/functions/confession-payload.ts';
import { Logger } from '#lib/server/telemetry/logger/index.ts';

import type {
	ConfessionSubmissionChannelRow,
	InsertableAttachment,
	PersistableDurableAttachment,
} from './query.ts';
import type { ConfessionSubmitEventData } from './schema.ts';

const SERVICE_NAME = 'inngest.process-confession-submission.state';
const logger = Logger.byName(SERVICE_NAME);

export class InvalidSubmissionChannelStateError extends NonRetriableError {
	override name = 'InvalidSubmissionChannelStateError';
	readonly channelId: string;

	constructor(channelId: string) {
		super(`Confession channel ${channelId} is invalid for creation.`);
		this.channelId = channelId;
	}

	static throwNew(channelId: string): never {
		const error = new InvalidSubmissionChannelStateError(channelId);
		logger.error(
			error.message,
			'spectro.inngest.confession_submission.channel_invalid.exception',
			{ attributes: { 'spectro.channel.id': error.channelId }, error },
		);
		throw error;
	}
}

export class InvalidUploadedAttachmentStateError extends NonRetriableError {
	override name = 'InvalidUploadedAttachmentStateError';
	readonly attachmentId: string;

	constructor(attachmentId: string) {
		super(`Uploaded attachment ${attachmentId} has an invalid URL.`);
		this.attachmentId = attachmentId;
	}

	static throwNew(attachmentId: string): never {
		const error = new InvalidUploadedAttachmentStateError(attachmentId);
		logger.error(
			error.message,
			'spectro.inngest.confession_submission.uploaded_attachment_invalid.exception',
			{ attributes: { 'spectro.attachment.id': error.attachmentId }, error },
		);
		throw error;
	}
}

export interface LoadedConfessionSubmissionChannel {
	guildId: bigint;
	logChannelId: bigint;
	disabledAt: Date | null;
	isApprovalRequired: boolean;
	label: string;
	color: string | null;
}

export interface SerializedConfessionForProcess {
	internalId: string;
	confessionId: string;
	channelId: string;
	pendingChannelThreadId: string | null;
	publishChannelId: string;
	authorId: string;
	content: string;
	createdAt: string;
	approvedAt: string | null;
	parentMessageId: string | null;
	pendingThreadTitle: string | null;
	channel: {
		guildId: string;
		label: string;
		color: string | null;
		logChannelId: string;
		isApprovalRequired: boolean;
	};
	thread: {
		id: string;
		title: string;
	} | null;
	attachment: SerializedAttachment | null;
}

export interface SerializedConfessionForDispatch {
	confessionId: string;
	channelId: string;
	pendingChannelThreadId: string | null;
	publishChannelId: string;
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

export interface FailedLogConfessionResult {
	logged: false;
	content: string;
	resetLogChannelId: string | null;
}

export interface LoggedConfessionWithoutAttachmentResult {
	logged: true;
	attachmentId: null;
	durableAttachment: null;
}

export interface LoggedConfessionWithAttachmentResult {
	logged: true;
	attachmentId: string;
	durableAttachment: PersistableDurableAttachment;
}

export type LoggedConfessionResult =
	| LoggedConfessionWithAttachmentResult
	| LoggedConfessionWithoutAttachmentResult;

export type LogConfessionResult = FailedLogConfessionResult | LoggedConfessionResult;

type RequestedAttachment = Pick<
	SerializedAttachment,
	'contentType' | 'filename' | 'id' | 'proxyUrl' | 'url'
>;

export function assertConfessionSubmissionChannel(
	channelId: string,
	submittedAt: Date,
	row?: ConfessionSubmissionChannelRow,
) {
	const channel = mapConfessionSubmissionChannel(submittedAt, row);
	return typeof channel === 'string'
		? InvalidSubmissionChannelStateError.throwNew(channelId)
		: channel;
}

/** Explains to the author why a submission cannot proceed, or returns `null` if it can. */
export function findSubmissionRefusal(
	data: ConfessionSubmitEventData,
	submittedAt: Date,
	row?: ConfessionSubmissionChannelRow,
) {
	const channel = mapConfessionSubmissionChannel(submittedAt, row);
	if (typeof channel === 'string') return channel;

	return data.mode === 'message' && data.threadId !== null && data.threadTitle === null
		? 'Spectro cannot submit confessions in this thread without a thread name.'
		: null;
}

export function mapConfessionSubmissionChannel(
	submittedAt: Date,
	row?: ConfessionSubmissionChannelRow,
): LoadedConfessionSubmissionChannel | string {
	if (typeof row === 'undefined') return 'This channel has not been set up for confessions yet.';

	if (row.disabledAt !== null && row.disabledAt <= submittedAt) {
		const timestamp = Math.floor(row.disabledAt.valueOf() / 1000);
		return `This channel has temporarily disabled confessions since <t:${timestamp}:R>.`;
	}

	return row.logChannelId === null
		? 'Spectro cannot submit confessions until the moderators have configured a confession log.'
		: { ...row, logChannelId: row.logChannelId };
}

interface SubmissionDestination {
	parentMessageId: bigint | null;
	newThreadTitle: string | null;
	existingThreadId: bigint | null;
	existingThreadTitle: string | null;
}

/** Decides whether a submission replies to a message, starts a thread, or joins an existing one. */
export function resolveSubmissionDestination(
	data: ConfessionSubmitEventData,
): SubmissionDestination {
	switch (data.mode) {
		case 'message': {
			const parentMessageId =
				data.parentMessageId === null ? null : BigInt(data.parentMessageId);
			return data.threadId === null
				? {
						parentMessageId,
						newThreadTitle: null,
						existingThreadId: null,
						existingThreadTitle: null,
					}
				: {
						parentMessageId,
						newThreadTitle: null,
						existingThreadId: BigInt(data.threadId),
						existingThreadTitle: data.threadTitle,
					};
		}
		case 'new-thread':
			return {
				parentMessageId: null,
				newThreadTitle: data.threadTitle,
				existingThreadId: null,
				existingThreadTitle: null,
			};
		case 'new-thread-reply':
			return {
				parentMessageId: BigInt(data.parentMessageId),
				newThreadTitle: data.threadTitle,
				existingThreadId: null,
				existingThreadTitle: null,
			};
	}
}

interface CreatedSubmissionThread {
	id: bigint;
	title: string;
	approved: { threadId: bigint } | null;
}

interface CreatedSubmission {
	createdAt: Date;
	channel: LoadedConfessionSubmissionChannel;
	parentMessageId: bigint | null;
	internalId: bigint;
	confessionId: bigint;
	pendingThread: CreatedSubmissionThread | null;
}

/** Combines the submitted data with the saved rows. A confession publishes to its thread once that exists. */
export function serializeCreatedConfession(
	{ authorId, channelId, content, attachment }: ConfessionSubmitEventData,
	{
		createdAt,
		channel,
		parentMessageId,
		internalId,
		confessionId,
		pendingThread,
	}: CreatedSubmission,
): SerializedConfessionForProcess {
	let publishChannelId = channelId;
	let pendingChannelThreadId: string | null = null;
	let pendingThreadTitle: string | null = null;
	let thread: SerializedConfessionForProcess['thread'] = null;
	if (pendingThread !== null) {
		const { id, title, approved } = pendingThread;
		pendingChannelThreadId = id.toString();
		pendingThreadTitle = title;
		if (approved !== null) {
			publishChannelId = approved.threadId.toString();
			thread = { id: publishChannelId, title };
		}
	}

	return {
		internalId: internalId.toString(),
		confessionId: confessionId.toString(),
		channelId,
		pendingChannelThreadId,
		publishChannelId,
		authorId,
		content,
		createdAt: createdAt.toISOString(),
		approvedAt: resolveApprovedAt(channel.isApprovalRequired, createdAt)?.toISOString() ?? null,
		parentMessageId: parentMessageId?.toString() ?? null,
		pendingThreadTitle,
		channel: {
			guildId: channel.guildId.toString(),
			label: channel.label,
			color: channel.color,
			logChannelId: channel.logChannelId.toString(),
			isApprovalRequired: channel.isApprovalRequired,
		},
		thread,
		attachment,
	};
}

/** Confessions are approved on submission unless a moderator must review them. */
export function resolveApprovedAt(isApprovalRequired: boolean, createdAt: Date) {
	return isApprovalRequired ? null : createdAt;
}

/** Confessions that await approval get their Discord thread only once a moderator approves them. */
export function needsDiscordThread({
	pendingChannelThreadId,
	thread,
	approvedAt,
}: Pick<SerializedConfessionForProcess, 'approvedAt' | 'pendingChannelThreadId' | 'thread'>) {
	return pendingChannelThreadId !== null && thread === null && approvedAt !== null;
}

export function moveToThread(
	confession: SerializedConfessionForProcess,
	thread: NonNullable<SerializedConfessionForProcess['thread']>,
): SerializedConfessionForProcess {
	return {
		...confession,
		publishChannelId: thread.id,
		pendingThreadTitle: thread.title,
		thread,
	};
}

export function getLogMode({
	internalId,
	channel: { isApprovalRequired },
}: Pick<SerializedConfessionForProcess, 'channel' | 'internalId'>): LogPayloadMode {
	return isApprovalRequired
		? { type: 'pending', internalId: BigInt(internalId) }
		: { type: 'published' };
}

/** Completes "Confession #1 has been …" when the log message fails. */
export function getLogFailureStatus(isApprovalRequired: boolean) {
	return isApprovalRequired ? 'submitted, but its publication is pending approval' : 'published';
}

export function serializeDurableAttachment({
	id,
	filename,
	contentType,
	url,
	proxyUrl,
	height,
	width,
}: PersistableDurableAttachment): SerializedAttachment {
	return {
		id,
		filename,
		contentType,
		url,
		proxyUrl,
		height,
		width,
	};
}

export function serializeRequestedAttachment(
	attachment: RequestedAttachment | null,
): InsertableAttachment | null {
	if (attachment === null) return null;

	const { id, filename, contentType, url, proxyUrl } = attachment;
	const insertable: InsertableAttachment = { id, filename, url, proxy_url: proxyUrl };
	if (contentType !== null) insertable.content_type = contentType;
	return insertable;
}

export function createPublicConfession(
	{
		confessionId,
		channelId,
		pendingChannelThreadId,
		publishChannelId,
		content,
		createdAt,
		parentMessageId,
		pendingThreadTitle,
		channel,
		thread,
	}: Pick<
		SerializedConfessionForProcess,
		| 'channel'
		| 'channelId'
		| 'confessionId'
		| 'content'
		| 'createdAt'
		| 'parentMessageId'
		| 'pendingChannelThreadId'
		| 'pendingThreadTitle'
		| 'publishChannelId'
		| 'thread'
	>,
	attachment: SerializedAttachment | null,
): SerializedConfessionForDispatch {
	return {
		confessionId,
		channelId,
		pendingChannelThreadId,
		publishChannelId,
		content,
		createdAt,
		parentMessageId,
		pendingThreadTitle,
		channel: {
			guildId: channel.guildId,
			label: channel.label,
			color: channel.color,
		},
		thread,
		attachment,
	};
}
