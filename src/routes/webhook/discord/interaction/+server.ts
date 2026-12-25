import assert, { strictEqual } from 'node:assert/strict';
import { Buffer } from 'node:buffer';

import { DISCORD_PUBLIC_KEY } from '$app/env/private';
import { verifyAsync } from '@noble/ed25519';
import { error } from '@sveltejs/kit';
import { parse } from 'valibot';

import { hasAllFlags } from '#lib/bits.ts';
import { UnreachableCodeError } from '#lib/server/assert.ts';
import { handleApproval } from '#lib/server/interactions/approval/index.ts';
import { handleConfess } from '#lib/server/interactions/confess/index.ts';
import { handleModalSubmit } from '#lib/server/interactions/confess/submit.ts';
import {
	resolveConfessionChannelId,
	resolveConfessionDestination,
} from '#lib/server/interactions/confession-context.ts';
import {
	UnexpectedApplicationCommandChatInputNameError,
	UnexpectedApplicationCommandMessageNameError,
	UnexpectedApplicationCommandTypeError,
} from '#lib/server/interactions/errors.ts';
import { handleHelp } from '#lib/server/interactions/help/index.ts';
import { handleInfo } from '#lib/server/interactions/info/index.ts';
import { handleLockdown } from '#lib/server/interactions/lockdown/index.ts';
import { handleReplyModal } from '#lib/server/interactions/reply/index.ts';
import { handleResend } from '#lib/server/interactions/resend/index.ts';
import { handleSetup } from '#lib/server/interactions/setup/index.ts';
import { handleThreadReplyModal } from '#lib/server/interactions/thread-reply/index.ts';
import { handleThread } from '#lib/server/interactions/thread/index.ts';
import {
	CHANNEL_ANNOUNCEMENT_THREAD,
	CHANNEL_DIRECT_MESSAGE,
	CHANNEL_GROUP_DIRECT_MESSAGE,
	CHANNEL_GUILD_ANNOUNCEMENT,
	CHANNEL_GUILD_CATEGORY,
	CHANNEL_GUILD_DIRECTORY,
	CHANNEL_GUILD_FORUM,
	CHANNEL_GUILD_MEDIA,
	CHANNEL_GUILD_STAGE_VOICE,
	CHANNEL_GUILD_TEXT,
	CHANNEL_GUILD_VOICE,
	CHANNEL_PRIVATE_THREAD,
	CHANNEL_PUBLIC_THREAD,
	type Channel,
} from '#lib/server/models/discord/channel.ts';
import {
	RESPONSE_CHANNEL_MESSAGE_WITH_SOURCE,
	RESPONSE_PONG,
} from '#lib/server/models/discord/interaction-response/base.ts';
import type { InteractionResponse } from '#lib/server/models/discord/interaction-response/index.ts';
import {
	COMMAND_CHAT_INPUT,
	COMMAND_MESSAGE,
	COMMAND_USER,
} from '#lib/server/models/discord/interaction/application-command/base.ts';
import {
	INTERACTION_APPLICATION_COMMAND,
	INTERACTION_MESSAGE_COMPONENT,
	INTERACTION_MODAL_SUBMIT,
	INTERACTION_PING,
} from '#lib/server/models/discord/interaction/base.ts';
import { Interaction } from '#lib/server/models/discord/interaction/index.ts';
import { COMPONENT_BUTTON } from '#lib/server/models/discord/message/component/base.ts';
import { MANAGE_CHANNELS, MANAGE_MESSAGES } from '#lib/server/models/discord/permission.ts';
import { Logger } from '#lib/server/telemetry/logger/index.ts';
import { Tracer } from '#lib/server/telemetry/tracer.ts';

const SERVICE_NAME = 'webhook.interaction';
const logger = Logger.byName(SERVICE_NAME);
const tracer = Tracer.byName(SERVICE_NAME);

function getModalChannelContext(
	channel: Pick<Channel, 'id' | 'name' | 'thread_metadata' | 'type'>,
) {
	switch (channel.type) {
		case CHANNEL_ANNOUNCEMENT_THREAD:
		case CHANNEL_PUBLIC_THREAD:
		case CHANNEL_PRIVATE_THREAD:
			assert(typeof channel.thread_metadata !== 'undefined');
			assert(typeof channel.name === 'string');
			return {
				channelId: channel.id,
				isLockedThread: channel.thread_metadata.locked,
				threadTitle: channel.name,
			};
		case CHANNEL_DIRECT_MESSAGE:
		case CHANNEL_GROUP_DIRECT_MESSAGE:
		case CHANNEL_GUILD_ANNOUNCEMENT:
		case CHANNEL_GUILD_CATEGORY:
		case CHANNEL_GUILD_DIRECTORY:
		case CHANNEL_GUILD_FORUM:
		case CHANNEL_GUILD_MEDIA:
		case CHANNEL_GUILD_STAGE_VOICE:
		case CHANNEL_GUILD_TEXT:
		case CHANNEL_GUILD_VOICE:
			return {
				channelId: channel.id,
				isLockedThread: null,
				threadTitle: null,
			};
	}
}

