import { ok, strictEqual } from 'node:assert/strict';

import { DISCORD_PUBLIC_KEY } from '$app/env/private';
import { parse } from 'valibot';

import { hasAllFlags } from '#lib/bits.ts';
import { handleApproval } from '#lib/server/interactions/approval/index.ts';
import { handleConfess } from '#lib/server/interactions/confess/index.ts';
import { handleModalSubmit } from '#lib/server/interactions/confess/submit.ts';
import {
	resolveConfessionChannelId,
	resolveConfessionDestination,
	resolveModalChannel,
} from '#lib/server/interactions/confession-context.ts';
import { handleHelp } from '#lib/server/interactions/help/index.ts';
import { handleInfo } from '#lib/server/interactions/info/index.ts';
import { handleLockdown } from '#lib/server/interactions/lockdown/index.ts';
import { handleReplyModal } from '#lib/server/interactions/reply/index.ts';
import { handleResend } from '#lib/server/interactions/resend/index.ts';
import { handleSetup } from '#lib/server/interactions/setup/index.ts';
import { handleThreadReplyModal } from '#lib/server/interactions/thread-reply/index.ts';
import { handleThread } from '#lib/server/interactions/thread/index.ts';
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
import { verifyWebhookRequest } from '#lib/server/webhook/verify.ts';

import {
	UnexpectedApplicationCommandChatInputNameError,
	UnexpectedApplicationCommandMessageNameError,
	UnexpectedApplicationCommandTypeError,
} from './errors.ts';

const SERVICE_NAME = 'webhook.interaction';
const logger = Logger.byName(SERVICE_NAME);
const tracer = Tracer.byName(SERVICE_NAME);

export async function POST({ request, url }) {
	const { timestamp, payload } = await verifyWebhookRequest(
		{ logger, publicKey: DISCORD_PUBLIC_KEY, webhook: 'interaction' },
		request,
	);
	const interaction = parse(Interaction, payload);
	const response = await tracer.asyncSpan('handle-interaction', async span => {
		span.setAttributes({
			'spectro.discord.interaction.type': interaction.type,
			'spectro.discord.interaction.id': interaction.id,
			'spectro.discord.application.id': interaction.application_id,
		});
		const handled = await handleInteraction(url.origin, timestamp, interaction);
		span.setAttribute('spectro.discord.interaction.response.type', handled.type);
		return handled;
	});

	return Response.json(response);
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
							ok(typeof interaction.channel !== 'undefined');
							ok(typeof interaction.member?.user !== 'undefined');
							ok(typeof interaction.member.permissions !== 'undefined');
							return handleConfess(
								resolveConfessionDestination(interaction.channel),
								interaction.member.user.id,
								interaction.member.permissions,
							);
						case 'thread':
							ok(typeof interaction.channel !== 'undefined');
							ok(typeof interaction.member?.user !== 'undefined');
							ok(typeof interaction.member.permissions !== 'undefined');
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
							ok(typeof interaction.data.resolved?.channels !== 'undefined');
							ok(typeof interaction.guild_id !== 'undefined');
							ok(typeof interaction.channel !== 'undefined');
							ok(typeof interaction.member?.user?.id !== 'undefined');
							ok(typeof interaction.member.permissions !== 'undefined');
							ok(hasAllFlags(interaction.member.permissions, MANAGE_CHANNELS));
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
							ok(typeof interaction.channel !== 'undefined');
							ok(typeof interaction.member?.user?.id !== 'undefined');
							ok(typeof interaction.member.permissions !== 'undefined');
							ok(hasAllFlags(interaction.member.permissions, MANAGE_CHANNELS));
							return await handleLockdown({
								timestamp,
								applicationId: interaction.application_id,
								interactionToken: interaction.token,
								interactionId: interaction.id,
								channelId: resolveConfessionChannelId(interaction.channel),
								moderatorId: interaction.member.user.id,
							});
						case 'resend':
							ok(typeof interaction.channel !== 'undefined');
							ok(typeof interaction.member?.user?.id !== 'undefined');
							ok(typeof interaction.member.permissions !== 'undefined');
							ok(hasAllFlags(interaction.member.permissions, MANAGE_MESSAGES));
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
							ok(typeof interaction.channel !== 'undefined');
							ok(typeof interaction.member?.permissions !== 'undefined');
							ok(typeof interaction.data.resolved?.messages !== 'undefined');
							{
								const message =
									interaction.data.resolved.messages[interaction.data.target_id];
								ok(typeof message !== 'undefined');
								return handleReplyModal({
									destination: resolveConfessionDestination(interaction.channel),
									currentChannelId: interaction.channel.id,
									messageId: message.id,
									messageChannelId: message.channel_id,
									permissions: interaction.member.permissions,
								});
							}
						case 'Reply as Anonymous Thread':
							ok(typeof interaction.channel !== 'undefined');
							ok(typeof interaction.member?.permissions !== 'undefined');
							ok(typeof interaction.data.resolved?.messages !== 'undefined');
							{
								const message =
									interaction.data.resolved.messages[interaction.data.target_id];
								ok(typeof message !== 'undefined');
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
			ok(typeof interaction.message !== 'undefined');
			ok(typeof interaction.member?.user !== 'undefined');
			ok(typeof interaction.member.permissions !== 'undefined');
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
			ok(typeof interaction.member?.user !== 'undefined');
			ok(typeof interaction.member.permissions !== 'undefined');
			ok(typeof interaction.channel !== 'undefined');
			return await handleModalSubmit({
				timestamp,
				applicationId: interaction.application_id,
				interactionToken: interaction.token,
				interactionId: interaction.id,
				customId: interaction.data.custom_id,
				channel: resolveModalChannel(interaction.channel),
				authorId: interaction.member.user.id,
				permissions: interaction.member.permissions,
				components: interaction.data.components,
				resolvedAttachments: interaction.data.resolved?.attachments,
			});
	}
}
