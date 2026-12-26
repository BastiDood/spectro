import { strictEqual } from 'node:assert/strict';

import { createGuideResponse } from '#lib/server/interactions/guide-response.ts';
import { parsePublic } from '#lib/server/interactions/response-visibility.ts';
import type { InteractionApplicationCommandChatInputOption } from '#lib/server/models/discord/interaction/application-command/chat-input/option/index.ts';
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

		return createGuideResponse(origin, isPublic, {
			title: 'Spectro',
			credits:
				'-# Coded with ❤️ by [BastiDood](https://bastidood.dev/). Themes, designs, and branding by [Jelly Raborar](https://github.com/Anjellyrika).',
		});
	});
}
