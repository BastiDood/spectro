import { hasAllFlags } from '#lib/bits.ts';
import type {
	ConfessionChannelDestination,
	ConfessionThreadDestination,
	ConfessionVoiceDestination,
} from '#lib/server/interactions/confession-context.ts';
import { RESPONSE_CHANNEL_MESSAGE_WITH_SOURCE } from '#lib/server/models/discord/interaction-response/base.ts';
import type { InteractionResponseMessage } from '#lib/server/models/discord/interaction-response/message/index.ts';
import { EPHEMERAL } from '#lib/server/models/discord/message/flags.ts';
import {
	CREATE_PUBLIC_THREADS,
	SEND_MESSAGES,
	SEND_MESSAGES_IN_THREADS,
} from '#lib/server/models/discord/permission.ts';
import type { Snowflake } from '#lib/server/models/discord/snowflake.ts';
import { Logger } from '#lib/server/telemetry/logger/index.ts';
import { Tracer } from '#lib/server/telemetry/tracer.ts';

import { createThreadReplyConfessionModal } from './modal.ts';

const SERVICE_NAME = 'webhook.interaction.thread-reply-modal';
const logger = Logger.byName(SERVICE_NAME);
const tracer = Tracer.byName(SERVICE_NAME);

type ThreadReplyModalDestination =
	| Pick<ConfessionChannelDestination, 'channelId' | 'type'>
	| Pick<ConfessionThreadDestination, 'channelId' | 'threadId' | 'type'>
	| Pick<ConfessionVoiceDestination, 'channelId' | 'type'>;

abstract class ThreadReplyModalError extends Error {
	override name = 'ThreadReplyError';
}

class ThreadReplyChannelMismatchError extends ThreadReplyModalError {
	override name = 'ThreadReplyChannelMismatchError';
	readonly channelId: Snowflake;
	readonly targetChannelId: Snowflake;

	constructor(channelId: Snowflake, targetChannelId: Snowflake) {
		super(
			`Thread reply channel ${channelId} does not match target channel ${targetChannelId}.`,
		);
		this.channelId = channelId;
		this.targetChannelId = targetChannelId;
	}

	static throwNew(channelId: Snowflake, targetChannelId: Snowflake): never {
		const error = new ThreadReplyChannelMismatchError(channelId, targetChannelId);
		logger.error(
			error.message,
			'spectro.discord.interaction.thread_reply_modal.channel_mismatch.exception',
			{
				attributes: {
					'spectro.discord.channel.id': error.channelId,
					'spectro.discord.target_channel.id': error.targetChannelId,
				},
				error,
			},
		);
		throw error;
	}
}

type MissingThreadReplyPermissionErrorType =
	| 'send-messages'
	| 'create-public-threads'
	| 'send-messages-in-threads';

class MissingThreadReplyPermissionError extends ThreadReplyModalError {
	override name = 'MissingThreadReplyPermissionError';
	readonly type: MissingThreadReplyPermissionErrorType;

	constructor(type: MissingThreadReplyPermissionErrorType, message: string) {
		super(`Permission failure ${type}: ${message}`);
		this.type = type;
	}

	static throwNew(type: MissingThreadReplyPermissionErrorType): never {
		let message: string;
		switch (type) {
			case 'send-messages':
				message = 'You do not have permission to send anonymous replies in this channel.';
				break;
			case 'create-public-threads':
				message = 'You do not have permission to create public threads in this channel.';
				break;
			case 'send-messages-in-threads':
				message = 'You do not have permission to send messages in threads.';
				break;
		}

		const error = new MissingThreadReplyPermissionError(type, message);
		logger.error(
			error.message,
			'spectro.discord.interaction.thread_reply_modal.permission_missing.exception',
			{ attributes: { 'spectro.discord.permission.type': error.type }, error },
		);
		throw error;
	}
}

class RecursiveThreadReplyError extends ThreadReplyModalError {
	override name = 'RecursiveThreadReplyError';

	constructor() {
		super('Use `/confess` to post anonymously inside this thread.');
	}

	static throwNew(): never {
		const error = new RecursiveThreadReplyError();
		logger.error(
			error.message,
			'spectro.discord.interaction.thread_reply_modal.recursive.exception',
			{ error },
		);
		throw error;
	}
}

interface ThreadReplyModalRequest {
	destination: ThreadReplyModalDestination;
	currentChannelId: Snowflake;
	messageId: Snowflake;
	messageChannelId: Snowflake;
	permissions: bigint;
}

export function handleThreadReplyModal({
	destination,
	currentChannelId,
	messageId,
	messageChannelId,
	permissions,
}: ThreadReplyModalRequest) {
	try {
		return renderThreadReplyModal({
			destination,
			currentChannelId,
			messageId,
			messageChannelId,
			permissions,
		});
	} catch (error) {
		if (!(error instanceof ThreadReplyModalError)) throw error;
		logger.warn(
			'Thread reply modal failure returned to the user',
			'spectro.discord.interaction.thread_reply_modal.failure_recovered.exception',
			{ error },
		);
		return {
			type: RESPONSE_CHANNEL_MESSAGE_WITH_SOURCE,
			data: { flags: EPHEMERAL, content: error.message },
		} satisfies InteractionResponseMessage;
	}
}

function renderThreadReplyModal({
	destination,
	currentChannelId,
	messageId,
	messageChannelId,
	permissions,
}: ThreadReplyModalRequest) {
	return tracer.span('render-thread-reply-modal', span => {
		span.setAttributes({
			'spectro.discord.channel.id': destination.channelId,
			'spectro.discord.message.id': messageId,
		});

		switch (destination.type) {
			case 'channel':
				break;
			case 'thread':
				span.setAttribute('spectro.discord.thread.id', destination.threadId);
				return RecursiveThreadReplyError.throwNew();
			case 'voice':
				return {
					type: RESPONSE_CHANNEL_MESSAGE_WITH_SOURCE,
					data: {
						flags: EPHEMERAL,
						content: 'Anonymous threads are not supported in voice channels.',
					},
				} satisfies InteractionResponseMessage;
		}

		if (messageChannelId !== currentChannelId) {
			ThreadReplyChannelMismatchError.throwNew(currentChannelId, messageChannelId);
		}

		if (!hasAllFlags(permissions, SEND_MESSAGES)) {
			MissingThreadReplyPermissionError.throwNew('send-messages');
		}
		if (!hasAllFlags(permissions, CREATE_PUBLIC_THREADS)) {
			MissingThreadReplyPermissionError.throwNew('create-public-threads');
		}
		if (!hasAllFlags(permissions, SEND_MESSAGES_IN_THREADS)) {
			MissingThreadReplyPermissionError.throwNew('send-messages-in-threads');
		}

		return createThreadReplyConfessionModal({
			channelId: destination.channelId,
			parentMessageId: messageId,
		});
	});
}
