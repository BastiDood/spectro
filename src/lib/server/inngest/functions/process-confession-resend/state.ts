import { hasAllFlags } from '#lib/bits.ts';
import type { SerializedAttachment } from '#lib/server/inngest/functions/confession-payload.ts';
import {
	type ConfessionRecord,
	serializeAttachmentRecord,
} from '#lib/server/inngest/functions/confession-record.ts';
import { ATTACH_FILES } from '#lib/server/models/discord/permission.ts';

export interface SerializedConfessionForResend {
	confessionId: string;
	channelId: string;
	pendingChannelThreadId: string | null;
	pendingThreadTitle: string | null;
	publishChannelId: string;
	authorId: string;
	content: string;
	createdAt: string;
	parentMessageId: string | null;
	channel: {
		guildId: string;
		label: string;
		color: string | null;
		logChannelId: string;
	};
	thread: {
		id: string;
		title: string;
	} | null;
	attachment: SerializedAttachment | null;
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
	let pendingChannelThreadId: string | null = null;
	let pendingThreadTitle: string | null = null;
	let thread: SerializedConfessionForResend['thread'] = null;
	if (confession.thread !== null) {
		const { id, title, approvedThreadId } = confession.thread;
		if (approvedThreadId === null) {
			return `Confession #${confessionId} is associated with a pending thread destination that is not publishable yet.`;
		}
		publishChannelId = approvedThreadId.toString();
		pendingChannelThreadId = id.toString();
		pendingThreadTitle = title;
		thread = { id: publishChannelId, title };
	}

	let attachment: SerializedAttachment | null = null;
	if (confession.attachment !== null) {
		const { durable } = confession.attachment;
		if (durable === null) {
			return `Confession #${confessionId} includes a legacy attachment that is no longer available in the Discord CDN, so it cannot be resent.`;
		}

		if (!hasAllFlags(permissions, ATTACH_FILES)) {
			return 'You do not have the permission to resend confessions with attachments in this channel.';
		}

		attachment = serializeAttachmentRecord(durable);
	}

	return {
		confessionId: confession.confessionId.toString(),
		channelId,
		pendingChannelThreadId,
		pendingThreadTitle,
		publishChannelId,
		authorId: confession.authorId.toString(),
		content: confession.content,
		createdAt: confession.createdAt.toISOString(),
		parentMessageId: confession.parentMessageId?.toString() ?? null,
		channel: {
			guildId: channel.guildId.toString(),
			label: channel.label,
			color: channel.color,
			logChannelId: channel.logChannelId.toString(),
		},
		thread,
		attachment,
	};
}

export function describeFailedResend(
	{ channel: { label }, confessionId }: SerializedConfessionForResend,
	reason: string,
) {
	return `${label} #${confessionId} was not resent because ${reason}.`;
}
