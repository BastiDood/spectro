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

export function createThreadConfessionModal(channelId: Snowflake): InteractionResponseModal {
	return {
		type: RESPONSE_MODAL,
		data: {
			custom_id: formatModalId({ mode: 'new-thread', channelId }),
			title: 'Create Anonymous Thread',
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
					label: 'Confession',
					description: 'Your confession will start the anonymous thread.',
					component: {
						custom_id: 'content',
						type: COMPONENT_TEXT_INPUT,
						style: TEXT_INPUT_LONG,
						required: true,
						placeholder: 'What would you like to confess?',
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
