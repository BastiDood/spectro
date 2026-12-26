import { NonRetriableError } from 'inngest';

import { AssertionError } from '#lib/server/assert.ts';
import { escapeMetadata } from '#lib/server/channel/label.ts';
import type { SerializedDurableAttachment } from '#lib/server/confession/attachment.ts';
import {
	type ConfessionRecord,
	type DurableAttachmentRecord,
	serializeAttachmentRecord,
	serializeThreadRecord,
} from '#lib/server/confession/record/index.ts';
import type { SerializedThread } from '#lib/server/confession/thread.ts';
import type { ConfessionVerdict } from '#lib/server/confession/verdict.ts';
import { Logger } from '#lib/server/telemetry/logger/index.ts';

import { findVerdictRefusal, type VerdictSubject, type VerdictRefusal } from './policy.ts';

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
		super('This confession cannot be approved because an attachment is missing.');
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

export interface ApprovedConfessionRecord extends Omit<ConfessionRecord, 'attachments'> {
	attachments: DurableAttachmentRecord[];
}

/** @throws {ConfessionVerdictError} If the verdict cannot apply. */
export function assertVerdictAllowed(
	confession: VerdictSubject,
	verdict: ConfessionVerdict,
	decidedAt: Date,
) {
	const refusal = findVerdictRefusal(confession, verdict, decidedAt);
	if (refusal !== null) throwVerdictRefusal(refusal);
}

/** @throws {ConfessionVerdictError} Always, to roll back the transaction. */
export function throwVerdictRefusal(refusal: VerdictRefusal): never {
	switch (refusal.type) {
		case 'attachment-missing':
			return MissingDurableAttachmentApprovalError.throwNew();
		case 'channel-disabled':
			return DisabledChannelConfessError.throwNew(refusal.disabledAt);
		case 'already-approved':
			return AlreadyApprovedApprovalError.throwNew(refusal.approvedAt);
	}
}

interface ThreadSubject extends Pick<
	ConfessionRecord,
	'channelId' | 'confessionId' | 'parentMessageId' | 'thread'
> {
	channel: Pick<ConfessionRecord['channel'], 'label'>;
}

interface PlannedThread {
	label: string;
	confessionId: string;
	channelId: string;
	parentMessageId: string | null;
	title: string;
}

/** Describes the thread that Discord must create before the approval, or returns `null`. */
export function planThread({
	channel: { label },
	channelId,
	confessionId,
	parentMessageId,
	thread,
}: ThreadSubject): PlannedThread | null {
	return thread?.threadId === null
		? {
				label,
				confessionId: confessionId.toString(),
				channelId: channelId.toString(),
				parentMessageId: parentMessageId?.toString() ?? null,
				title: thread.title,
			}
		: null;
}

export function describePendingApproval(
	{ label, confessionId }: Pick<PlannedThread, 'confessionId' | 'label'>,
	reason: string,
) {
	return `${escapeMetadata(label)} #${confessionId} is still pending because ${reason}. Please fix this, then approve it again.`;
}

export interface SerializedVerdictConfession {
	confessionId: string;
	channelId: string;
	publishChannelId: string;
	authorId: string;
	content: string;
	createdAt: string;
	parentMessageId: string | null;
	channel: {
		guildId: string;
		label: string;
		color: string | null;
	};
	thread: SerializedThread | null;
	attachments: SerializedDurableAttachment[];
}

/**
 * @throws {AssertionError} If the attachment has no durable copy.
 */
export function requireDurableAttachment({
	attachments,
	...confession
}: ConfessionRecord): ApprovedConfessionRecord {
	return {
		...confession,
		attachments: attachments.map(
			({ durable }) =>
				durable ??
				AssertionError.throwNew(
					'invalid approved confession row: confession attachment missing durable copy',
				),
		),
	};
}

/** @throws {UnavailableApprovedThreadDestinationError} If an approved confession still has no Discord thread. */
export function serializeApprovedConfession(confession: ApprovedConfessionRecord) {
	const { confessionId, thread } = confession;
	if (thread?.threadId === null) {
		UnavailableApprovedThreadDestinationError.throwNew(confessionId.toString());
	}

	return serializeVerdictConfession(confession);
}

/** The first attachment without a durable copy, or `null`. */
export function findLostAttachmentId({ attachments }: Pick<ConfessionRecord, 'attachments'>) {
	const missing = attachments.find(({ durable }) => durable === null);
	return missing?.id ?? null;
}

/** Prepares the log message of a deleted confession. A lost attachment is omitted. */
export function serializeDeletedLogConfession({ attachments, ...confession }: ConfessionRecord) {
	return serializeVerdictConfession({
		...confession,
		attachments: attachments.reduce<DurableAttachmentRecord[]>((result, { durable }) => {
			if (durable !== null) result.push(durable);

			return result;
		}, []),
	});
}

/** Serializes a confession that publishes to its thread, or to its channel if it has none. */
function serializeVerdictConfession({
	attachments,
	authorId,
	channel,
	channelId,
	confessionId,
	content,
	createdAt,
	parentMessageId,
	thread,
}: ApprovedConfessionRecord): SerializedVerdictConfession {
	const serializedChannelId = channelId.toString();
	const serializedThread = thread === null ? null : serializeThreadRecord(thread);

	return {
		confessionId: confessionId.toString(),
		channelId: serializedChannelId,
		publishChannelId: serializedThread?.threadId ?? serializedChannelId,
		authorId: authorId.toString(),
		content,
		createdAt: createdAt.toISOString(),
		parentMessageId: parentMessageId?.toString() ?? null,
		channel: {
			guildId: channel.guildId.toString(),
			label: channel.label,
			color: channel.color,
		},
		thread: serializedThread,
		attachments: attachments.map(file => serializeAttachmentRecord(file)),
	};
}
