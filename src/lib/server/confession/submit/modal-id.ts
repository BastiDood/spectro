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

interface NewThreadModalState {
	mode: 'new-thread' | 'new-thread-reply';
	channelId: Snowflake;
	threadId: null;
	parentMessageId: Snowflake | null;
}

export type ModalState = MessageModalState | NewThreadModalState;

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

export function parseModalId(customId: string): ModalState {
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
			return UnknownModalModeError.throwNew(mode);
	}
}

export type ConfessionSubmitMode = 'message' | 'new-thread' | 'new-thread-reply';

/** Narrows a raw mode string to a known {@linkcode ConfessionSubmitMode}, or `null` if it is not one. */
function parseConfessionSubmitMode(mode: string) {
	switch (mode) {
		case 'message':
		case 'new-thread':
		case 'new-thread-reply':
			return mode;
		default:
			return null;
	}
}
