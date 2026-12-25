import { formatModalId } from '#lib/server/interactions/modal-id.ts';
import { RESPONSE_MODAL } from '#lib/server/models/discord/interaction-response/base.ts';
import type { InteractionResponseModal } from '#lib/server/models/discord/interaction-response/modal/index.ts';
import {
	COMPONENT_FILE_UPLOAD,
	COMPONENT_LABEL,
	COMPONENT_TEXT_DISPLAY,
	COMPONENT_TEXT_INPUT,
} from '#lib/server/models/discord/message/component/base.ts';
import {
	TEXT_INPUT_LONG,
	TEXT_INPUT_SHORT,
} from '#lib/server/models/discord/message/component/text-input/index.ts';
import type { Snowflake } from '#lib/server/models/discord/snowflake.ts';

interface ThreadReplyModalOptions {
	channelId: Snowflake;
	parentMessageId: Snowflake;
}

export function createThreadReplyConfessionModal({
	channelId,
	parentMessageId,
}: ThreadReplyModalOptions): InteractionResponseModal {
	return {
		type: RESPONSE_MODAL,
		data: {
			custom_id: formatModalId({ mode: 'new-thread-reply', channelId, parentMessageId }),
			title: 'Create Anonymous Reply Thread',
			components: [
				{
					type: COMPONENT_LABEL,
					label: 'Thread Title',
					description: 'This will be used as the Discord thread name.',
					component: {
						custom_id: 'title',
						type: COMPONENT_TEXT_INPUT,
						style: TEXT_INPUT_SHORT,
						required: true,
						placeholder: 'What should this thread be called?',
					},
				},
				{
					type: COMPONENT_LABEL,
					label: 'Reply',
					description:
						'Your reply will start an anonymous thread from the selected message.',
					component: {
						custom_id: 'content',
						type: COMPONENT_TEXT_INPUT,
						style: TEXT_INPUT_LONG,
						required: true,
						placeholder: 'What would you like to say?',
					},
				},
				{
					type: COMPONENT_LABEL,
					label: 'Attachment',
					description: 'Optional. Attach an image or file to your reply.',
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
