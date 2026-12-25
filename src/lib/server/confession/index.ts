import {
	COLOR_FAILURE,
	COLOR_PENDING,
	COLOR_REPLAY,
	COLOR_SUCCESS,
	APP_ICON_URL,
	type Color,
} from '#lib/server/constants.ts';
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
import { RESPONSE_MODAL } from '#lib/server/models/discord/interaction-response/base.ts';
import type { InteractionResponseModal } from '#lib/server/models/discord/interaction-response/modal/index.ts';
import {
	COMPONENT_ACTION_ROW,
	COMPONENT_BUTTON,
	COMPONENT_FILE_UPLOAD,
	COMPONENT_LABEL,
	COMPONENT_TEXT_DISPLAY,
	COMPONENT_TEXT_INPUT,
} from '#lib/server/models/discord/message/component/base.ts';
import {
	BUTTON_STYLE_DANGER,
	BUTTON_STYLE_SUCCESS,
} from '#lib/server/models/discord/message/component/button/base.ts';
import {
	TEXT_INPUT_LONG,
	TEXT_INPUT_SHORT,
} from '#lib/server/models/discord/message/component/text-input/index.ts';
import { SUPPRESS_NOTIFICATIONS } from '#lib/server/models/discord/message/flags.ts';
import type { CreateMessage } from '#lib/server/models/discord/message/index.ts';
import { REFERENCE_DEFAULT } from '#lib/server/models/discord/message/reference/base.ts';
import type { Snowflake } from '#lib/server/models/discord/snowflake.ts';

interface CreateConfessionModalOptions {
	channelId: Snowflake;
	threadId: Snowflake | null;
	parentMessageId: Snowflake | null;
}

export function createConfessionModal({
	channelId,
	threadId,
	parentMessageId,
}: CreateConfessionModalOptions): InteractionResponseModal {
	let title: string;
	let label: string;
	let description: string;
	let placeholder: string;

	if (parentMessageId === null) {
		title = 'Submit Confession';
		label = 'Confession';
		description = 'Your confession will be posted anonymously to the channel.';
		placeholder = 'What would you like to confess?';
	} else {
		title = 'Reply to a Message';
		label = 'Reply';
		description = 'Your reply will be posted anonymously in response to the selected message.';
		placeholder = 'What would you like to say?';
	}

	return {
		type: RESPONSE_MODAL,
		data: {
			custom_id: [
				'confess',
				'message',
				channelId,
				threadId ?? '',
				parentMessageId ?? '',
			].join(':'),
			title,
			components: [
				{
					type: COMPONENT_LABEL,
					label,
					description,
					component: {
						custom_id: 'content',
						type: COMPONENT_TEXT_INPUT,
						style: TEXT_INPUT_LONG,
						required: true,
						placeholder,
					},
				},
				{
					type: COMPONENT_LABEL,
					label: 'Attachment',
					description: 'Optional. Attach an image or file to your confession.',
					component: {
						custom_id: 'attachment',
						type: COMPONENT_FILE_UPLOAD,
						required: false,
					},
				},
				{
					type: COMPONENT_TEXT_DISPLAY,
					content:
						'-# For moderation purposes, server administrators can view the authors of all confessions.',
				},
			],
		},
	};
}

export function createThreadConfessionModal(channelId: Snowflake): InteractionResponseModal {
	return {
		type: RESPONSE_MODAL,
		data: {
			custom_id: ['confess', 'new-thread', channelId].join(':'),
			title: 'Create Anonymous Thread',
			components: [
				{
					type: COMPONENT_LABEL,
					label: 'Thread Title',
					description: 'This will be used as the Discord thread name.',
					component: {
						custom_id: 'title',
						type: COMPONENT_TEXT_INPUT,
						style: TEXT_INPUT_SHORT,
						required: true,
						placeholder: 'What should this thread be called?',
					},
				},
				{
					type: COMPONENT_LABEL,
					label: 'Confession',
					description: 'Your confession will start the anonymous thread.',
					component: {
						custom_id: 'content',
						type: COMPONENT_TEXT_INPUT,
						style: TEXT_INPUT_LONG,
						required: true,
						placeholder: 'What would you like to confess?',
					},
				},
				{
					type: COMPONENT_LABEL,
					label: 'Attachment',
					description: 'Optional. Attach an image or file to your confession.',
					component: {
						custom_id: 'attachment',
						type: COMPONENT_FILE_UPLOAD,
						required: false,
					},
				},
				{
					type: COMPONENT_TEXT_DISPLAY,
					content:
						'-# For moderation purposes, server administrators can view the authors of all confessions.',
				},
			],
		},
	};
}

export function createThreadReplyConfessionModal(
	channelId: Snowflake,
	parentMessageId: Snowflake,
): InteractionResponseModal {
	return {
		type: RESPONSE_MODAL,
		data: {
			custom_id: ['confess', 'new-thread-reply', channelId, '', parentMessageId].join(':'),
			title: 'Create Anonymous Reply Thread',
			components: [
				{
					type: COMPONENT_LABEL,
					label: 'Thread Title',
					description: 'This will be used as the Discord thread name.',
					component: {
						custom_id: 'title',
						type: COMPONENT_TEXT_INPUT,
						style: TEXT_INPUT_SHORT,
						required: true,
						placeholder: 'What should this thread be called?',
					},
				},
				{
					type: COMPONENT_LABEL,
					label: 'Reply',
					description:
						'Your reply will start an anonymous thread from the selected message.',
					component: {
						custom_id: 'content',
						type: COMPONENT_TEXT_INPUT,
						style: TEXT_INPUT_LONG,
						required: true,
						placeholder: 'What would you like to say?',
					},
				},
				{
					type: COMPONENT_LABEL,
					label: 'Attachment',
					description: 'Optional. Attach an image or file to your reply.',
					component: {
						custom_id: 'attachment',
						type: COMPONENT_FILE_UPLOAD,
						required: false,
					},
				},
				{
					type: COMPONENT_TEXT_DISPLAY,
					content:
						'-# For moderation purposes, server administrators can view the authors of all confessions.',
				},
			],
		},
	};
}

