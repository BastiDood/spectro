import { strictEqual } from 'node:assert/strict';

import { inngest } from '#lib/server/inngest/client/index.ts';
import { ConfessionResendEvent } from '#lib/server/inngest/functions/process-confession-resend/schema.ts';
import { RESPONSE_DEFERRED_CHANNEL_MESSAGE_WITH_SOURCE } from '#lib/server/models/discord/interaction-response/base.ts';
import type { InteractionResponse } from '#lib/server/models/discord/interaction-response/index.ts';
import { OPTION_INTEGER } from '#lib/server/models/discord/interaction/application-command/chat-input/option/base.ts';
import type { InteractionApplicationCommandChatInputOption } from '#lib/server/models/discord/interaction/application-command/chat-input/option/index.ts';
import { EPHEMERAL } from '#lib/server/models/discord/message/flags.ts';
import type { Snowflake } from '#lib/server/models/discord/snowflake.ts';
import { Tracer } from '#lib/server/telemetry/tracer.ts';

const SERVICE_NAME = 'webhook.interaction.resend';
const tracer = Tracer.byName(SERVICE_NAME);

interface ResendRequest {
	timestamp: Date;
	applicationId: Snowflake;
	interactionToken: string;
	interactionId: Snowflake;
	permissions: bigint;
	channelId: Snowflake;
	moderatorId: Snowflake;
	options: InteractionApplicationCommandChatInputOption[];
}

export async function handleResend({
	timestamp,
	applicationId,
	interactionToken,
	interactionId,
	permissions,
	channelId,
	moderatorId,
	options: [option, ...options],
}: ResendRequest) {
	return await tracer.asyncSpan('handle-resend', async span => {
		strictEqual(options.length, 0);
		strictEqual(option?.type, OPTION_INTEGER);
		strictEqual(option.name, 'confession');

		const confessionId = BigInt(option.value);
		span.setAttributes({
			'spectro.discord.channel.id': channelId,
			'spectro.moderator.id': moderatorId,
			'spectro.confession.id': confessionId.toString(),
		});

		const { ids } = await inngest.send(
			ConfessionResendEvent.create(
				{
					applicationId,
					interactionId,
					interactionToken,
					channelId,
					moderatorId,
					memberPermissions: permissions.toString(),
					confessionId: confessionId.toString(),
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
