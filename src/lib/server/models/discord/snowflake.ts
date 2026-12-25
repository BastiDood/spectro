import { type InferOutput, string } from 'valibot';

export type Snowflake = InferOutput<typeof Snowflake>;
export const Snowflake = string();
