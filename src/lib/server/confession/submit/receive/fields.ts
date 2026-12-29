import { doesNotMatch, ok, strictEqual } from 'node:assert/strict';

import { hasAllFlags } from '#lib/bits.ts';
import type { ModalChannelContext } from '#lib/server/channel/destination.ts';
import { LINE_BREAK } from '#lib/server/channel/label.ts';
import type {
	ConfessionSubmitEventData,
	RequestedAttachmentData,
} from '#lib/server/confession/submit/event.ts';
import type { ConfessionSubmitMode, ModalState } from '#lib/server/confession/submit/modal-id.ts';
import { findThreadRefusal } from '#lib/server/confession/submit/thread-permission.ts';
import {
	UPLOAD_LIMIT_BYTES,
	type Attachment,
} from '#lib/server/models/discord/attachment/index.ts';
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
	[first, second, third, fourth, ...extra]: ModalComponents,
): ModalFields {
	strictEqual(extra.length, 0);

	let threadTitle: string | null = null;
	let content: string;
	let attachment: ModalComponents[number] | undefined;
	if (mode === 'message') {
		strictEqual(typeof fourth, 'undefined');
		content = readText(first, 'content');
		attachment = second;
		strictEqual(third?.type, COMPONENT_TEXT_DISPLAY);
	} else {
		threadTitle = readText(first, 'title');
		doesNotMatch(threadTitle, LINE_BREAK);
		content = readText(second, 'content');
		attachment = third;
		strictEqual(fourth?.type, COMPONENT_TEXT_DISPLAY);
	}

	ok(attachment?.type === COMPONENT_LABEL);
	strictEqual(attachment.component.type, COMPONENT_FILE_UPLOAD);
	strictEqual(attachment.component.custom_id, 'attachment');

	return { content, attachmentIds: attachment.component.values ?? [], threadTitle };
}

function readText(label: ModalComponents[number] | undefined, id: 'content' | 'title') {
	ok(label?.type === COMPONENT_LABEL);
	const { component } = label;
	strictEqual(component.type, COMPONENT_TEXT_INPUT);
	strictEqual(component.custom_id, id);
	ok(typeof component.value === 'string');
	return component.value;
}

/** Explains why the author cannot post to the destination, or returns `null` if they can. */
export function findPermissionRefusal(
	permissions: bigint,
	{ mode, threadId }: Pick<ModalState, 'mode' | 'threadId'>,
	isLockedThread: boolean | null,
) {
	if (mode !== 'message') return findThreadRefusal(permissions, mode);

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

export function resolveRequestedAttachments(
	ids: Snowflake[],
	resolved?: Record<string, Attachment>,
): RequestedAttachmentData[] | string {
	if (ids.length === 0) return [];

	const { size } = new Set(ids);
	if (ids.length > 10 || size !== ids.length) {
		return 'Choose up to 10 different files and try again.';
	}

	const files: RequestedAttachmentData[] = [];
	let total = 0;
	for (const id of ids) {
		const file = resolved?.[id];
		if (file?.id !== id) return 'An upload is missing. Attach your files again.';
		total += file.size;
		if (total >= UPLOAD_LIMIT_BYTES) {
			return 'Keep the combined file size under 20 MB. Remove a file and try again.';
		}

		files.push({
			id,
			filename: file.filename,
			title: file.title ?? file.filename,
			contentType: file.content_type ?? null,
			url: file.url,
			proxyUrl: file.proxy_url,
		});
	}

	return files;
}
type SubmissionAuthor = Pick<
	ConfessionSubmitEventData,
	'applicationId' | 'authorId' | 'interactionId' | 'interactionToken'
>;

interface SubmissionContent {
	content: string;
	attachments: RequestedAttachmentData[];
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
	fields: { content, attachments, threadTitle },
	current: { channelId: currentChannelId, threadTitle: currentThreadTitle },
}: SubmissionParts): ConfessionSubmitEventData {
	const common = { ...author, channelId, content, attachments };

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

			return { ...common, mode, threadTitle, parentMessageId };
	}
}
