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
