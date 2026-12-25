import {
	array,
	type InferOutput,
	nullish,
	object,
	optional,
	pipe,
	string,
	toBigint,
} from 'valibot';

import { Snowflake } from '#lib/server/models/discord/snowflake.ts';
import { User } from '#lib/server/models/discord/user.ts';

export type GuildMember = InferOutput<typeof GuildMember>;
export const GuildMember = object({
	user: optional(User),
	nick: nullish(string()),
	avatar: nullish(string()),
	roles: array(Snowflake),
	permissions: optional(pipe(string(), toBigint())),
});
