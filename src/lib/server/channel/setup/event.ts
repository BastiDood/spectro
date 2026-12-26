import { eventType } from 'inngest';
import { boolean, type InferOutput, nullable, object, string } from 'valibot';

export type ChannelSetupEventData = InferOutput<typeof ChannelSetupEventData>;
const ChannelSetupEventData = object({
	applicationId: string(),
	interactionToken: string(),
	interactionId: string(),
	moderatorId: string(),
	guildId: string(),
	channelId: string(),
	targetChannelId: string(),
	logChannelId: string(),
	label: nullable(string()),
	color: nullable(string()),
	isApprovalRequired: nullable(boolean()),
});

export const ChannelSetupEvent = eventType('discord/channel.setup', {
	version: '4.0.0',
	schema: ChannelSetupEventData,
});