async function handleInteraction(
	origin: string,
	timestamp: Date,
	interaction: Interaction,
): Promise<InteractionResponse> {
	switch (interaction.type) {
		case INTERACTION_PING:
			return { type: RESPONSE_PONG };
		case INTERACTION_APPLICATION_COMMAND:
			switch (interaction.data.type) {
				case COMMAND_CHAT_INPUT:
					switch (interaction.data.name) {
						case 'confess':
							assert(typeof interaction.channel !== 'undefined');
							assert(typeof interaction.member?.user !== 'undefined');
							assert(typeof interaction.member.permissions !== 'undefined');
							return handleConfess(
								resolveConfessionDestination(interaction.channel),
								interaction.member.user.id,
								interaction.member.permissions,
							);
						case 'thread':
							assert(typeof interaction.channel !== 'undefined');
							assert(typeof interaction.member?.user !== 'undefined');
							assert(typeof interaction.member.permissions !== 'undefined');
							return handleThread(
								resolveConfessionDestination(interaction.channel),
								interaction.member.user.id,
								interaction.member.permissions,
							);
						case 'help':
							return {
								type: RESPONSE_CHANNEL_MESSAGE_WITH_SOURCE,
								data: handleHelp(origin, interaction.data.options ?? []),
							};
						case 'setup':
							assert(typeof interaction.data.resolved?.channels !== 'undefined');
							assert(typeof interaction.guild_id !== 'undefined');
							assert(typeof interaction.channel !== 'undefined');
							assert(typeof interaction.member?.user?.id !== 'undefined');
							assert(typeof interaction.member.permissions !== 'undefined');
							assert(hasAllFlags(interaction.member.permissions, MANAGE_CHANNELS));
							return await handleSetup({
								timestamp,
								applicationId: interaction.application_id,
								interactionToken: interaction.token,
								interactionId: interaction.id,
								resolvedChannels: interaction.data.resolved.channels,
								guildId: interaction.guild_id,
								channelId: interaction.channel.id,
								defaultTargetChannelId: resolveConfessionChannelId(
									interaction.channel,
								),
								moderatorId: interaction.member.user.id,
								options: interaction.data.options ?? [],
							});
						case 'lockdown':
							assert(typeof interaction.channel !== 'undefined');
							assert(typeof interaction.member?.user?.id !== 'undefined');
							assert(typeof interaction.member.permissions !== 'undefined');
							assert(hasAllFlags(interaction.member.permissions, MANAGE_CHANNELS));
							return await handleLockdown({
								timestamp,
								applicationId: interaction.application_id,
								interactionToken: interaction.token,
								interactionId: interaction.id,
								channelId: resolveConfessionChannelId(interaction.channel),
								moderatorId: interaction.member.user.id,
							});
						case 'resend':
							assert(typeof interaction.channel !== 'undefined');
							assert(typeof interaction.member?.user?.id !== 'undefined');
							assert(typeof interaction.member.permissions !== 'undefined');
							assert(hasAllFlags(interaction.member.permissions, MANAGE_MESSAGES));
							return await handleResend({
								timestamp,
								applicationId: interaction.application_id,
								interactionToken: interaction.token,
								interactionId: interaction.id,
								permissions: interaction.member.permissions,
								channelId: resolveConfessionChannelId(interaction.channel),
								moderatorId: interaction.member.user.id,
								options: interaction.data.options ?? [],
							});
						case 'info':
							return {
								type: RESPONSE_CHANNEL_MESSAGE_WITH_SOURCE,
								data: handleInfo(origin, interaction.data.options ?? []),
							};
						default:
							break;
					}
					return UnexpectedApplicationCommandChatInputNameError.throwNew(
						interaction.data.name,
					);
				case COMMAND_MESSAGE:
					switch (interaction.data.name) {
						case 'Reply Anonymously':
							assert(typeof interaction.channel !== 'undefined');
							assert(typeof interaction.member?.permissions !== 'undefined');
							assert(typeof interaction.data.resolved?.messages !== 'undefined');
							{
								const message =
									interaction.data.resolved.messages[interaction.data.target_id];
								assert(typeof message !== 'undefined');
								return handleReplyModal({
									destination: resolveConfessionDestination(interaction.channel),
									currentChannelId: interaction.channel.id,
									messageId: message.id,
									messageChannelId: message.channel_id,
									permissions: interaction.member.permissions,
								});
							}
						case 'Reply as Anonymous Thread':
							assert(typeof interaction.channel !== 'undefined');
							assert(typeof interaction.member?.permissions !== 'undefined');
							assert(typeof interaction.data.resolved?.messages !== 'undefined');
							{
								const message =
									interaction.data.resolved.messages[interaction.data.target_id];
								assert(typeof message !== 'undefined');
								return handleThreadReplyModal({
									destination: resolveConfessionDestination(interaction.channel),
									currentChannelId: interaction.channel.id,
									messageId: message.id,
									messageChannelId: message.channel_id,
									permissions: interaction.member.permissions,
								});
							}
						default:
							break;
					}
					return UnexpectedApplicationCommandMessageNameError.throwNew(
						interaction.data.name,
					);
				case COMMAND_USER:
					break;
			}
			return UnexpectedApplicationCommandTypeError.throwNew(interaction.data.type);
		case INTERACTION_MESSAGE_COMPONENT:
			assert(typeof interaction.message !== 'undefined');
			assert(typeof interaction.member?.user !== 'undefined');
			assert(typeof interaction.member.permissions !== 'undefined');
			strictEqual(interaction.data.component_type, COMPONENT_BUTTON);
			return await handleApproval({
				timestamp,
				applicationId: interaction.application_id,
				interactionToken: interaction.token,
				interactionId: interaction.id,
				customId: interaction.data.custom_id,
				userId: interaction.member.user.id,
				permissions: interaction.member.permissions,
			});
		case INTERACTION_MODAL_SUBMIT:
			assert(typeof interaction.member?.user !== 'undefined');
			assert(typeof interaction.member.permissions !== 'undefined');
			assert(typeof interaction.channel !== 'undefined');
			return await handleModalSubmit({
				timestamp,
				applicationId: interaction.application_id,
				interactionToken: interaction.token,
				interactionId: interaction.id,
				customId: interaction.data.custom_id,
				channel: getModalChannelContext(interaction.channel),
				authorId: interaction.member.user.id,
				permissions: interaction.member.permissions,
				components: interaction.data.components,
				resolvedAttachments: interaction.data.resolved?.attachments,
			});
	}
	return UnreachableCodeError.throwNew();
}

