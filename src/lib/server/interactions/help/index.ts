import { strictEqual } from 'node:assert/strict';

import { combineFlags } from '#lib/bits.ts';
import { parsePublic } from '#lib/server/interactions/response-visibility.ts';
import { InteractionApplicationCommandChatInputOption } from '#lib/server/models/discord/interaction/application-command/chat-input/option/index.ts';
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

const SERVICE_NAME = 'webhook.interaction.help';
const tracer = Tracer.byName(SERVICE_NAME);

export function handleHelp(
	origin: string,
	[arg, ...otherArgs]: InteractionApplicationCommandChatInputOption[],
) {
	return tracer.span('handle-help', span => {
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
						content: '# Help Page',
					},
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
							'**`/info [preview]`**\nView important information and links about Spectro. By default, the information page is shown privately, but you can enable the `public` message mode. This command can be run anywhere: server channels, private DMs, etc.',
					},
					{
						type: COMPONENT_TEXT_DISPLAY,
						content:
							'**`/help [preview]`**\nOpen this very help page. By default, the help page is shown privately, but you can enable the `public` message mode. This command can be run anywhere: server channels, private DMs, etc.',
					},
					{
						type: COMPONENT_TEXT_DISPLAY,
						content:
							'**`/confess`**\nRequires the **"Send Messages"** permission. Send a confession to a channel via modal. This command fails if the current channel has not yet been configured to receive confessions.',
					},
					{
						type: COMPONENT_TEXT_DISPLAY,
						content:
							'**`Apps > Reply Anonymously`**\nRequires the **"Send Messages"** permission. You can anonymously reply to any message (in a confessions-enabled channel) by right-clicking on that message and invoking the `Apps > Reply Anonymously` command.',
					},
					{
						type: COMPONENT_TEXT_DISPLAY,
						content:
							'**`/setup <log-channel> [confession-channel] [label] [color] [approval]`**\nRequires the **"Manage Channels"** permission. Enables confessions for the current channel, or for the provided `confession-channel` when one is selected. All confessions will be logged in the provided `log-channel`. Optionally, you can set a `label` to be used for the embed title (e.g., "Confession" by default). You may also set the RGB `color` hex code that will be used for the embeds. Finally, you may set whether to require prior `approval` before publishing a confession to a channel (e.g., no approval required by default). Running this command again will simply overwrite the affected previous settings.',
					},
					{
						type: COMPONENT_TEXT_DISPLAY,
						content:
							'**`/lockdown`**\nRequires the **"Manage Channels"** permission. Temporarily disables anonymous confessions for the channel. Previous settings are preserved for the next time `/setup` is run.',
					},
					{
						type: COMPONENT_TEXT_DISPLAY,
						content:
							'**`/resend <id>`**\nRequires the **"Manage Messages"** permission. Resends an existing confession by its `id`. This is useful for times when a confession message has been accidentally deleted. Note that the current channel settings are still enforced.',
					},
					{
						type: COMPONENT_SEPARATOR,
						divider: true,
					},
					{
						type: COMPONENT_TEXT_DISPLAY,
						content: '-# Coded with love by [Basti Ortiz](https://bastidood.dev/)',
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
