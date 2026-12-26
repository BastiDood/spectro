import { strictEqual } from 'node:assert/strict';

import { OPTION_INTEGER } from '#lib/server/models/discord/interaction/application-command/chat-input/option/base.ts';
import type { InteractionApplicationCommandChatInputOption } from '#lib/server/models/discord/interaction/application-command/chat-input/option/index.ts';

export function parseConfessionId([
	option,
	...options
]: InteractionApplicationCommandChatInputOption[]) {
	strictEqual(options.length, 0);
	strictEqual(option?.type, OPTION_INTEGER);
	strictEqual(option.name, 'confession');

	return BigInt(option.value);
}
