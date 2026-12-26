import { strictEqual } from 'node:assert/strict';

import { createGuideResponse } from '#lib/server/interactions/guide-response.ts';
import { parsePublic } from '#lib/server/interactions/response-visibility.ts';
import type { InteractionApplicationCommandChatInputOption } from '#lib/server/models/discord/interaction/application-command/chat-input/option/index.ts';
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

		return createGuideResponse(origin, isPublic, {
			title: 'Using Spectro',
			topics: [
				{
					label: 'Post or Reply',
					lines: [
						'Use `/confess` in a confession channel or one of its threads.',
						'To reply, open a message’s menu and choose **Apps → Reply Anonymously**.',
						'> You need **Send Messages** in channels or **Send Messages in Threads** in threads.',
					],
				},
				{
					label: 'Start a Public Thread',
					lines: [
						'Use `/thread` in a confession channel to enter a title and first post.',
						'To start from a message, choose **Apps → Reply as Anonymous Thread**.',
						'> You need **Create Public Threads** and **Send Messages in Threads**. Replies also require **Send Messages**.',
					],
				},
				{
					label: 'Set Up or Pause Confessions',
					lines: [
						'Use `/setup` to choose the log channel, label, color, and approval policy.',
						'Set `confession-channel` to configure another channel. Otherwise, Spectro uses this channel or the thread’s parent.',
						'Use `/lockdown` to pause submissions here and keep your settings.',
						'> Both commands require **Manage Channels**.',
					],
				},
				{
					label: 'Resend a Confession',
					lines: [
						'Use `/resend confession:42` to repost confession **#42** in its original channel. Replace `42` with the confession number.',
						'> You need **Manage Messages**.',
					],
				},
				{
					label: 'Help and Project Info',
					lines: [
						'Use `/help` for this guide or `/info` for credits and links.',
						'> Both replies are private by default. Set `public` to `True` to share one with the channel.',
					],
				},
			],
			credits: '-# Coded with ❤️ by [BastiDood](https://bastidood.dev/)',
		});
	});
}