export async function POST({ request, url }) {
	const ed25519 = request.headers.get('X-Signature-Ed25519');
	if (ed25519 === null) {
		logger.error(
			'Missing Ed25519 signature header',
			'spectro.discord.interaction.signature_header_missing',
		);
		error(400);
	}

	const timestamp = request.headers.get('X-Signature-Timestamp');
	if (timestamp === null) {
		logger.error(
			'Missing timestamp header',
			'spectro.discord.interaction.timestamp_header_missing',
		);
		error(400);
	}

	const datetime = new Date(Number.parseInt(timestamp, 10) * 1000);

	const contentType = request.headers.get('Content-Type');
	if (contentType === null || contentType !== 'application/json') {
		logger.error(
			'Invalid content type header',
			'spectro.discord.interaction.content_type_invalid',
		);
		error(400);
	}

	const text = await request.text();
	// eslint-disable-next-line @typescript-eslint/restrict-plus-operands -- Type-aware lints cannot see the `.svelte-kit/` request types.
	const message = Buffer.from(timestamp + text);
	const signature = Buffer.from(ed25519, 'hex');

	if (await verifyAsync(signature, message, DISCORD_PUBLIC_KEY)) {
		const interaction = parse(Interaction, JSON.parse(text));
		const response = await tracer.asyncSpan('handle-interaction', async span => {
			span.setAttributes({
				'spectro.discord.interaction.type': interaction.type,
				'spectro.discord.interaction.id': interaction.id,
				'spectro.discord.application.id': interaction.application_id,
			});
			const handled = await handleInteraction(url.origin, datetime, interaction);
			span.setAttribute('spectro.discord.interaction.response.type', handled.type);
			return handled;
		});

		return Response.json(response);
	}

	logger.error('Invalid signature', 'spectro.discord.interaction.invalid_signature');
	error(401);
}
