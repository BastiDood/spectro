import { combineFlags } from '#lib/bits.ts';
import { formatApprovalId } from '#lib/server/confession/approval-id.ts';
import { escapeMetadata } from '#lib/server/confession/label.ts';
import {
	COMPONENT_COLLAPSIBLE,
	COMPONENT_CONTAINER,
	COMPONENT_FILE,
	COMPONENT_MEDIA_GALLERY,
	COMPONENT_TEXT_DISPLAY,
	COMPONENT_ACTION_ROW,
	COMPONENT_BUTTON,
} from '#lib/server/models/discord/message/component/base.ts';
import {
	BUTTON_STYLE_DANGER,
	BUTTON_STYLE_SUCCESS,
} from '#lib/server/models/discord/message/component/button/base.ts';
import type {
	ContainerChildComponent,
	MessageComponentContainer,
	MediaGalleryItem,
	MessageComponentFile,
	CreateMessageComponentTextDisplay,
} from '#lib/server/models/discord/message/component/index.ts';
import {
	IS_COMPONENTS_V2,
	SUPPRESS_NOTIFICATIONS,
} from '#lib/server/models/discord/message/flags.ts';
import type { CreateMessage } from '#lib/server/models/discord/message/index.ts';
import { REFERENCE_DEFAULT } from '#lib/server/models/discord/message/reference/base.ts';

import { isGalleryMedia, type SerializedAttachment } from './attachment/model.ts';

const COLOR_SUCCESS = 0x2d_7d_46;
const COLOR_FAILURE = 0xed_42_45;
const COLOR_PENDING = 0xf7_95_1d;
const COLOR_REPLAY = 0x63_67_b5;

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

export interface SerializedThread {
	/** The title that the author submitted. */
	title: string;
	/** The Discord thread, or `null` until Spectro creates it. */
	threadId: string | null;
}

interface ConfessionPayloadInput {
	confessionId: string;
	content: string;
	createdAt: string;
	parentMessageId: string | null;
	channel: { label: string; color: string | null };
	attachments: SerializedAttachment[];
}

interface LogPayloadInput extends ConfessionPayloadInput {
	channelId: string;
	publishChannelId: string;
	authorId: string;
	channel: ConfessionPayloadInput['channel'] & { guildId: string };
	thread: SerializedThread | null;
}

export function createConfessionPayload({
	channel,
	confessionId,
	content,
	createdAt,
	parentMessageId,
	attachments,
}: ConfessionPayloadInput) {
	const components: ContainerChildComponent[] = [
		confessionHeader(channel.label, confessionId, [
			`Published ${timestamp(new Date(createdAt))}.`,
			'-# Admins can see who submitted this confession.',
		]),
		text(content),
	];
	appendAttachments(components, attachments, false);

	const container: MessageComponentContainer = { type: COMPONENT_CONTAINER, components };
	if (channel.color !== null) container.accent_color = Number.parseInt(channel.color, 2);

	const params: CreateMessage = {
		flags: IS_COMPONENTS_V2,
		allowed_mentions: { parse: [], replied_user: false },
		components: [container],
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

export function createLogPayload(
	{
		authorId,
		thread,
		channelId,
		publishChannelId,
		parentMessageId,
		channel,
		createdAt,
		confessionId,
		content,
		attachments,
	}: LogPayloadInput,
	mode: LogPayloadMode,
) {
	const { color, status, delivery } = describeMode(mode);
	const action = 'timestamp' in mode ? 'Submitted' : status;
	const metadata = [
		`- **Author:** ||<@${authorId}>||`,
		`- **Channel:** <#${publishChannelId}>`,
		`- **${action}:** ${timestamp(new Date(createdAt))}`,
	];
	if ('timestamp' in mode) {
		metadata.push(`- **${status}:** ${timestamp(mode.timestamp)} by <@${mode.moderatorId}>`);
	}

	if (thread?.threadId === null) {
		metadata.push(`- **Proposed Thread:** ${escapeMetadata(thread.title)}`);
	}

	if (parentMessageId !== null) {
		metadata.push(
			`- **Quote:** https://discord.com/channels/${channel.guildId}/${channelId}/${parentMessageId}`,
		);
	}

	const components: ContainerChildComponent[] = [
		confessionHeader(channel.label, confessionId, [metadata.join('\n')]),
		text(content),
	];
	appendAttachments(components, attachments, delivery === 'upload');
	if (mode.type === 'pending') {
		components.push({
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
		});
	}

	const result: CreateMessage = {
		flags: combineFlags(IS_COMPONENTS_V2, SUPPRESS_NOTIFICATIONS),
		allowed_mentions: { parse: [] },
		components: [{ type: COMPONENT_CONTAINER, accent_color: color, components }],
	};
	if (delivery === 'edit') {
		// Clear legacy embeds and retain every existing upload when editing the original review.
		result.embeds = [];
		if (attachments.length > 0) {
			result.attachments = attachments.map(({ id, filename }) => ({ id, filename }));
		}
	}

	return result;
}

function describeMode({ type }: LogPayloadMode) {
	switch (type) {
		case 'pending':
			return { color: COLOR_PENDING, status: 'Submitted', delivery: 'upload' };
		case 'published':
			return { color: COLOR_SUCCESS, status: 'Published', delivery: 'upload' };
		case 'resent':
			return {
				color: COLOR_REPLAY,
				status: 'Resent',
				delivery: 'resend',
			};
		case 'verdict-approved':
			return {
				color: COLOR_SUCCESS,
				status: 'Approved',
				delivery: 'edit',
			};
		case 'verdict-deleted':
			return {
				color: COLOR_FAILURE,
				status: 'Deleted',
				delivery: 'edit',
			};
	}
}

function confessionHeader(
	label: string,
	confessionId: string,
	blocks: string[],
): ContainerChildComponent {
	return {
		type: COMPONENT_COLLAPSIBLE,
		items: [
			{ label: `${label} #${confessionId}`, components: blocks.map(block => text(block)) },
		],
	};
}

function text(content: string): CreateMessageComponentTextDisplay {
	return { type: COMPONENT_TEXT_DISPLAY, content };
}

function appendAttachments(
	components: ContainerChildComponent[],
	attachments: SerializedAttachment[],
	uploadMedia: boolean,
) {
	const items: MediaGalleryItem[] = [];
	const files: MessageComponentFile[] = [];
	for (const attachment of attachments) {
		const reference = `attachment://${attachment.filename}`;
		const spoiler = attachment.filename.startsWith('SPOILER_');

		if (isGalleryMedia(attachment)) {
			items.push({ media: { url: uploadMedia ? reference : attachment.url }, spoiler });
		} else {
			files.push({ type: COMPONENT_FILE, file: { url: reference }, spoiler });
		}
	}

	if (items.length > 0) components.push({ type: COMPONENT_MEDIA_GALLERY, items });
	components.push(...files);
}

function timestamp(date: Date) {
	return `<t:${Math.floor(date.valueOf() / 1000)}:R>`;
}
