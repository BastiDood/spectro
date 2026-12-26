import { ok, strictEqual } from 'node:assert/strict';

import type { Snowflake } from '#lib/server/models/discord/snowflake.ts';
import { Logger } from '#lib/server/telemetry/logger/index.ts';

const SERVICE_NAME = 'webhook.interaction.error';
const logger = Logger.byName(SERVICE_NAME);

export class UnknownModalModeError extends Error {
	override name = 'UnknownModalModeError';
	readonly mode: string;

	constructor(mode: string, options?: ErrorOptions) {
		super(`Unknown confession modal mode: ${mode}.`, options);
		this.mode = mode;
	}

	static throwNew(mode: string): never {
		const error = new UnknownModalModeError(mode);
		logger.error(error.message, 'spectro.discord.interaction.modal_mode.unknown.exception', {
			attributes: { 'spectro.confession.mode': error.mode },
			error,
		});
		throw error;
	}
}

interface MessageModalState {
	mode: 'message';
	channelId: Snowflake;
	threadId: Snowflake | null;
	parentMessageId: Snowflake | null;
}

interface NewThreadModal {
	mode: 'new-thread';
	channelId: Snowflake;
}

interface NewThreadReplyModal {
	mode: 'new-thread-reply';
	channelId: Snowflake;
	parentMessageId: Snowflake;
}

export type ConfessionModal = MessageModalState | NewThreadModal | NewThreadReplyModal;

/** Encodes where a confession goes, because Discord returns only the custom ID with a submitted modal. */
export function formatModalId(modal: ConfessionModal) {
	switch (modal.mode) {
		case 'message':
			return `confess:message:${modal.channelId}:${modal.threadId ?? ''}:${modal.parentMessageId ?? ''}`;
		case 'new-thread':
			return `confess:new-thread:${modal.channelId}`;
		case 'new-thread-reply':
			return `confess:new-thread-reply:${modal.channelId}::${modal.parentMessageId}`;
	}
}

interface NewThreadState extends NewThreadModal {
	threadId: null;
	parentMessageId: null;
}

interface ThreadReplyState extends NewThreadReplyModal {
	threadId: null;
}

export type ModalState = MessageModalState | NewThreadState | ThreadReplyState;
export type ConfessionSubmitMode = ConfessionModal['mode'];

export function parseModalId(customId: string): ModalState {
	const parts = customId.split(':');
	const [namespace, mode, channelId, threadId, parentMessageId, ...rest] = parts;
	strictEqual(rest.length, 0);
	strictEqual(namespace, 'confess');
	ok(typeof mode === 'string');
	ok(typeof channelId === 'string' && channelId.length > 0);

	switch (mode) {
		case 'message':
			ok(typeof threadId === 'string');
			ok(typeof parentMessageId === 'string');
			return {
				mode,
				channelId,
				threadId: threadId === '' ? null : threadId,
				parentMessageId: parentMessageId === '' ? null : parentMessageId,
			};
		case 'new-thread':
			strictEqual(parts.length, 3);
			return { mode, channelId, threadId: null, parentMessageId: null };
		case 'new-thread-reply':
			ok(typeof parentMessageId === 'string');
			strictEqual(threadId, '');
			ok(parentMessageId.length > 0);
			return { mode, channelId, threadId: null, parentMessageId };
		default:
			return UnknownModalModeError.throwNew(mode);
	}
}
