import { ok, strictEqual } from 'node:assert/strict';

import { hasAllFlags } from '#lib/bits.ts';
import { assertDefined, assertOptional } from '#lib/server/assert.ts';
import { inngest } from '#lib/server/inngest/client/index.ts';
import {
	ConfessionSubmitEvent,
	parseConfessionSubmitMode,
	type RequestedAttachmentData,
} from '#lib/server/inngest/functions/process-confession-submission/schema.ts';
import type { Attachment } from '#lib/server/models/discord/attachment/index.ts';
import {
	RESPONSE_CHANNEL_MESSAGE_WITH_SOURCE,
	RESPONSE_DEFERRED_CHANNEL_MESSAGE_WITH_SOURCE,
} from '#lib/server/models/discord/interaction-response/base.ts';
import type { InteractionResponse } from '#lib/server/models/discord/interaction-response/index.ts';
import {
	COMPONENT_FILE_UPLOAD,
	COMPONENT_LABEL,
	COMPONENT_TEXT_DISPLAY,
	COMPONENT_TEXT_INPUT,
} from '#lib/server/models/discord/message/component/base.ts';
import type { ModalComponents } from '#lib/server/models/discord/message/component/modal/index.ts';
import { EPHEMERAL } from '#lib/server/models/discord/message/flags.ts';
import {
	ATTACH_FILES,
	MANAGE_THREADS,
	SEND_MESSAGES,
	SEND_MESSAGES_IN_THREADS,
} from '#lib/server/models/discord/permission.ts';
import type { Snowflake } from '#lib/server/models/discord/snowflake.ts';
import { Tracer } from '#lib/server/telemetry/tracer.ts';

const SERVICE_NAME = 'webhook.interaction.confess-submit';
const tracer = Tracer.byName(SERVICE_NAME);

interface MessageModalState {
	mode: 'message';
	channelId: Snowflake;
	threadId: Snowflake | null;
	parentMessageId: Snowflake | null;
}

interface NewThreadModalState {
	mode: 'new-thread' | 'new-thread-reply';
	channelId: Snowflake;
	threadId: null;
	parentMessageId: Snowflake | null;
}

type ModalState = MessageModalState | NewThreadModalState;

interface ModalChannelContext {
	channelId: Snowflake;
	isLockedThread: boolean | null;
	threadTitle: string | null;
}

interface ModalSubmitRequest {
	timestamp: Date;
	applicationId: Snowflake;
	interactionToken: string;
	interactionId: Snowflake;
	customId: string;
	channel: ModalChannelContext;
	authorId: Snowflake;
	permissions: bigint;
	components: ModalComponents;
	resolvedAttachments: Record<string, Attachment> | undefined;
}

