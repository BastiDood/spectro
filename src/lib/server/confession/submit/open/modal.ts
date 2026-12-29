import { formatModalId, type ConfessionModal } from '#lib/server/confession/submit/modal-id.ts';
import { RESPONSE_MODAL } from '#lib/server/models/discord/interaction-response/base.ts';
import type { InteractionResponseModal } from '#lib/server/models/discord/interaction-response/modal/index.ts';
import {
	COMPONENT_FILE_UPLOAD,
	COMPONENT_LABEL,
	COMPONENT_TEXT_DISPLAY,
	COMPONENT_TEXT_INPUT,
} from '#lib/server/models/discord/message/component/base.ts';
import type { CreateModalComponents } from '#lib/server/models/discord/message/component/modal/index.ts';
import {
	TEXT_INPUT_LONG,
	TEXT_INPUT_SHORT,
} from '#lib/server/models/discord/message/component/text-input/index.ts';

export function createConfessionModal(modal: ConfessionModal): InteractionResponseModal {
	const reply = 'parentMessageId' in modal && modal.parentMessageId !== null;
	const { label, placeholder, title } = reply
		? {
				label: 'Reply',
				placeholder: 'What would you like to say?',
				title:
					modal.mode === 'message'
						? 'Reply to a Message'
						: 'Create Anonymous Reply Thread',
			}
		: {
				label: 'Confession',
				placeholder: 'What would you like to confess?',
				title: modal.mode === 'message' ? 'Submit Confession' : 'Create Anonymous Thread',
			};

	const components: CreateModalComponents = [];
	if (modal.mode !== 'message') {
		components.push({
			type: COMPONENT_LABEL,
			label: 'Thread Title',
			component: {
				type: COMPONENT_TEXT_INPUT,
				custom_id: 'title',
				style: TEXT_INPUT_SHORT,
				max_length: 100,
				required: true,
				placeholder: 'What should this thread be called?',
			},
		});
	}
	// Reserve room in the shared 4,000-character budget for the moderator log and footer.
	components.push(
		{
			type: COMPONENT_LABEL,
			label,
			description: 'You can use Markdown to format your message.',
			component: {
				type: COMPONENT_TEXT_INPUT,
				custom_id: 'content',
				style: TEXT_INPUT_LONG,
				max_length: 3500,
				required: true,
				placeholder,
			},
		},
		{
			type: COMPONENT_LABEL,
			label: 'Attachments',
			description:
				'Up to 10 supported images and videos appear in a gallery. Other files appear as download links.',
			component: {
				type: COMPONENT_FILE_UPLOAD,
				custom_id: 'attachment',
				min_values: 0,
				max_values: 10,
				required: false,
			},
		},
		{
			type: COMPONENT_TEXT_DISPLAY,
			content:
				'-# Server admins can see who submitted this. Check your files and filenames for details that could identify you.',
		},
	);

	return { type: RESPONSE_MODAL, data: { custom_id: formatModalId(modal), title, components } };
}
