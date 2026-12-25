import { formatApprovalId } from '#lib/server/confession/approval-id.ts';
import type { Embed, EmbedField, EmbedImage } from '#lib/server/models/discord/embed.ts';
import {
	ERROR_INVALID_FORM_BODY,
	ERROR_INVALID_WEBHOOK_TOKEN,
	ERROR_MAX_ACTIVE_THREADS_REACHED,
	ERROR_MISSING_ACCESS,
	ERROR_MISSING_PERMISSIONS,
	ERROR_THREAD_ALREADY_CREATED_FOR_MESSAGE,
	ERROR_THREAD_LOCKED,
	ERROR_UNKNOWN_CHANNEL,
	ERROR_UNKNOWN_WEBHOOK,
	type DiscordErrorCode,
} from '#lib/server/models/discord/errors.ts';
import {
	COMPONENT_ACTION_ROW,
	COMPONENT_BUTTON,
} from '#lib/server/models/discord/message/component/base.ts';
import {
	BUTTON_STYLE_DANGER,
	BUTTON_STYLE_SUCCESS,
} from '#lib/server/models/discord/message/component/button/base.ts';
import { SUPPRESS_NOTIFICATIONS } from '#lib/server/models/discord/message/flags.ts';
import type { CreateMessage } from '#lib/server/models/discord/message/index.ts';
import { REFERENCE_DEFAULT } from '#lib/server/models/discord/message/reference/base.ts';

const COLOR_SUCCESS = 0x2d_7d_46;
const COLOR_FAILURE = 0xed_42_45;
const COLOR_PENDING = 0xf7_95_1d;
const COLOR_REPLAY = 0x63_67_b5;

type Color =
	| typeof COLOR_SUCCESS
	| typeof COLOR_FAILURE
	| typeof COLOR_PENDING
	| typeof COLOR_REPLAY;

const APP_ICON_URL =
	'https://cdn.discordapp.com/app-icons/1310159012234264617/bd6113e80b99a55937748ad9bdfa364b.png?size=32';

export interface PendingLogPayload {
	type: 'pending';
	internalId: bigint;
}

export interface PublishedLogPayload {
	type: 'published';
}

export interface ResentLogPayload {
	type: 'resent';
	moderatorId: bigint;
	timestamp: Date;
}

export interface VerdictApprovedLogPayload {
	type: 'verdict-approved';
	moderatorId: bigint;
	timestamp: Date;
}

export interface VerdictDeletedLogPayload {
	type: 'verdict-deleted';
	moderatorId: bigint;
	timestamp: Date;
}

export type LogPayloadMode =
	| PendingLogPayload
	| PublishedLogPayload
	| ResentLogPayload
	| VerdictApprovedLogPayload
	| VerdictDeletedLogPayload;

export type ConfessionChannel = 'confession channel' | 'log channel';

interface ErrorMessageContext {
	label: string;
	confessionId: string;
	channel: ConfessionChannel;
	status: string;
}

export interface SerializedAttachment {
	id: string;
	filename: string;
	contentType: string | null;
	url: string;
	proxyUrl: string;
	height?: number | null;
	width?: number | null;
}

type DeserializableAttachment = Pick<
	SerializedAttachment,
	'contentType' | 'filename' | 'height' | 'id' | 'url' | 'width'
>;

interface ConfessionPayloadInputChannel {
	label: string;
	color: string | null;
}

interface ConfessionPayloadInput {
	confessionId: string;
	content: string;
	createdAt: string;
	parentMessageId: string | null;
	channel: ConfessionPayloadInputChannel;
	attachment: DeserializableAttachment | null;
}

interface LogPayloadInputChannel extends ConfessionPayloadInputChannel {
	guildId: string;
}

interface LogPayloadInput extends ConfessionPayloadInput {
	channelId: string;
	pendingThreadTitle: string | null;
	publishChannelId: string;
	authorId: string;
	channel: LogPayloadInputChannel;
	thread: {
		id: string;
		title: string;
	} | null;
}

