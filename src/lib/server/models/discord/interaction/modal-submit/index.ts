import { type InferOutput, literal, object, optional, string } from 'valibot';

import {
	INTERACTION_MODAL_SUBMIT,
	InteractionBase,
} from '#lib/server/models/discord/interaction/base.ts';
import { Resolved } from '#lib/server/models/discord/interaction/resolved.ts';
import { ModalComponents } from '#lib/server/models/discord/message/component/modal/index.ts';

export const InteractionModalSubmit = object({
	...InteractionBase.entries,
	type: literal(INTERACTION_MODAL_SUBMIT),
	data: object({
		custom_id: string(),
		components: ModalComponents,
		/** Resolved data for file uploads and other components that reference external resources. */
		resolved: optional(Resolved),
	}),
});

export type InteractionModalSubmit = InferOutput<typeof InteractionModalSubmit>;
