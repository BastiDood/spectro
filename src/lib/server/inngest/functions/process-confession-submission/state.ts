import { NonRetriableError } from 'inngest';

import type { SerializedAttachment } from '#lib/server/confession/index.ts';
import type {
	InsertableAttachment,
	PersistableDurableAttachment,
} from '#lib/server/database/index.ts';
import { Logger } from '#lib/server/telemetry/logger/index.ts';

import type { ConfessionSubmissionChannelRow } from './query.ts';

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
	row: ConfessionSubmissionChannelRow,
	submittedAt: Date,
	channelId: string,
) {
	const channel = mapConfessionSubmissionChannel(row, submittedAt);
	return typeof channel === 'string'
		? InvalidSubmissionChannelStateError.throwNew(channelId)
		: channel;
}

export function mapConfessionSubmissionChannel(
	row: ConfessionSubmissionChannelRow,
	submittedAt: Date,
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
