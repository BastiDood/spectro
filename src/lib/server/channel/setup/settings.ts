import { bold } from '@discordjs/formatters';
import { sql } from 'drizzle-orm';
import type { PgUpdateSetSource } from 'drizzle-orm/pg-core';

import { escapeMetadata } from '#lib/server/channel/label.ts';
import { channel, type NewChannel } from '#lib/server/database/models/schema.ts';

import type { ChannelSetupEventData } from './event.ts';

const HEX_COLOR = /^[0-9a-f]{6}$/iu;

/** Builds the settings to save, or explains to the moderator why they are invalid. */
export function createChannelSettings({
	targetChannelId,
	guildId,
	logChannelId,
	color,
	label,
	isApprovalRequired,
}: ChannelSetupEventData): NewChannel | string {
	const settings: NewChannel = {
		id: BigInt(targetChannelId),
		guildId: BigInt(guildId),
		logChannelId: BigInt(logChannelId),
		disabledAt: null,
	};

	if (color !== null) {
		if (!HEX_COLOR.test(color)) {
			return 'The selected color is not a valid hex-encoded RGB value.';
		}

		settings.color = Number.parseInt(color, 16).toString(2).padStart(24, '0');
	}

	if (label !== null) settings.label = label;
	if (isApprovalRequired !== null) settings.isApprovalRequired = isApprovalRequired;

	return settings;
}

/** Overwrites only the settings that the moderator provided, so that `/setup` keeps the others. */
export function createChannelUpdate({ color, label, isApprovalRequired }: NewChannel) {
	const update: PgUpdateSetSource<typeof channel> = {
		logChannelId: sql`excluded.${sql.identifier(channel.logChannelId.name)}`,
		disabledAt: sql`excluded.${sql.identifier(channel.disabledAt.name)}`,
	};

	if (typeof color !== 'undefined') {
		update.color = sql`excluded.${sql.identifier(channel.color.name)}`;
	}
	if (typeof label !== 'undefined') {
		update.label = sql`excluded.${sql.identifier(channel.label.name)}`;
	}
	if (typeof isApprovalRequired !== 'undefined') {
		update.isApprovalRequired = sql`excluded.${sql.identifier(channel.isApprovalRequired.name)}`;
	}

	return update;
}

interface SavedSettings {
	label: string;
	isApprovalRequired: boolean;
}

export function describeSetup(
	targetChannelId: string,
	{ label, isApprovalRequired }: SavedSettings,
) {
	const formattedLabel = bold(escapeMetadata(label));
	return isApprovalRequired
		? `Only approved confessions (labelled ${formattedLabel}) are now enabled for <#${targetChannelId}>.`
		: `Any confessions (labelled ${formattedLabel}) are now enabled for <#${targetChannelId}>.`;
}