/** Create a confession message payload for the public confession channel */
export function createConfessionPayload({
	attachment: serializedAttachment,
	channel,
	confessionId,
	content,
	createdAt,
	parentMessageId,
}: ConfessionPayloadInput) {
	const attachment = deserializeAttachment(serializedAttachment);

	const embed: Embed = {
		type: 'rich',
		title: `${channel.label} #${confessionId}`,
		description: content,
		timestamp: createdAt,
		footer: {
			text: "Admins can access Spectro's confession logs",
			icon_url: APP_ICON_URL,
		},
	};
	if (channel.color !== null) embed.color = Number.parseInt(channel.color, 2);
	if (attachment !== null) {
		if (attachment.contentType?.includes('image') === true) {
			embed.image = { url: attachment.url };
			if (typeof attachment.height === 'number') embed.image.height = attachment.height;
			if (typeof attachment.width === 'number') embed.image.width = attachment.width;
		} else {
			embed.fields = [{ name: 'Attachment', value: attachment.url, inline: true }];
		}
	}

	const params: CreateMessage = {
		allowed_mentions: { parse: ['users'] },
		embeds: [embed],
	};

	if (parentMessageId !== null) {
		params.message_reference = {
			type: REFERENCE_DEFAULT,
			message_id: parentMessageId,
			fail_if_not_exists: false,
		};
	}

	return params;
}

/** Create a log message payload for the moderator log channel */
export function createLogPayload(
	{
		attachment,
		authorId,
		thread,
		channelId,
		publishChannelId,
		parentMessageId,
		channel,
		pendingThreadTitle,
		createdAt,
		confessionId,
		content,
	}: LogPayloadInput,
	mode: LogPayloadMode,
	durableAttachmentUrl?: string,
) {
	const fields: EmbedField[] = [
		{ name: 'Authored by', value: `||<@${authorId}>||`, inline: true },
	];

	switch (mode.type) {
		case 'resent':
			fields.push({ name: 'Resent by', value: `<@${mode.moderatorId}>`, inline: true });
			break;
		case 'verdict-approved':
			fields.push({ name: 'Approved by', value: `<@${mode.moderatorId}>`, inline: true });
			break;
		case 'verdict-deleted':
			fields.push({ name: 'Deleted by', value: `<@${mode.moderatorId}>`, inline: true });
			break;
		case 'pending':
		case 'published':
			break;
	}

	if (thread !== null) {
		fields.push({ name: 'Parent Channel', value: `<#${channelId}>`, inline: true });
	}

	fields.push({ name: 'Thread Channel', value: `<#${publishChannelId}>`, inline: true });
	if (parentMessageId !== null) {
		fields.push({
			name: 'Reply To',
			value: `https://discord.com/channels/${channel.guildId}/${channelId}/${parentMessageId}`,
			inline: true,
		});
	}

	const threadTitle = thread?.title ?? pendingThreadTitle;
	if (threadTitle !== null) {
		fields.push({ name: 'Thread Title', value: threadTitle, inline: true });
	}

	const ephemeralAttachment = deserializeAttachment(attachment);
	let image: EmbedImage | null = null;
	if (
		ephemeralAttachment !== null &&
		typeof durableAttachmentUrl !== 'undefined' &&
		ephemeralAttachment.contentType?.startsWith('image/') === true
	) {
		image = { url: durableAttachmentUrl };
		if (typeof ephemeralAttachment.height === 'number') {
			image.height = ephemeralAttachment.height;
		}
		if (typeof ephemeralAttachment.width === 'number') image.width = ephemeralAttachment.width;
	}

	// Regular non-image attachments will be attached literally above the embed.
	// There is no need to duplicate the attachment reference here.

	let color: Color;
	switch (mode.type) {
		case 'pending':
			color = COLOR_PENDING;
			break;
		case 'resent':
			color = COLOR_REPLAY;
			break;
		case 'published':
		case 'verdict-approved':
			color = COLOR_SUCCESS;
			break;
		case 'verdict-deleted':
			color = COLOR_FAILURE;
			break;
	}

	let timestamp: string;
	switch (mode.type) {
		case 'resent':
		case 'verdict-approved':
		case 'verdict-deleted':
			timestamp = mode.timestamp.toISOString();
			break;
		case 'published':
		case 'pending':
			timestamp = createdAt;
			break;
	}

	const embed: Embed = {
		type: 'rich',
		title: `${channel.label} #${confessionId}`,
		color,
		timestamp,
		description: content,
		footer: { text: 'Spectro Logs', icon_url: APP_ICON_URL },
		fields,
	};
	if (image !== null) embed.image = image;

	const params: CreateMessage = {
		flags: SUPPRESS_NOTIFICATIONS,
		allowed_mentions: { parse: ['users'] },
		embeds: [embed],
	};

	switch (mode.type) {
		case 'pending':
			params.components = [
				{
					type: COMPONENT_ACTION_ROW,
					components: [
						{
							type: COMPONENT_BUTTON,
							style: BUTTON_STYLE_SUCCESS,
							label: 'Publish',
							emoji: { name: '✒️' },
							custom_id: formatApprovalId('approve', mode.internalId),
						},
						{
							type: COMPONENT_BUTTON,
							style: BUTTON_STYLE_DANGER,
							label: 'Delete',
							emoji: { name: '🗑️' },
							custom_id: formatApprovalId('delete', mode.internalId),
						},
					],
				},
			];
			break;
		case 'verdict-approved':
		case 'verdict-deleted':
			params.components = [];
			break;
		case 'published':
		case 'resent':
			break;
	}

	return params;
}

