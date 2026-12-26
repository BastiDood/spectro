import { describe, expect, test } from 'vitest';

import { OPTION_BOOLEAN } from '#lib/server/models/discord/interaction/application-command/chat-input/option/base.ts';
import { COMPONENT_ACTION_ROW } from '#lib/server/models/discord/message/component/base.ts';

import { handleInfo } from './index.ts';

const ORIGIN = 'https://spectro.example';
const SILENT_COMPONENTS = 36_864;
const PRIVATE_SILENT_COMPONENTS = 36_928;

describe(handleInfo, () => {
	test('answers privately by default', () => {
		expect.assertions(1);
		const { flags } = handleInfo(ORIGIN, []);
		expect(flags).toBe(PRIVATE_SILENT_COMPONENTS);
	});

	test('answers publicly on request', () => {
		expect.assertions(1);
		const { flags } = handleInfo(ORIGIN, [
			{ type: OPTION_BOOLEAN, name: 'public', value: true },
		]);

		expect(flags).toBe(SILENT_COMPONENTS);
	});

	test('links to the guide on the current site and the public project repository', () => {
		expect.assertions(1);
		const {
			components: [page],
		} = handleInfo(ORIGIN, []);

		expect(page?.components).toContainEqual(
			expect.objectContaining({
				type: COMPONENT_ACTION_ROW,
				components: [
					expect.objectContaining({ url: 'https://spectro.example/guide/' }),
					expect.objectContaining({
						url: 'https://github.com/BastiDood/spectro/issues/new',
					}),
					expect.objectContaining({ url: 'https://github.com/BastiDood/spectro/fork' }),
				],
			}),
		);
	});
});
