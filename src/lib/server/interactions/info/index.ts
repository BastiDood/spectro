import { strictEqual } from 'node:assert/strict';

import { combineFlags } from '#lib/bits.ts';
import { parsePublic } from '#lib/server/interactions/response-visibility.ts';
import type { InteractionApplicationCommandChatInputOption } from '#lib/server/models/discord/interaction/application-command/chat-input/option/index.ts';
import {
	COMPONENT_ACTION_ROW,
	COMPONENT_BUTTON,
	COMPONENT_CONTAINER,
	COMPONENT_SEPARATOR,
	COMPONENT_TEXT_DISPLAY,
} from '#lib/server/models/discord/message/component/base.ts';
import { BUTTON_STYLE_LINK } from '#lib/server/models/discord/message/component/button/base.ts';
import type { MessageComponent } from '#lib/server/models/discord/message/component/index.ts';
import {
	EPHEMERAL,
	IS_COMPONENTS_V2,
	SUPPRESS_NOTIFICATIONS,
} from '#lib/server/models/discord/message/flags.ts';
import type { CreateMessage } from '#lib/server/models/discord/message/index.ts';
import { Tracer } from '#lib/server/telemetry/tracer.ts';

const SERVICE_NAME = 'webhook.interaction.info';
const tracer = Tracer.byName(SERVICE_NAME);

export function handleInfo(
	origin: string,
	[arg, ...otherArgs]: InteractionApplicationCommandChatInputOption[],
) {
	return tracer.span('handle-info', span => {
		strictEqual(otherArgs.length, 0);

		const isPublic = parsePublic(arg);
		span.setAttribute('spectro.response.public', isPublic);
		const components: MessageComponent[] = [
			{
				type: COMPONENT_CONTAINER,
				accent_color: 0xf7_95_1d,
				components: [
					{
						type: COMPONENT_TEXT_DISPLAY,
						content: `[Spectro](${origin}/) enables your community members to post anonymous confessions and replies to moderator-configured channels. However, for the sake of moderation, confessions are still logged for later viewing.`,
					},
					{
						type: COMPONENT_SEPARATOR,
						divider: true,
					},
					{
						type: COMPONENT_TEXT_DISPLAY,
						content:
							'-# Coded with love by [Basti Ortiz](https://bastidood.dev/). Themes, designs, and branding by [Jelly Raborar](https://github.com/Anjellyrika).',
					},
					{
						type: COMPONENT_ACTION_ROW,
						components: [
							{
								type: COMPONENT_BUTTON,
								style: BUTTON_STYLE_LINK,
								emoji: { id: null, name: '📚' },
								label: 'Read the Docs',
								url: `${origin}/guide/`,
							},
							{
								type: COMPONENT_BUTTON,
								style: BUTTON_STYLE_LINK,
								emoji: { id: null, name: '🐛' },
								label: 'Report a Bug',
								url: 'https://github.com/BastiDood/spectro/issues/new',
							},
							{
								type: COMPONENT_BUTTON,
								style: BUTTON_STYLE_LINK,
								emoji: { id: null, name: '💻' },
								label: 'Fork the Code',
								url: 'https://github.com/BastiDood/spectro/fork',
							},
						],
					},
				],
			},
		];

		const flags = combineFlags(IS_COMPONENTS_V2, SUPPRESS_NOTIFICATIONS);
		return {
			flags: isPublic ? flags : combineFlags(flags, EPHEMERAL),
			components,
		} satisfies Partial<CreateMessage>;
	});
}
