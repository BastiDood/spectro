import { assertSingle } from '#lib/server/assert.ts';
import type { Interface } from '#lib/server/database/models/index.ts';
import { channel, type NewChannel } from '#lib/server/database/models/schema.ts';
import { Tracer } from '#lib/server/telemetry/tracer.ts';

import { createChannelUpdate } from './settings.ts';

const SERVICE_NAME = 'inngest.process-channel-setup.query';
const tracer = Tracer.byName(SERVICE_NAME);

/** Enables confessions in a channel. An existing channel keeps the settings that were not provided. */
export async function saveChannelSettings(db: Interface, settings: NewChannel) {
	return await tracer.asyncSpan('save-channel-settings', async span => {
		span.setAttributes({
			'spectro.channel.id': settings.id.toString(),
			'spectro.discord.guild.id': settings.guildId.toString(),
		});

		return assertSingle(
			await db
				.insert(channel)
				.values(settings)
				.onConflictDoUpdate({ target: channel.id, set: createChannelUpdate(settings) })
				.returning({
					label: channel.label,
					isApprovalRequired: channel.isApprovalRequired,
				}),
		);
	});
}
