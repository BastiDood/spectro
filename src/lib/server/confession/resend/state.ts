import { hasAllFlags } from '#lib/bits.ts';
import { escapeMetadata } from '#lib/server/channel/label.ts';
import type { SerializedDurableAttachment } from '#lib/server/confession/attachment.ts';
import {
	type ConfessionRecord,
	serializeAttachmentRecord,
	serializeThreadRecord,
} from '#lib/server/confession/record/index.ts';
import type { SerializedThread } from '#lib/server/confession/thread.ts';
import { ATTACH_FILES } from '#lib/server/models/discord/permission.ts';

export interface SerializedConfessionForResend {
	confessionId: string;
	channelId: string;
	publishChannelId: string;
	authorId: string;
	content: string;
	createdAt: string;
	publishedAt: string;
	parentMessageId: string | null;
	channel: {
		guildId: string;
		label: string;
		color: string | null;
		logChannelId: string;
	};
	thread: SerializedThread | null;
	attachments: SerializedDurableAttachment[];
}

interface ResendRequest {
	confessionId: bigint;
	/** The permissions of the moderator in the current channel. */
	permissions: bigint;
}

/** Prepares a confession for `/resend`, or explains to the moderator why it cannot be resent. */
export function createResendConfessionState(
	{ confessionId, permissions }: ResendRequest,
	confession?: ConfessionRecord,
): SerializedConfessionForResend | string {
	if (typeof confession === 'undefined') {
		return `Confession #${confessionId} does not exist in this channel.`;
	}

	if (confession.approvedAt === null) {
		return `Confession #${confessionId} has not yet been approved for publication in this channel.`;
	}

	const { channel } = confession;
	if (channel.logChannelId === null) {
		return 'You cannot resend confessions until a valid confession log channel has been configured.';
	}

	const channelId = confession.channelId.toString();
	let publishChannelId = channelId;
	let thread: SerializedThread | null = null;
	if (confession.thread !== null) {
		thread = serializeThreadRecord(confession.thread);
		if (thread.threadId === null) {
			return `Confession #${confessionId} is associated with a pending thread destination that is not publishable yet.`;
		}

		publishChannelId = thread.threadId;
	}

	if (confession.attachments.length > 0 && !hasAllFlags(permissions, ATTACH_FILES)) {
		return 'You do not have the permission to resend confessions with attachments in this channel.';
	}

	const attachments: SerializedDurableAttachment[] = [];
	for (const { durable } of confession.attachments) {
		if (durable === null) {
			return `I can’t resend Confession #${confessionId} because an attachment is missing.`;
		}

		attachments.push(serializeAttachmentRecord(durable));
	}

	return {
		confessionId: confession.confessionId.toString(),
		channelId,
		publishChannelId,
		authorId: confession.authorId.toString(),
		content: confession.content,
		createdAt: confession.createdAt.toISOString(),
		publishedAt: confession.approvedAt.toISOString(),
		parentMessageId: confession.parentMessageId?.toString() ?? null,
		channel: {
			guildId: channel.guildId.toString(),
			label: channel.label,
			color: channel.color,
			logChannelId: channel.logChannelId.toString(),
		},
		thread,
		attachments,
	};
}

export function describeFailedResend(
	{ channel: { label }, confessionId }: SerializedConfessionForResend,
	reason: string,
) {
	return `${escapeMetadata(label)} #${confessionId} was not resent because ${reason}.`;
}
