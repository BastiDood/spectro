import { eventType } from 'inngest';
import { object, picklist, string } from 'valibot';

export type ConfessionVerdict = 'approve' | 'delete';

const ConfessionVerdictEventData = object({
	applicationId: string(),
	interactionToken: string(),
	interactionId: string(),
	internalId: string(),
	moderatorId: string(),
	verdict: picklist(['approve', 'delete']),
});

export const ConfessionVerdictEvent = eventType('discord/confession.verdict', {
	version: '1.0.0',
	schema: ConfessionVerdictEventData,
});
