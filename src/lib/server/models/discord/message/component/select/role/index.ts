import { array, type InferOutput, literal, object, optional } from 'valibot';

import { COMPONENT_ROLE_SELECT } from '#lib/server/models/discord/message/component/base.ts';
import { MessageComponentSelectBase } from '#lib/server/models/discord/message/component/select/base.ts';
import { Snowflake } from '#lib/server/models/discord/snowflake.ts';

/**
 * Default value for a role select menu.
 */
export const RoleSelectDefaultValue = object({
	/** The ID of the role. */
	id: Snowflake,
	/** The type of default value. */
	type: literal('role'),
});

export type RoleSelectDefaultValue = InferOutput<typeof RoleSelectDefaultValue>;

/**
 * A select menu for selecting roles.
 * Available in messages and modals.
 */
export const MessageComponentRoleSelect = object({
	...MessageComponentSelectBase.entries,
	/** Component type identifier. */
	type: literal(COMPONENT_ROLE_SELECT),
	/** Default selected roles. */
	default_values: optional(array(RoleSelectDefaultValue)),
});

export type MessageComponentRoleSelect = InferOutput<typeof MessageComponentRoleSelect>;
