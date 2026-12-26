import { describe, expect, test } from 'vitest';

import { OPTION_BOOLEAN } from '#lib/server/models/discord/interaction/application-command/chat-input/option/base.ts';
import { COMPONENT_COLLAPSIBLE } from '#lib/server/models/discord/message/component/base.ts';

import { handleHelp } from './index.ts';

const ORIGIN = 'https://spectro.example';
const SILENT_COMPONENTS = 36_864;
const PRIVATE_SILENT_COMPONENTS = 36_928;

describe(handleHelp, () => {
	test('answers privately by default', () => {
		expect.assertions(1);
		const { flags } = handleHelp(ORIGIN, []);
		expect(flags).toBe(PRIVATE_SILENT_COMPONENTS);
	});

	test('answers publicly on request', () => {
		expect.assertions(2);
		const { allowed_mentions, flags } = handleHelp(ORIGIN, [
			{ type: OPTION_BOOLEAN, name: 'public', value: true },
		]);

		expect(flags).toBe(SILENT_COMPONENTS);
		expect(allowed_mentions).toStrictEqual({ parse: [], replied_user: false });
	});

	test('groups commands and message actions with their syntax and permissions', () => {
		expect.assertions(3);
		const {
			components: [page],
		} = handleHelp(ORIGIN, []);
		const panel = page?.components.find(({ type }) => type === COMPONENT_COLLAPSIBLE);
		const topics = panel?.type === COMPONENT_COLLAPSIBLE ? panel.items : [];

		expect(topics.map(({ label }) => label)).toStrictEqual([
			'Post or Reply',
			'Start a Public Thread',
			'Set Up or Pause Confessions',
			'Resend a Confession',
			'Help and Project Info',
		]);

		const copy = topics.flatMap(({ components }) => components.map(({ content }) => content));
		expect(copy.filter(line => line.startsWith('> '))).toHaveLength(topics.length);
		expect(copy.join('\n').match(/\/\w+/gu)).toStrictEqual([
			'/confess',
			'/thread',
			'/setup',
			'/lockdown',
			'/resend',
			'/help',
			'/info',
		]);
	});
});
