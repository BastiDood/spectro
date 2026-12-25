import { RESPONSE_MODAL } from '#lib/server/models/discord/interaction-response/base.ts';
import type { InteractionResponseModal } from '#lib/server/models/discord/interaction-response/modal/index.ts';
import {
	COMPONENT_FILE_UPLOAD,
	COMPONENT_LABEL,
	COMPONENT_TEXT_DISPLAY,
	COMPONENT_TEXT_INPUT,
} from '#lib/server/models/discord/message/component/base.ts';
import { TEXT_INPUT_LONG } from '#lib/server/models/discord/message/component/text-input/index.ts';
import type { Snowflake } from '#lib/server/models/discord/snowflake.ts';

import { formatModalId } from './modal-id.ts';

interface CreateConfessionModalOptions {
	channelId: Snowflake;
	threadId: Snowflake | null;
	parentMessageId: Snowflake | null;
}

export function createConfessionModal({
	channelId,
	threadId,
	parentMessageId,
}: CreateConfessionModalOptions): InteractionResponseModal {
	let title: string;
	let label: string;
	let description: string;
	let placeholder: string;
	if (parentMessageId === null) {
		title = 'Submit Confession';
		label = 'Confession';
		description = 'Your confession will be posted anonymously to the channel.';
		placeholder = 'What would you like to confess?';
	} else {
		title = 'Reply to a Message';
		label = 'Reply';
		description = 'Your reply will be posted anonymously in response to the selected message.';
		placeholder = 'What would you like to say?';
	}

	return {
		type: RESPONSE_MODAL,
		data: {
			custom_id: formatModalId({ mode: 'message', channelId, threadId, parentMessageId }),
			title,
			components: [
				{
					type: COMPONENT_LABEL,
					label,
					description,
					component: {
						custom_id: 'content',
						type: COMPONENT_TEXT_INPUT,
						style: TEXT_INPUT_LONG,
						required: true,
						placeholder,
					},
				},
				{
					type: COMPONENT_LABEL,
					label: 'Attachment',
					description: 'Optional. Attach an image or file to your confession.',
					component: {
						custom_id: 'attachment',
						type: COMPONENT_FILE_UPLOAD,
						required: false,
					},
				},
				{
					type: COMPONENT_TEXT_DISPLAY,
					content:
						'-# For moderation purposes, server administrators can view the authors of all confessions.',
				},
			],
		},
	};
}
