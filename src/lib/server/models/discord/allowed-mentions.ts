import { array, boolean, type InferOutput, object, picklist } from 'valibot';

import { Snowflake } from './snowflake.ts';

export type AllowedMentionType = 'roles' | 'users' | 'everyone';

export type AllowedMentions = InferOutput<typeof AllowedMentions>;
export const AllowedMentions = object({
	parse: array(picklist(['roles', 'users', 'everyone'])),
	roles: array(Snowflake),
	users: array(Snowflake),
	replied_user: boolean(),
});
