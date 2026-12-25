import { type InferOutput, string } from 'valibot';

export type Timestamp = InferOutput<typeof Timestamp>;
export const Timestamp = string();
