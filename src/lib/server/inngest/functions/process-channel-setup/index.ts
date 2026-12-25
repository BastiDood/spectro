import { sql } from 'drizzle-orm';
import type { PgUpdateSetSource } from 'drizzle-orm/pg-core';
import { NonRetriableError } from 'inngest';

import { DiscordClient } from '#lib/server/api/discord.ts';
import { assertSingle } from '#lib/server/assert.ts';
import { db } from '#lib/server/database/index.ts';
import { channel, type NewChannel } from '#lib/server/database/models/index.ts';
import { inngest } from '#lib/server/inngest/client/index.ts';
import {
	ERROR_INVALID_FORM_BODY,
	ERROR_INVALID_WEBHOOK_TOKEN,
	ERROR_MAX_ACTIVE_THREADS_REACHED,
	ERROR_MISSING_ACCESS,
	ERROR_MISSING_PERMISSIONS,
	ERROR_THREAD_ALREADY_CREATED_FOR_MESSAGE,
	ERROR_THREAD_LOCKED,
	ERROR_UNKNOWN_CHANNEL,
	ERROR_UNKNOWN_WEBHOOK,
	DiscordError,
	parseDiscordErrorCode,
} from '#lib/server/models/discord/errors.ts';
import { Logger } from '#lib/server/telemetry/logger/index.ts';
import { Tracer } from '#lib/server/telemetry/tracer.ts';

import { ChannelSetupEvent } from './schema.ts';

const SERVICE_NAME = 'inngest.process-channel-setup';
const logger = Logger.byName(SERVICE_NAME);
const tracer = Tracer.byName(SERVICE_NAME);
const HEX_COLOR = /^[0-9a-f]{6}$/iu;

export const processChannelSetup = inngest.createFunction(
	{
		id: 'discord/interaction.process-channel-setup',
		name: 'Process Channel Setup',
		triggers: ChannelSetupEvent,
	},
	async ({ event, step }) => {
		await tracer.asyncSpan('process-channel-setup-function', async span => {
			const { data } = event;
			const { applicationId, interactionToken } = data;

			span.setAttributes({
				'spectro.inngest.event.id': event.id,
				'spectro.inngest.event.name': event.name,
				'spectro.inngest.event.timestamp': event.ts,
				'spectro.channel.id': data.channelId,
				'spectro.guild.id': data.guildId,
				'spectro.log.channel.id': data.logChannelId,
				'spectro.target.channel.id': data.targetChannelId,
			});

			const content = await step.run(
				{ id: 'process-setup', name: 'Process Setup' },
				async () => {
					const insert: NewChannel = {
						id: BigInt(data.targetChannelId),
						guildId: BigInt(data.guildId),
						logChannelId: BigInt(data.logChannelId),
						disabledAt: null,
					};

					const set: PgUpdateSetSource<typeof channel> = {
						logChannelId: sql`excluded.${sql.raw(channel.logChannelId.name)}`,
						disabledAt: sql`excluded.${sql.raw(channel.disabledAt.name)}`,
					};

					if (data.color !== null) {
						if (!HEX_COLOR.test(data.color)) {
							return `\`${data.color}\` is not a valid hex-encoded RGB value.`;
						}
						insert.color = Number.parseInt(data.color, 16)
							.toString(2)
							.padStart(24, '0');
						set.color = sql`excluded.${sql.raw(channel.color.name)}`;
					}

					if (data.label !== null) {
						insert.label = data.label;
						set.label = sql`excluded.${sql.raw(channel.label.name)}`;
					}

					if (data.isApprovalRequired !== null) {
						insert.isApprovalRequired = data.isApprovalRequired;
						set.isApprovalRequired = sql`excluded.${sql.raw(channel.isApprovalRequired.name)}`;
					}

					const { isApprovalRequired, label } = assertSingle(
						await db
							.insert(channel)
							.values(insert)
							.onConflictDoUpdate({ target: channel.id, set })
							.returning({
								label: channel.label,
								isApprovalRequired: channel.isApprovalRequired,
							}),
					);
					logger.info(
						'Confessions enabled',
						'spectro.inngest.channel_setup.confessions_enabled',
					);

					return isApprovalRequired
						? `Only approved confessions (labelled **${label}**) are now enabled for <#${data.targetChannelId}>.`
						: `Any confessions (labelled **${label}**) are now enabled for <#${data.targetChannelId}>.`;
				},
			);

			await step.run(
				{
					id: 'edit-original-interaction-response',
					name: 'Edit Original Interaction Response',
				},
				async () => {
					try {
						await DiscordClient.editOriginalInteractionResponse(
							applicationId,
							interactionToken,
							{
								content,
							},
						);
					} catch (error) {
						if (error instanceof DiscordError) {
							switch (parseDiscordErrorCode(error.code)) {
								case ERROR_UNKNOWN_WEBHOOK:
								case ERROR_INVALID_WEBHOOK_TOKEN: {
									const wrapped = new NonRetriableError(
										'discord rejected original interaction response edit',
										{ cause: error },
									);
									logger.error(
										'Discord rejected original interaction response edit',
										'spectro.inngest.channel_setup.interaction_response.exception',
										{
											attributes: {
												'spectro.discord.error.code': error.code,
											},
											error: wrapped,
										},
									);
									throw wrapped;
								}
								case ERROR_INVALID_FORM_BODY:
								case ERROR_MAX_ACTIVE_THREADS_REACHED:
								case ERROR_MISSING_ACCESS:
								case ERROR_MISSING_PERMISSIONS:
								case ERROR_THREAD_ALREADY_CREATED_FOR_MESSAGE:
								case ERROR_THREAD_LOCKED:
								case ERROR_UNKNOWN_CHANNEL:
								case null:
									break;
							}
						}
						throw error;
					}
				},
			);
			span.setAttribute('spectro.discord.interaction_response.edited', true);
		});
	},
);
