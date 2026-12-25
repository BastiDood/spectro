import { inngest } from '#lib/server/inngest/client/index.ts';
import { ChannelLockdownEvent } from '#lib/server/inngest/functions/process-channel-lockdown/schema.ts';
import { assertPermission } from '#lib/server/interactions/permission.ts';
import { RESPONSE_DEFERRED_CHANNEL_MESSAGE_WITH_SOURCE } from '#lib/server/models/discord/interaction-response/base.ts';
import type { InteractionResponse } from '#lib/server/models/discord/interaction-response/index.ts';
import { EPHEMERAL } from '#lib/server/models/discord/message/flags.ts';
import { MANAGE_CHANNELS } from '#lib/server/models/discord/permission.ts';
import type { Snowflake } from '#lib/server/models/discord/snowflake.ts';
import { Tracer } from '#lib/server/telemetry/tracer.ts';

const SERVICE_NAME = 'webhook.interaction.lockdown';
const tracer = Tracer.byName(SERVICE_NAME);

interface LockdownRequest {
	timestamp: Date;
	applicationId: Snowflake;
	interactionToken: string;
	interactionId: Snowflake;
	permissions: bigint;
	channelId: Snowflake;
	moderatorId: Snowflake;
}

export async function handleLockdown({
	timestamp,
	applicationId,
	interactionToken,
	interactionId,
	permissions,
	channelId,
	moderatorId,
}: LockdownRequest) {
	return await tracer.asyncSpan('handle-lockdown', async span => {
		span.setAttributes({
			'spectro.discord.channel.id': channelId,
			'spectro.moderator.id': moderatorId,
		});

		assertPermission(permissions, MANAGE_CHANNELS);

		const { ids } = await inngest.send(
			ChannelLockdownEvent.create(
				{
					applicationId,
					interactionId,
					interactionToken,
					channelId,
				},
				{ id: interactionId, ts: timestamp.valueOf() },
			),
		);
		span.setAttribute('spectro.inngest.event.ids', ids);

		return {
			type: RESPONSE_DEFERRED_CHANNEL_MESSAGE_WITH_SOURCE,
			data: { flags: EPHEMERAL },
		} satisfies InteractionResponse;
	});
}
