import { combineFlags } from '#lib/bits.ts';
import {
	COMPONENT_ACTION_ROW,
	COMPONENT_BUTTON,
	COMPONENT_CONTAINER,
	COMPONENT_COLLAPSIBLE,
	COMPONENT_SEPARATOR,
	COMPONENT_TEXT_DISPLAY,
} from '#lib/server/models/discord/message/component/base.ts';
import { BUTTON_STYLE_LINK } from '#lib/server/models/discord/message/component/button/base.ts';
import type { MessageComponentContainer } from '#lib/server/models/discord/message/component/container/index.ts';
import { SEPARATOR_SPACING_SMALL } from '#lib/server/models/discord/message/component/separator/index.ts';
import {
	EPHEMERAL,
	IS_COMPONENTS_V2,
	SUPPRESS_NOTIFICATIONS,
} from '#lib/server/models/discord/message/flags.ts';
import type { CreateMessage } from '#lib/server/models/discord/message/index.ts';

interface GuidePage {
	title: string;
	topics?: { label: string; lines: string[] }[];
	credits: string;
}

export function createGuideResponse(
	origin: string,
	isPublic: boolean,
	{ title, topics, credits }: GuidePage,
) {
	const divider = {
		type: COMPONENT_SEPARATOR,
		divider: true,
		spacing: SEPARATOR_SPACING_SMALL,
	} as const;
	const container = {
		type: COMPONENT_CONTAINER,
		accent_color: 0xf7_95_1d,
		components: [
			{
				type: COMPONENT_TEXT_DISPLAY,
				content: `## ${title}`,
			},
			{
				type: COMPONENT_TEXT_DISPLAY,
				content: `Post anonymously with [Spectro](${origin}/). Staff with access to the log can see who posted.`,
			},
			typeof topics === 'undefined'
				? divider
				: {
						type: COMPONENT_COLLAPSIBLE,
						items: topics.map(({ label, lines }) => ({
							label,
							components: lines.map(
								content => ({ type: COMPONENT_TEXT_DISPLAY, content }) as const,
							),
						})),
					},
			{ type: COMPONENT_TEXT_DISPLAY, content: credits },
			{
				type: COMPONENT_ACTION_ROW,
				components: [
					{
						type: COMPONENT_BUTTON,
						style: BUTTON_STYLE_LINK,
						label: 'Read the Docs',
						emoji: { name: '📚' },
						url: `${origin}/guide/`,
					},
					{
						type: COMPONENT_BUTTON,
						style: BUTTON_STYLE_LINK,
						label: 'Report a Bug',
						emoji: { name: '🐛' },
						url: 'https://github.com/BastiDood/spectro/issues/new',
					},
					{
						type: COMPONENT_BUTTON,
						style: BUTTON_STYLE_LINK,
						label: 'Fork the Code',
						emoji: { name: '💻' },
						url: 'https://github.com/BastiDood/spectro/fork',
					},
				],
			},
		],
	} satisfies MessageComponentContainer;

	const flags = combineFlags(IS_COMPONENTS_V2, SUPPRESS_NOTIFICATIONS);

	return {
		flags: isPublic ? flags : combineFlags(flags, EPHEMERAL),
		allowed_mentions: { parse: [], replied_user: false },
		components: [container],
	} satisfies CreateMessage;
}
