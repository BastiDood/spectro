import { hasAllFlags } from '#lib/bits.ts';
import type {
	ConfessionChannelDestination,
	ConfessionThreadDestination,
	ConfessionVoiceDestination,
} from '#lib/server/interactions/confession-context.ts';
import { createConfessionModal } from '#lib/server/interactions/confession-modal.ts';
import { RESPONSE_CHANNEL_MESSAGE_WITH_SOURCE } from '#lib/server/models/discord/interaction-response/base.ts';
import type { InteractionResponseMessage } from '#lib/server/models/discord/interaction-response/message/index.ts';
import { EPHEMERAL } from '#lib/server/models/discord/message/flags.ts';
import {
	MANAGE_THREADS,
	SEND_MESSAGES,
	SEND_MESSAGES_IN_THREADS,
} from '#lib/server/models/discord/permission.ts';
import type { Snowflake } from '#lib/server/models/discord/snowflake.ts';
import { Logger } from '#lib/server/telemetry/logger/index.ts';
import { Tracer } from '#lib/server/telemetry/tracer.ts';

const SERVICE_NAME = 'webhook.interaction.reply-modal';
const logger = Logger.byName(SERVICE_NAME);
const tracer = Tracer.byName(SERVICE_NAME);

type ReplyModalDestination =
	| Pick<ConfessionChannelDestination, 'channelId' | 'type'>
	| Pick<ConfessionThreadDestination, 'channelId' | 'isLocked' | 'threadId' | 'type'>
	| Pick<ConfessionVoiceDestination, 'channelId' | 'type'>;

abstract class ReplyModalError extends Error {
	override name = 'ReplyError';
}

class ReplyChannelMismatchError extends ReplyModalError {
	override name = 'ReplyChannelMismatchError';
	readonly channelId: Snowflake;
	readonly targetChannelId: Snowflake;

	constructor(channelId: Snowflake, targetChannelId: Snowflake) {
		super(`Reply channel ${channelId} does not match target channel ${targetChannelId}.`);
		this.channelId = channelId;
		this.targetChannelId = targetChannelId;
	}

	static throwNew(channelId: Snowflake, targetChannelId: Snowflake): never {
		const error = new ReplyChannelMismatchError(channelId, targetChannelId);
		logger.error(
			error.message,
			'spectro.discord.interaction.reply_modal.channel_mismatch.exception',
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

type MissingReplyPermissionErrorType =
	| 'send-messages'
	| 'send-messages-in-threads'
	| 'manage-threads';

class MissingReplyPermissionError extends ReplyModalError {
	override name = 'MissingReplyPermissionError';
	readonly type: MissingReplyPermissionErrorType;

	constructor(type: MissingReplyPermissionErrorType, message: string) {
		super(`Permission failure ${type}: ${message}`);
		this.type = type;
	}

	static throwNew(type: MissingReplyPermissionErrorType, message: string): never {
		const error = new MissingReplyPermissionError(type, message);
		logger.error(
			error.message,
			'spectro.discord.interaction.reply_modal.permission_missing.exception',
			{ attributes: { 'spectro.discord.permission.type': error.type }, error },
		);
		throw error;
	}
}

interface ReplyModalRequest {
	destination: ReplyModalDestination;
	currentChannelId: Snowflake;
	messageId: Snowflake;
	messageChannelId: Snowflake;
	permissions: bigint;
}

export function handleReplyModal({
	destination,
	currentChannelId,
	messageId,
	messageChannelId,
	permissions,
}: ReplyModalRequest) {
	try {
		return renderReplyModal({
			destination,
			currentChannelId,
			messageId,
			messageChannelId,
			permissions,
		});
	} catch (error) {
		if (!(error instanceof ReplyModalError)) throw error;
		logger.warn(
			'Reply modal failure returned to the user',
			'spectro.discord.interaction.reply_modal.failure_recovered.exception',
			{ error },
		);
		return {
			type: RESPONSE_CHANNEL_MESSAGE_WITH_SOURCE,
			data: { flags: EPHEMERAL, content: error.message },
		} satisfies InteractionResponseMessage;
	}
}

/** @throws {ReplyChannelMismatchError} If the message is not in the current channel. */
function renderReplyModal({
	destination,
	currentChannelId,
	messageId,
	messageChannelId,
	permissions,
}: ReplyModalRequest) {
	return tracer.span('render-reply-modal', span => {
		span.setAttributes({
			'spectro.discord.channel.id': destination.channelId,
			'spectro.discord.message.id': messageId,
		});

		if (messageChannelId !== currentChannelId) {
			ReplyChannelMismatchError.throwNew(currentChannelId, messageChannelId);
		}

		switch (destination.type) {
			case 'channel':
			case 'voice':
				if (hasAllFlags(permissions, SEND_MESSAGES)) break;
				return MissingReplyPermissionError.throwNew(
					'send-messages',
					'You do not have permission to send anonymous replies in this channel.',
				);
			case 'thread':
				span.setAttribute('spectro.discord.thread.id', destination.threadId);
				if (!hasAllFlags(permissions, SEND_MESSAGES_IN_THREADS)) {
					MissingReplyPermissionError.throwNew(
						'send-messages-in-threads',
						'You do not have permission to send anonymous replies in this thread.',
					);
				}
				if (!destination.isLocked || hasAllFlags(permissions, MANAGE_THREADS)) break;
				MissingReplyPermissionError.throwNew(
					'manage-threads',
					'You do not have permission to reply anonymously in this locked thread.',
				);
		}

		return createConfessionModal({
			channelId: destination.channelId,
			threadId: destination.type === 'thread' ? destination.threadId : null,
			parentMessageId: messageId,
		});
	});
}
