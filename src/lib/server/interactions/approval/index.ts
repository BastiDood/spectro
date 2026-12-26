import { hasAllFlags } from '#lib/bits.ts';
import { parseApprovalId } from '#lib/server/confession/approval-id.ts';
import { inngest } from '#lib/server/inngest/client/index.ts';
import { ConfessionVerdictEvent } from '#lib/server/inngest/functions/process-confession-verdict/schema.ts';
import {
	RESPONSE_CHANNEL_MESSAGE_WITH_SOURCE,
	RESPONSE_DEFERRED_UPDATE_MESSAGE,
} from '#lib/server/models/discord/interaction-response/base.ts';
import type { InteractionResponse } from '#lib/server/models/discord/interaction-response/index.ts';
import { EPHEMERAL } from '#lib/server/models/discord/message/flags.ts';
import { MANAGE_MESSAGES } from '#lib/server/models/discord/permission.ts';
import type { Snowflake } from '#lib/server/models/discord/snowflake.ts';
import { Tracer } from '#lib/server/telemetry/tracer.ts';

const SERVICE_NAME = 'webhook.interaction.approval';
const tracer = Tracer.byName(SERVICE_NAME);

interface ApprovalRequest {
	timestamp: Date;
	applicationId: Snowflake;
	interactionToken: string;
	interactionId: Snowflake;
	customId: string;
	userId: Snowflake;
	permissions: bigint;
}

export async function handleApproval({
	timestamp,
	applicationId,
	interactionToken,
	interactionId,
	customId,
	userId,
	permissions,
}: ApprovalRequest) {
	return await tracer.asyncSpan('handle-approval', async span => {
		const { verdict, internalId } = parseApprovalId(customId);
		span.setAttributes({
			'spectro.confession.internal.id': internalId,
			'spectro.moderator.id': userId,
			'spectro.confession.verdict': verdict,
		});

		if (!hasAllFlags(permissions, MANAGE_MESSAGES)) {
			return {
				type: RESPONSE_CHANNEL_MESSAGE_WITH_SOURCE,
				data: {
					flags: EPHEMERAL,
					allowed_mentions: { parse: [] },
					content:
						'You need the **"Manage Messages"** permission to approve/reject confessions.',
				},
			} satisfies InteractionResponse;
		}

		const { ids } = await inngest.send(
			ConfessionVerdictEvent.create(
				{
					applicationId,
					interactionToken,
					interactionId,
					internalId,
					moderatorId: userId,
					verdict,
				},
				{ id: interactionId, ts: timestamp.valueOf() },
			),
		);
		span.setAttribute('spectro.inngest.event.ids', ids);

		return {
			type: RESPONSE_DEFERRED_UPDATE_MESSAGE,
		} satisfies InteractionResponse;
	});
}
