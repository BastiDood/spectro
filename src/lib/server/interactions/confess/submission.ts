import { ok, strictEqual } from 'node:assert/strict';

import { hasAllFlags } from '#lib/bits.ts';
import { assertDefined, assertOptional } from '#lib/server/assert.ts';
import type {
	ConfessionSubmitEventData,
	ConfessionSubmitMode,
	RequestedAttachmentData,
} from '#lib/server/inngest/functions/process-confession-submission/schema.ts';
import type { ModalChannelContext } from '#lib/server/interactions/confession-context.ts';
import type { ModalState } from '#lib/server/interactions/modal-id.ts';
import type { Attachment } from '#lib/server/models/discord/attachment/index.ts';
import {
	COMPONENT_FILE_UPLOAD,
	COMPONENT_LABEL,
	COMPONENT_TEXT_DISPLAY,
	COMPONENT_TEXT_INPUT,
} from '#lib/server/models/discord/message/component/base.ts';
import type { ModalComponents } from '#lib/server/models/discord/message/component/modal/index.ts';
import {
	ATTACH_FILES,
	MANAGE_THREADS,
	SEND_MESSAGES,
	SEND_MESSAGES_IN_THREADS,
} from '#lib/server/models/discord/permission.ts';
import type { Snowflake } from '#lib/server/models/discord/snowflake.ts';

interface ModalFields {
	content: string;
	attachmentIds: Snowflake[];
	/** Only the modals for new threads ask for a title. */
	threadTitle: string | null;
}

export function parseModalFields(
	mode: ConfessionSubmitMode,
	components: ModalComponents,
): ModalFields {
	switch (mode) {
		case 'message': {
			const [content, attachment, disclaimer, ...rest] = components;
			strictEqual(rest.length, 0);
			return {
				...parseConfessionFields({
					content: assertDefined(content),
					attachment: assertDefined(attachment),
					disclaimer: assertDefined(disclaimer),
				}),
				threadTitle: null,
			};
		}
		case 'new-thread':
		case 'new-thread-reply': {
			const [title, content, attachment, disclaimer, ...rest] = components;
			strictEqual(rest.length, 0);
			const titleLabel = assertDefined(title);
			strictEqual(titleLabel.type, COMPONENT_LABEL);
			const { component } = titleLabel;
			strictEqual(component.type, COMPONENT_TEXT_INPUT);
			strictEqual(component.custom_id, 'title');
			ok(typeof component.value !== 'undefined');
			return {
				...parseConfessionFields({
					content: assertDefined(content),
					attachment: assertDefined(attachment),
					disclaimer: assertDefined(disclaimer),
				}),
				threadTitle: component.value,
			};
		}
	}
}

type ModalComponent = ModalComponents[number];

interface ConfessionComponents {
	content: ModalComponent;
	attachment: ModalComponent;
	disclaimer: ModalComponent;
}

function parseConfessionFields({ content, attachment, disclaimer }: ConfessionComponents) {
	strictEqual(disclaimer.type, COMPONENT_TEXT_DISPLAY);
	strictEqual(content.type, COMPONENT_LABEL);

	const { component: contentComponent } = content;
	strictEqual(contentComponent.type, COMPONENT_TEXT_INPUT);
	strictEqual(contentComponent.custom_id, 'content');
	ok(typeof contentComponent.value !== 'undefined');
	strictEqual(attachment.type, COMPONENT_LABEL);

	const { component: attachmentComponent } = attachment;
	strictEqual(attachmentComponent.type, COMPONENT_FILE_UPLOAD);
	strictEqual(attachmentComponent.custom_id, 'attachment');
	return { content: contentComponent.value, attachmentIds: attachmentComponent.values ?? [] };
}

/** Explains why the author cannot post to the destination, or returns `null` if they can. */
export function findPermissionRefusal(
	permissions: bigint,
	threadId: Snowflake | null,
	isLockedThread: boolean | null,
) {
	if (threadId === null) {
		return hasAllFlags(permissions, SEND_MESSAGES)
			? null
			: 'You do not have permission to send confessions in this channel.';
	}
	if (!hasAllFlags(permissions, SEND_MESSAGES_IN_THREADS)) {
		return 'You do not have permission to send confessions in this thread.';
	}
	if (isLockedThread === null) return 'Spectro cannot confirm whether this thread is available.';
	return isLockedThread && !hasAllFlags(permissions, MANAGE_THREADS)
		? 'You do not have permission to post anonymously in this locked thread.'
		: null;
}

/** Explains why the author cannot attach the uploaded file, or returns `null` if they can. */
export function findAttachmentRefusal(permissions: bigint, { length }: Snowflake[]) {
	return length === 0 || hasAllFlags(permissions, ATTACH_FILES)
		? null
		: 'You do not have permission to attach files in this channel.';
}

export function resolveRequestedAttachment(
	attachmentIds: Snowflake[],
	resolvedAttachments?: Record<string, Attachment>,
): RequestedAttachmentData | null {
	const attachmentId = assertOptional(attachmentIds);
	if (typeof attachmentId === 'undefined') return null;

	ok(typeof resolvedAttachments !== 'undefined');
	const attachment = resolvedAttachments[attachmentId];
	ok(typeof attachment !== 'undefined');
	return {
		id: attachment.id,
		filename: attachment.filename,
		contentType: attachment.content_type ?? null,
		url: attachment.url,
		proxyUrl: attachment.proxy_url,
	};
}

type SubmissionAuthor = Pick<
	ConfessionSubmitEventData,
	'applicationId' | 'authorId' | 'interactionId' | 'interactionToken'
>;

interface SubmissionContent {
	content: string;
	attachment: RequestedAttachmentData | null;
	threadTitle: string | null;
}

interface SubmissionParts {
	author: SubmissionAuthor;
	modal: ModalState;
	fields: SubmissionContent;
	/** The channel that the modal was submitted from. */
	current: Pick<ModalChannelContext, 'channelId' | 'threadTitle'>;
}

/** Combines the modal with the channel that it was submitted from. */
export function createSubmission({
	author,
	modal: { mode, channelId, threadId, parentMessageId },
	fields: { content, attachment, threadTitle },
	current: { channelId: currentChannelId, threadTitle: currentThreadTitle },
}: SubmissionParts): ConfessionSubmitEventData {
	const common = { ...author, channelId, content, attachment };

	switch (mode) {
		case 'message':
			if (threadId === null) {
				return { ...common, mode, threadId, threadTitle: null, parentMessageId };
			}

			ok(currentChannelId === threadId);
			ok(currentThreadTitle !== null);
			return { ...common, mode, threadId, threadTitle: currentThreadTitle, parentMessageId };
		case 'new-thread':
			ok(threadTitle !== null);
			return { ...common, mode, threadTitle };
		case 'new-thread-reply':
			ok(threadTitle !== null);
			ok(parentMessageId !== null);
			return { ...common, mode, threadTitle, parentMessageId };
	}
}