function deserializeAttachment(attachment: DeserializableAttachment | null) {
	if (attachment === null) return null;

	const { id, filename, contentType, url, height, width } = attachment;
	return { id: BigInt(id), filename, contentType, url, height, width };
}

export function getConfessionErrorMessage(
	code: DiscordErrorCode,
	{ label, confessionId, channel, status }: ErrorMessageContext,
) {
	switch (code) {
		case ERROR_UNKNOWN_CHANNEL:
			return `${label} #${confessionId} has been ${status}, but the ${channel} no longer exists.`;
		case ERROR_MISSING_ACCESS:
			return `${label} #${confessionId} has been ${status}, but Spectro cannot access the ${channel}.`;
		case ERROR_MISSING_PERMISSIONS:
			return `${label} #${confessionId} has been ${status}, but Spectro doesn't have permission to send messages in the ${channel}.`;
		case ERROR_INVALID_FORM_BODY:
		case ERROR_INVALID_WEBHOOK_TOKEN:
		case ERROR_MAX_ACTIVE_THREADS_REACHED:
		case ERROR_THREAD_ALREADY_CREATED_FOR_MESSAGE:
		case ERROR_THREAD_LOCKED:
		case ERROR_UNKNOWN_WEBHOOK:
			return `${label} #${confessionId} has been ${status}, but an unexpected error occurred. Please report this bug to the Spectro developers.`;
	}
}

export function getThreadCreationErrorMessage(
	code: DiscordErrorCode,
	{ label, confessionId }: Pick<ErrorMessageContext, 'label' | 'confessionId'>,
) {
	switch (code) {
		case ERROR_UNKNOWN_CHANNEL:
			return `${label} #${confessionId} has been submitted, but the channel for the Discord thread no longer exists.`;
		case ERROR_MISSING_ACCESS:
			return `${label} #${confessionId} has been submitted, but Spectro cannot access the channel to create a thread.`;
		case ERROR_MISSING_PERMISSIONS:
			return `${label} #${confessionId} has been submitted, but Spectro does not have permission to create the thread.`;
		case ERROR_THREAD_ALREADY_CREATED_FOR_MESSAGE:
			return `${label} #${confessionId} has been submitted, but Discord already has a thread for the selected message.`;
		case ERROR_THREAD_LOCKED:
			return `${label} #${confessionId} has been submitted, but Discord rejected the thread because it is locked.`;
		case ERROR_MAX_ACTIVE_THREADS_REACHED:
			return `${label} #${confessionId} has been submitted, but Discord has reached the maximum number of active threads for this server.`;
		case ERROR_INVALID_FORM_BODY:
		case ERROR_INVALID_WEBHOOK_TOKEN:
		case ERROR_UNKNOWN_WEBHOOK:
			return `${label} #${confessionId} has been submitted, but Spectro could not create the Discord thread. Please report this bug to the Spectro developers.`;
	}
}
