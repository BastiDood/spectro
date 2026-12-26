import { eventType } from 'inngest';
import { type InferOutput, literal, nullable, object, string, variant } from 'valibot';

export type RequestedAttachmentData = InferOutput<typeof RequestedAttachmentData>;
const RequestedAttachmentData = object({
	id: string(),
	filename: string(),
	contentType: nullable(string()),
	url: string(),
	proxyUrl: string(),
});

export type ConfessionSubmitMode = 'message' | 'new-thread' | 'new-thread-reply';

/** Narrows a raw mode string to a known {@linkcode ConfessionSubmitMode}, or `null` if it is not one. */
export function parseConfessionSubmitMode(mode: string) {
	switch (mode) {
		case 'message':
		case 'new-thread':
		case 'new-thread-reply':
			return mode;
		default:
			return null;
	}
}

const COMMON_ENTRIES = {
	applicationId: string(),
	interactionToken: string(),
	interactionId: string(),
	channelId: string(),
	authorId: string(),
	content: string(),
	attachment: nullable(RequestedAttachmentData),
};

const ConfessionMessageSubmitEventData = object({
	...COMMON_ENTRIES,
	mode: literal('message'),
	threadId: nullable(string()),
	threadTitle: nullable(string()),
	parentMessageId: nullable(string()),
});

const ConfessionNewThreadSubmitEventData = object({
	...COMMON_ENTRIES,
	mode: literal('new-thread'),
	threadTitle: string(),
});

const ConfessionNewThreadReplySubmitEventData = object({
	...COMMON_ENTRIES,
	mode: literal('new-thread-reply'),
	threadTitle: string(),
	parentMessageId: string(),
});

export type ConfessionSubmitEventData = InferOutput<typeof ConfessionSubmitEventData>;
const ConfessionSubmitEventData = variant('mode', [
	ConfessionMessageSubmitEventData,
	ConfessionNewThreadSubmitEventData,
	ConfessionNewThreadReplySubmitEventData,
]);

export const ConfessionSubmitEvent = eventType('discord/confession.submit', {
	version: '3.0.0',
	schema: ConfessionSubmitEventData,
});
