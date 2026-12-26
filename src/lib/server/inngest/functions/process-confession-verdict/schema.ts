import { eventType } from 'inngest';
import { object, picklist, string } from 'valibot';

import { CONFESSION_VERDICTS } from '#lib/server/confession/verdict.ts';

const ConfessionVerdictEventData = object({
	applicationId: string(),
	interactionToken: string(),
	interactionId: string(),
	internalId: string(),
	moderatorId: string(),
	verdict: picklist(CONFESSION_VERDICTS),
});

export const ConfessionVerdictEvent = eventType('discord/confession.verdict', {
	version: '1.0.0',
	schema: ConfessionVerdictEventData,
});
