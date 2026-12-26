import type { ModalChannelContext } from '#lib/server/channel/destination.ts';
import { ConfessionSubmitEvent } from '#lib/server/confession/submit/event.ts';
import { parseModalId } from '#lib/server/confession/submit/modal-id.ts';
import { inngest } from '#lib/server/inngest/client/index.ts';
import type { Attachment } from '#lib/server/models/discord/attachment/index.ts';
import {
	RESPONSE_CHANNEL_MESSAGE_WITH_SOURCE,
	RESPONSE_DEFERRED_CHANNEL_MESSAGE_WITH_SOURCE,
} from '#lib/server/models/discord/interaction-response/base.ts';
import type { InteractionResponse } from '#lib/server/models/discord/interaction-response/index.ts';
import type { ModalComponents } from '#lib/server/models/discord/message/component/modal/index.ts';
import { EPHEMERAL } from '#lib/server/models/discord/message/flags.ts';
import type { Snowflake } from '#lib/server/models/discord/snowflake.ts';
import { Tracer } from '#lib/server/telemetry/tracer.ts';

import {
	createSubmission,
	findAttachmentRefusal,
	findPermissionRefusal,
	parseModalFields,
	resolveRequestedAttachments,
} from './fields.ts';

const SERVICE_NAME = 'webhook.interaction.confess-submit';
const tracer = Tracer.byName(SERVICE_NAME);

interface ModalSubmitRequest {
	timestamp: Date;
	applicationId: Snowflake;
	interactionToken: string;
	interactionId: Snowflake;
	customId: string;
	channel: ModalChannelContext;
	authorId: Snowflake;
	permissions: bigint;
	components: ModalComponents;
	resolvedAttachments: Record<string, Attachment> | undefined;
}

export async function handleModalSubmit({
	timestamp,
	applicationId,
	interactionToken,
	interactionId,
	customId,
	channel,
	authorId,
	permissions,
	components,
	resolvedAttachments,
}: ModalSubmitRequest) {
	return await tracer.asyncSpan('handle-confess-submit', async span => {
		const modal = parseModalId(customId);
		span.setAttributes({
			'spectro.discord.channel.id': modal.channelId,
			'spectro.author.id': authorId,
			'spectro.confession.mode': modal.mode,
		});

		const { content, attachmentIds, threadTitle } = parseModalFields(modal.mode, components);

		if (modal.threadId !== null) span.setAttribute('spectro.discord.thread.id', modal.threadId);

		const refusal =
			findPermissionRefusal(permissions, modal.threadId, channel.isLockedThread) ??
			findAttachmentRefusal(permissions, attachmentIds);
		if (refusal !== null) {
			return {
				type: RESPONSE_CHANNEL_MESSAGE_WITH_SOURCE,
				data: { flags: EPHEMERAL, allowed_mentions: { parse: [] }, content: refusal },
			} satisfies InteractionResponse;
		}

		const attachments = resolveRequestedAttachments(attachmentIds, resolvedAttachments);
		if (typeof attachments === 'string') {
			return {
				type: RESPONSE_CHANNEL_MESSAGE_WITH_SOURCE,
				data: { flags: EPHEMERAL, allowed_mentions: { parse: [] }, content: attachments },
			} satisfies InteractionResponse;
		}

		const submission = createSubmission({
			author: { applicationId, interactionId, interactionToken, authorId },
			modal,
			fields: { content, attachments, threadTitle },
			current: channel,
		});
		const { ids } = await inngest.send(
			ConfessionSubmitEvent.create(submission, {
				id: interactionId,
				ts: timestamp.valueOf(),
			}),
		);
		span.setAttribute('spectro.inngest.event.ids', ids);

		return {
			type: RESPONSE_DEFERRED_CHANNEL_MESSAGE_WITH_SOURCE,
			data: { flags: EPHEMERAL },
		} satisfies InteractionResponse;
	});
}
