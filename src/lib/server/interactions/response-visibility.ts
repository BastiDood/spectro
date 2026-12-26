import { strictEqual } from 'node:assert/strict';

import { OPTION_BOOLEAN } from '#lib/server/models/discord/interaction/application-command/chat-input/option/base.ts';
import type { InteractionApplicationCommandChatInputOption } from '#lib/server/models/discord/interaction/application-command/chat-input/option/index.ts';

export function parsePublic(arg?: InteractionApplicationCommandChatInputOption) {
	if (typeof arg === 'undefined') return false;
	strictEqual(arg.type, OPTION_BOOLEAN);

	return arg.value;
}