export type LogPayloadType =
	| 'pending'
	| 'published'
	| 'resent'
	| 'verdict-approved'
	| 'verdict-deleted';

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

function deserializeAttachment(attachment: DeserializableAttachment | null) {
	return attachment === null
		? null
		: {
				id: BigInt(attachment.id),
				filename: attachment.filename,
				content_type: attachment.contentType ?? void 0,
				url: attachment.url,
				height: attachment.height,
				width: attachment.width,
			};
}

/** Create a confession message payload for the public confession channel */
export function createConfessionPayload(
	confession: ConfessionPayloadInput,
	timestampOverride?: Date,
) {
	const attachment = deserializeAttachment(confession.attachment);

	let hex: number | undefined;
	if (confession.channel.color !== null) hex = Number.parseInt(confession.channel.color, 2);

	const embed: Embed = {
		type: 'rich',
		title: `${confession.channel.label} #${confession.confessionId}`,
		description: confession.content,
		timestamp: timestampOverride?.toISOString() ?? confession.createdAt,
		color: hex,
		footer: {
			text: "Admins can access Spectro's confession logs",
			icon_url: APP_ICON_URL,
		},
	};

	if (attachment !== null)
		if (attachment.content_type?.includes('image') === true) {
			embed.image = { url: attachment.url };
			if (typeof attachment.height === 'number') embed.image.height = attachment.height;
			if (typeof attachment.width === 'number') embed.image.width = attachment.width;
		} else {
			embed.fields = [{ name: 'Attachment', value: attachment.url, inline: true }];
		}

	const params: CreateMessage = {
		allowed_mentions: { parse: ['users'] },
		embeds: [embed],
	};

	if (confession.parentMessageId !== null)
		params.message_reference = {
			type: REFERENCE_DEFAULT,
			message_id: confession.parentMessageId,
			fail_if_not_exists: false,
		};

	return params;
}

/** Create a log message payload for the moderator log channel */
export function createLogPayload(
	confession: LogPayloadInput,
	mode: LogPayloadMode,
	durableAttachmentUrl?: string,
) {
	const ephemeralAttachment = deserializeAttachment(confession.attachment);

	const fields: EmbedField[] = [
		{ name: 'Authored by', value: `||<@${confession.authorId}>||`, inline: true },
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

	if (confession.thread !== null)
		fields.push({ name: 'Parent Channel', value: `<#${confession.channelId}>`, inline: true });

	fields.push({
		name: 'Thread Channel',
		value: `<#${confession.publishChannelId}>`,
		inline: true,
	});

	if (confession.parentMessageId !== null)
		fields.push({
			name: 'Reply To',
			value: `https://discord.com/channels/${confession.channel.guildId}/${confession.channelId}/${confession.parentMessageId}`,
			inline: true,
		});

	const threadTitle = confession.thread?.title ?? confession.pendingThreadTitle;
	if (threadTitle !== null)
		fields.push({ name: 'Thread Title', value: threadTitle, inline: true });

	let image: EmbedImage | undefined;
	if (
		ephemeralAttachment !== null &&
		typeof durableAttachmentUrl !== 'undefined' &&
		ephemeralAttachment.content_type?.startsWith('image/') === true
	) {
		image = { url: durableAttachmentUrl };
		if (typeof ephemeralAttachment.height === 'number')
			image.height = ephemeralAttachment.height;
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
			timestamp = new Date().toISOString();
			break;
		case 'verdict-approved':
		case 'verdict-deleted':
			timestamp = mode.timestamp.toISOString();
			break;
		case 'published':
		case 'pending':
			timestamp = confession.createdAt;
			break;
	}

	const params: CreateMessage = {
		flags: SUPPRESS_NOTIFICATIONS,
		allowed_mentions: { parse: ['users'] },
		embeds: [
			{
				type: 'rich',
				title: `${confession.channel.label} #${confession.confessionId}`,
				color,
				timestamp,
				description: confession.content,
				footer: { text: 'Spectro Logs', icon_url: APP_ICON_URL },
				fields,
				image,
			},
		],
	};

	switch (mode.type) {
		case 'pending': {
			const customId = mode.internalId.toString();
			params.components = [
				{
					type: COMPONENT_ACTION_ROW,
					components: [
						{
							type: COMPONENT_BUTTON,
							style: BUTTON_STYLE_SUCCESS,
							label: 'Publish',
							emoji: { name: '✒️' },
							custom_id: `publish:${customId}`,
						},
						{
							type: COMPONENT_BUTTON,
							style: BUTTON_STYLE_DANGER,
							label: 'Delete',
							emoji: { name: '🗑️' },
							custom_id: `delete:${customId}`,
						},
					],
				},
			];
			break;
		}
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
