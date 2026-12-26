import type { SerializedDurableAttachment } from '#lib/server/confession/attachment.ts';
import { serializeThreadRecord } from '#lib/server/confession/record/index.ts';
import type { SerializedThread } from '#lib/server/confession/thread.ts';

import type { ConfessionSubmitEventData } from './event.ts';
import type { ConfessionSubmissionChannelRow, SubmissionThread } from './query.ts';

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
	publishChannelId: string;
	authorId: string;
	content: string;
	createdAt: string;
	approvedAt: string | null;
	parentMessageId: string | null;
	channel: {
		guildId: string;
		label: string;
		color: string | null;
		logChannelId: string;
	};
	thread: SerializedThread | null;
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
	thread: SubmissionThread | null;
}

/** Decides whether a submission replies to a message, starts a thread, or joins an existing one. */
export function resolveSubmissionDestination(
	data: ConfessionSubmitEventData,
): SubmissionDestination | string {
	switch (data.mode) {
		case 'message': {
			const { parentMessageId, threadId, threadTitle } = data;
			let thread: SubmissionThread | null = null;
			if (threadId !== null) {
				if (threadTitle === null) {
					return 'Spectro cannot submit confessions in this thread without a thread name.';
				}
				thread = { title: threadTitle, threadId: BigInt(threadId) };
			}

			return {
				parentMessageId: parentMessageId === null ? null : BigInt(parentMessageId),
				thread,
			};
		}
		case 'new-thread':
			return { parentMessageId: null, thread: { title: data.threadTitle, threadId: null } };
		case 'new-thread-reply':
			return {
				parentMessageId: BigInt(data.parentMessageId),
				thread: { title: data.threadTitle, threadId: null },
			};
	}
}

interface CreatedSubmission extends SubmissionDestination {
	createdAt: Date;
	channel: LoadedConfessionSubmissionChannel;
	internalId: bigint;
	confessionId: bigint;
}

/** Combines the submitted data with the saved rows. A confession publishes to its thread once that exists. */
export function serializeCreatedConfession(
	{ authorId, channelId, content }: ConfessionSubmitEventData,
	{ createdAt, channel, parentMessageId, thread, internalId, confessionId }: CreatedSubmission,
): SerializedConfessionForProcess {
	const timestamp = createdAt.toISOString();
	const serializedThread = thread === null ? null : serializeThreadRecord(thread);
	return {
		internalId: internalId.toString(),
		confessionId: confessionId.toString(),
		channelId,
		publishChannelId: serializedThread?.threadId ?? channelId,
		authorId,
		content,
		createdAt: timestamp,
		approvedAt: channel.isApprovalRequired ? null : timestamp,
		parentMessageId: parentMessageId?.toString() ?? null,
		channel: {
			guildId: channel.guildId.toString(),
			label: channel.label,
			color: channel.color,
			logChannelId: channel.logChannelId.toString(),
		},
		thread: serializedThread,
	};
}

/** Confessions are approved on submission unless a moderator must review them. */
export function resolveApprovedAt(isApprovalRequired: boolean, createdAt: Date) {
	return isApprovalRequired ? null : createdAt;
}

interface PlannedThread {
	channelId: string;
	parentMessageId: string | null;
	title: string;
}

/** Describes the thread that Discord must create before the confession is logged, or returns `null`. */
export function planSubmissionThread({
	channelId,
	parentMessageId,
	thread,
	approvedAt,
}: Pick<
	SerializedConfessionForProcess,
	'approvedAt' | 'channelId' | 'parentMessageId' | 'thread'
>): PlannedThread | null {
	// Confessions that await approval get their thread only once a moderator approves them.
	if (approvedAt === null) return null;

	return thread?.threadId === null ? { channelId, parentMessageId, title: thread.title } : null;
}

export function moveToThread(
	confession: SerializedConfessionForProcess,
	title: string,
	threadId: string,
): SerializedConfessionForProcess {
	return { ...confession, publishChannelId: threadId, thread: { title, threadId } };
}

export function describeDiscardedSubmission(reason: string) {
	return `Your confession was not submitted because ${reason}. Please ask a moderator to fix this, then submit it again.`;
}

export function createPublicConfession(
	{
		confessionId,
		publishChannelId,
		content,
		createdAt,
		parentMessageId,
		channel,
	}: SerializedConfessionForProcess,
	attachments: SerializedDurableAttachment[],
) {
	return {
		confessionId,
		publishChannelId,
		content,
		publishedAt: createdAt,
		parentMessageId,
		channel: { label: channel.label, color: channel.color },
		attachments,
	};
}
