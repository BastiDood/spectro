import { ok, strictEqual } from 'node:assert/strict';

import { DISCORD_PUBLIC_KEY } from '$app/env/private';
import { parse } from 'valibot';

import {
	recoverUnsupportedChannel,
	resolveConfessionChannelId,
	resolveConfessionDestination,
	resolveModalChannel,
} from '#lib/server/channel/destination.ts';
import { handleLockdown } from '#lib/server/channel/lockdown/receive/index.ts';
import { handleSetup, submitSetup } from '#lib/server/channel/setup/receive/index.ts';
import { handleApproval } from '#lib/server/confession/moderate/receive/index.ts';
import { handleResend } from '#lib/server/confession/resend/receive/index.ts';
import { handleConfess } from '#lib/server/confession/submit/open/confess.ts';
import { handleReplyModal } from '#lib/server/confession/submit/open/reply.ts';
import { handleThreadReplyModal } from '#lib/server/confession/submit/open/thread-reply.ts';
import { handleThread } from '#lib/server/confession/submit/open/thread.ts';
import { handleModalSubmit } from '#lib/server/confession/submit/receive/index.ts';
import { handleHelp } from '#lib/server/interactions/help/index.ts';
import { handleInfo } from '#lib/server/interactions/info/index.ts';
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

		const handled = await recoverUnsupportedChannel(
			async () => await handleInteraction(url.origin, timestamp, interaction),
		);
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
							ok(typeof interaction.guild_id !== 'undefined');
							ok(typeof interaction.channel !== 'undefined');
							ok(typeof interaction.member?.user?.id !== 'undefined');
							ok(typeof interaction.member.permissions !== 'undefined');
							return handleSetup({
								moderatorId: interaction.member.user.id,
								guildId: interaction.guild_id,
								options: interaction.data.options ?? [],
								resolvedChannels: interaction.data.resolved?.channels,
								permissions: interaction.member.permissions,
								channel: interaction.channel,
							});
						case 'lockdown':
							ok(typeof interaction.channel !== 'undefined');
							ok(typeof interaction.member?.user?.id !== 'undefined');
							ok(typeof interaction.member.permissions !== 'undefined');
							return await handleLockdown({
								timestamp,
								applicationId: interaction.application_id,
								interactionToken: interaction.token,
								interactionId: interaction.id,
								permissions: interaction.member.permissions,
								channelId: resolveConfessionChannelId(interaction.channel),
								moderatorId: interaction.member.user.id,
							});
						case 'resend':
							ok(typeof interaction.channel !== 'undefined');
							ok(typeof interaction.member?.user?.id !== 'undefined');
							ok(typeof interaction.member.permissions !== 'undefined');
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
			if (!interaction.data.custom_id.startsWith('setup:')) {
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

			ok(typeof interaction.guild_id !== 'undefined');
			ok(typeof interaction.data.resolved?.channels !== 'undefined');

			return await submitSetup({
				resolvedChannels: interaction.data.resolved.channels,
				timestamp,
				applicationId: interaction.application_id,
				interactionToken: interaction.token,
				interactionId: interaction.id,
				permissions: interaction.member.permissions,
				guildId: interaction.guild_id,
				channel: interaction.channel,
				moderatorId: interaction.member.user.id,
				customId: interaction.data.custom_id,
				components: interaction.data.components,
			});
	}
}
