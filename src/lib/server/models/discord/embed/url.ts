import { type InferOutput, string } from 'valibot';

export type Url = InferOutput<typeof Url>;
export const Url = string();