export async function handleModalSubmit({
	timestamp,
	applicationId,
	interactionToken,
	interactionId,
	customId,
	channel,
	authorId,
	permissions,
	components,
	resolvedAttachments,
}: ModalSubmitRequest) {
	return await tracer.asyncSpan('handle-confess-submit', async span => {
		const { channelId, mode, threadId, parentMessageId } = parseModalState(customId);
		span.setAttributes({
			'spectro.discord.channel.id': channelId,
			'spectro.author.id': authorId,
			'spectro.confession.mode': mode,
		});

		type ModalComponent = ModalComponents[number];
		let contentLabel: ModalComponent;
		let attachmentLabel: ModalComponent;
		let disclaimerDisplay: ModalComponent;
		let threadTitle: string | null = null;
		switch (mode) {
			case 'message': {
				const [content, attachment, disclaimer, ...rest] = components;
				strictEqual(rest.length, 0);
				contentLabel = assertDefined(content);
				attachmentLabel = assertDefined(attachment);
				disclaimerDisplay = assertDefined(disclaimer);
				break;
			}
			case 'new-thread':
			case 'new-thread-reply': {
				const [title, content, attachment, disclaimer, ...rest] = components;
				strictEqual(rest.length, 0);
				const titleLabel = assertDefined(title);
				strictEqual(titleLabel.type, COMPONENT_LABEL);
				const { component: titleComponent } = titleLabel;
				strictEqual(titleComponent.type, COMPONENT_TEXT_INPUT);
				strictEqual(titleComponent.custom_id, 'title');
				ok(typeof titleComponent.value !== 'undefined');
				threadTitle = titleComponent.value;
				contentLabel = assertDefined(content);
				attachmentLabel = assertDefined(attachment);
				disclaimerDisplay = assertDefined(disclaimer);
				break;
			}
		}

		strictEqual(disclaimerDisplay.type, COMPONENT_TEXT_DISPLAY);
		strictEqual(contentLabel.type, COMPONENT_LABEL);

		const { component: contentComponent } = contentLabel;
		strictEqual(contentComponent.type, COMPONENT_TEXT_INPUT);
		strictEqual(contentComponent.custom_id, 'content');
		ok(typeof contentComponent.value !== 'undefined');
		strictEqual(attachmentLabel.type, COMPONENT_LABEL);

		const { component: attachmentComponent } = attachmentLabel;
		strictEqual(attachmentComponent.type, COMPONENT_FILE_UPLOAD);
		strictEqual(attachmentComponent.custom_id, 'attachment');

		if (threadId === null) {
			if (!hasAllFlags(permissions, SEND_MESSAGES)) {
				return {
					type: RESPONSE_CHANNEL_MESSAGE_WITH_SOURCE,
					data: {
						flags: EPHEMERAL,
						content: 'You do not have permission to send confessions in this channel.',
					},
				} satisfies InteractionResponse;
			}
		} else {
			span.setAttribute('spectro.discord.thread.id', threadId);
			if (!hasAllFlags(permissions, SEND_MESSAGES_IN_THREADS)) {
				return {
					type: RESPONSE_CHANNEL_MESSAGE_WITH_SOURCE,
					data: {
						flags: EPHEMERAL,
						content: 'You do not have permission to send confessions in this thread.',
					},
				} satisfies InteractionResponse;
			}
			if (channel.isLockedThread === null) {
				return {
					type: RESPONSE_CHANNEL_MESSAGE_WITH_SOURCE,
					data: {
						flags: EPHEMERAL,
						content: 'Spectro cannot confirm whether this thread is available.',
					},
				} satisfies InteractionResponse;
			}
			if (channel.isLockedThread && !hasAllFlags(permissions, MANAGE_THREADS)) {
				return {
					type: RESPONSE_CHANNEL_MESSAGE_WITH_SOURCE,
					data: {
						flags: EPHEMERAL,
						content:
							'You do not have permission to post anonymously in this locked thread.',
					},
				} satisfies InteractionResponse;
			}
		}

		const attachmentId = assertOptional(attachmentComponent.values ?? []);
		let attachment: RequestedAttachmentData | null = null;
		if (typeof attachmentId !== 'undefined') {
			ok(hasAllFlags(permissions, ATTACH_FILES));
			ok(typeof resolvedAttachments !== 'undefined');
			const attachmentData = resolvedAttachments[attachmentId];
			ok(typeof attachmentData !== 'undefined');
			attachment = {
				id: attachmentData.id,
				filename: attachmentData.filename,
				contentType: attachmentData.content_type ?? null,
				url: attachmentData.url,
				proxyUrl: attachmentData.proxy_url,
			};
		}

		switch (mode) {
			case 'message':
				if (threadId !== null) {
					ok(channel.channelId === threadId);
					const { threadTitle: existingThreadTitle } = channel;
					ok(existingThreadTitle !== null);
					threadTitle = existingThreadTitle;
				}
				break;
			case 'new-thread':
			case 'new-thread-reply':
				break;
		}

		let ids: string[];
		switch (mode) {
			case 'message':
				({ ids } = await inngest.send(
					ConfessionSubmitEvent.create(
						{
							applicationId,
							interactionId,
							interactionToken,
							channelId,
							authorId,
							content: contentComponent.value,
							attachment,
							mode: 'message',
							threadId,
							threadTitle,
							parentMessageId,
						},
						{ id: interactionId, ts: timestamp.valueOf() },
					),
				));
				break;
			case 'new-thread':
				ok(threadTitle !== null);
				({ ids } = await inngest.send(
					ConfessionSubmitEvent.create(
						{
							applicationId,
							interactionId,
							interactionToken,
							channelId,
							authorId,
							content: contentComponent.value,
							attachment,
							mode: 'new-thread',
							threadTitle,
						},
						{ id: interactionId, ts: timestamp.valueOf() },
					),
				));
				break;
			case 'new-thread-reply':
				ok(threadTitle !== null);
				ok(parentMessageId !== null);
				({ ids } = await inngest.send(
					ConfessionSubmitEvent.create(
						{
							applicationId,
							interactionId,
							interactionToken,
							channelId,
							authorId,
							content: contentComponent.value,
							attachment,
							mode: 'new-thread-reply',
							threadTitle,
							parentMessageId,
						},
						{ id: interactionId, ts: timestamp.valueOf() },
					),
				));
				break;
		}

		span.setAttribute('spectro.inngest.event.ids', ids);
		return {
			type: RESPONSE_DEFERRED_CHANNEL_MESSAGE_WITH_SOURCE,
			data: { flags: EPHEMERAL },
		} satisfies InteractionResponse;
	});
}

function parseModalState(customId: string): ModalState {
	const [namespace, mode, channelId, threadId, parentMessageId, ...rest] = customId.split(':');
	strictEqual(namespace, 'confess');
	strictEqual(rest.length, 0);
	ok(typeof mode !== 'undefined');
	ok(typeof channelId !== 'undefined');
	const submitMode = parseConfessionSubmitMode(mode);
	switch (submitMode) {
		case 'message':
			return {
				mode: submitMode,
				channelId,
				threadId: typeof threadId === 'undefined' || threadId === '' ? null : threadId,
				parentMessageId:
					typeof parentMessageId === 'undefined' || parentMessageId === ''
						? null
						: parentMessageId,
			};
		case 'new-thread':
		case 'new-thread-reply':
			return {
				mode: submitMode,
				channelId,
				threadId: null,
				parentMessageId:
					typeof parentMessageId === 'undefined' || parentMessageId === ''
						? null
						: parentMessageId,
			};
		case null:
			throw new Error('unknown confession modal state');
	}
}
