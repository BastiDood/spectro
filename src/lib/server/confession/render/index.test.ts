import { describe, expect, test } from 'vitest';

import { combineFlags } from '#lib/bits.ts';
import {
	COMPONENT_ACTION_ROW,
	COMPONENT_BUTTON,
	COMPONENT_COLLAPSIBLE,
	COMPONENT_CONTAINER,
	COMPONENT_FILE,
	COMPONENT_MEDIA_GALLERY,
	COMPONENT_TEXT_DISPLAY,
} from '#lib/server/models/discord/message/component/base.ts';
import {
	BUTTON_STYLE_DANGER,
	BUTTON_STYLE_SUCCESS,
} from '#lib/server/models/discord/message/component/button/base.ts';
import {
	IS_COMPONENTS_V2,
	SUPPRESS_NOTIFICATIONS,
} from '#lib/server/models/discord/message/flags.ts';
import { REFERENCE_DEFAULT } from '#lib/server/models/discord/message/reference/base.ts';

import { createConfessionPayload, createLogPayload } from './index.ts';

const CONFESSION = {
	confessionId: '42',
	content:
		'**hello**\n\n> quoted text\n||spoiler|| <@700> <@!701> <@&702> <#703> <@$704> @here @everyone <t:123:R> @someone',
	createdAt: '2026-05-15T00:00:00.000Z',
	parentMessageId: null,
	channel: { label: 'Confession', color: null },
	attachments: [],
};

const LOG_CONFESSION = {
	...CONFESSION,
	channelId: '100',
	publishChannelId: '100',
	authorId: '400',
	channel: { ...CONFESSION.channel, guildId: '200' },
	thread: null,
};

const PHOTO = {
	id: '801',
	filename: 'photo.png',
	url: 'https://cdn.discordapp.com/attachments/100/801/photo.png',
	contentType: 'image/png',
	channelId: '100',
	messageId: '900',
	height: null,
	width: null,
};

const VIDEO = {
	id: '802',
	filename: 'SPOILER_clip.mp4',
	url: 'https://cdn.discordapp.com/attachments/100/802/SPOILER_clip.mp4',
	contentType: 'video/mp4; codecs=avc1',
	channelId: '100',
	messageId: '900',
	height: null,
	width: null,
};

const NOTES = {
	id: '803',
	filename: 'SPOILER_notes.txt',
	url: 'https://cdn.discordapp.com/attachments/100/803/SPOILER_notes.txt',
	contentType: 'text/plain',
	channelId: '100',
	messageId: '900',
	height: null,
	width: null,
};

const UNKNOWN_FILE = {
	id: '804',
	filename: 'unknown.dat',
	url: 'https://cdn.discordapp.com/attachments/100/804/unknown.dat',
	contentType: null,
	channelId: '100',
	messageId: '900',
	height: null,
	width: null,
};

const BODY = { type: COMPONENT_TEXT_DISPLAY, content: CONFESSION.content };
const PUBLIC_HEADER = {
	type: COMPONENT_COLLAPSIBLE,
	items: [
		{
			label: 'Confession #42',
			components: [
				{
					type: COMPONENT_TEXT_DISPLAY,
					content: 'Published <t:1778803200:R>.',
				},
				{
					type: COMPONENT_TEXT_DISPLAY,
					content: '-# Admins can see who submitted this confession.',
				},
			],
		},
	],
};

describe(createConfessionPayload, () => {
	test('preserves Markdown and mention syntax without pinging users or revealing the author', () => {
		expect.assertions(1);
		expect(createConfessionPayload(LOG_CONFESSION)).toStrictEqual({
			flags: IS_COMPONENTS_V2,
			allowed_mentions: { parse: [], replied_user: false },
			components: [
				{
					type: COMPONENT_CONTAINER,
					components: [PUBLIC_HEADER, BODY],
				},
			],
		});
	});

	test('replies to the original message without pinging its author', () => {
		expect.assertions(1);
		const payload = createConfessionPayload({ ...CONFESSION, parentMessageId: '600' });

		expect(payload).toMatchObject({
			allowed_mentions: { parse: [], replied_user: false },
			message_reference: {
				type: REFERENCE_DEFAULT,
				message_id: '600',
				fail_if_not_exists: false,
			},
		});
	});

	test('groups previewable media before files, preserving order within each group', () => {
		expect.assertions(1);
		const { components } = createConfessionPayload({
			...CONFESSION,
			channel: { ...CONFESSION.channel, color: '000000001111111100000000' },
			attachments: [NOTES, PHOTO, UNKNOWN_FILE, VIDEO],
		});

		expect(components).toStrictEqual([
			{
				type: COMPONENT_CONTAINER,
				accent_color: 0x00_ff_00,
				components: [
					PUBLIC_HEADER,
					BODY,
					{
						type: COMPONENT_MEDIA_GALLERY,
						items: [
							{
								media: {
									url: 'https://cdn.discordapp.com/attachments/100/801/photo.png',
								},
								spoiler: false,
							},
							{
								media: {
									url: 'https://cdn.discordapp.com/attachments/100/802/SPOILER_clip.mp4',
								},
								spoiler: true,
							},
						],
					},
					{
						type: COMPONENT_TEXT_DISPLAY,
						content:
							'||[SPOILER_notes.txt](https://cdn.discordapp.com/attachments/100/803/SPOILER_notes.txt)||',
					},
					{
						type: COMPONENT_TEXT_DISPLAY,
						content:
							'[unknown.dat](https://cdn.discordapp.com/attachments/100/804/unknown.dat)',
					},
				],
			},
		]);
	});
});

describe(createLogPayload, () => {
	test('shows a pending reply thread, spoilered attribution, and verdict controls', () => {
		expect.assertions(1);
		const pending = createLogPayload(
			{
				...LOG_CONFESSION,
				parentMessageId: '600',
				thread: { title: '**A proposed thread**', threadId: null },
				attachments: [PHOTO],
			},
			{ type: 'pending', internalId: 9n },
		);

		expect(pending).toStrictEqual({
			flags: combineFlags(IS_COMPONENTS_V2, SUPPRESS_NOTIFICATIONS),
			allowed_mentions: { parse: [] },
			components: [
				{
					type: COMPONENT_CONTAINER,
					accent_color: 0xf7_95_1d,
					components: [
						{
							type: COMPONENT_COLLAPSIBLE,
							items: [
								{
									label: 'Confession #42',
									components: [
										{
											type: COMPONENT_TEXT_DISPLAY,
											content:
												'- **Author:** ||<@400>||\n- **Channel:** <#100>\n- **Submitted:** <t:1778803200:R>\n- **Proposed Thread:** \\*\\*A proposed thread\\*\\*\n- **Quote:** https://discord.com/channels/200/100/600',
										},
									],
								},
							],
						},
						BODY,
						{
							type: COMPONENT_MEDIA_GALLERY,
							items: [{ media: { url: 'attachment://photo.png' }, spoiler: false }],
						},

						{
							type: COMPONENT_ACTION_ROW,
							components: [
								{
									type: COMPONENT_BUTTON,
									style: BUTTON_STYLE_SUCCESS,
									label: 'Publish',
									emoji: { name: '✒️' },
									custom_id: 'publish:9',
								},
								{
									type: COMPONENT_BUTTON,
									style: BUTTON_STYLE_DANGER,
									label: 'Delete',
									emoji: { name: '🗑️' },
									custom_id: 'delete:9',
								},
							],
						},
					],
				},
			],
		});
	});

	test('presents a published confession with no verdict controls', () => {
		expect.assertions(1);
		const { components } = createLogPayload(LOG_CONFESSION, { type: 'published' });

		expect(components).toStrictEqual([
			{
				type: COMPONENT_CONTAINER,
				accent_color: 0x2d_7d_46,
				components: [
					{
						type: COMPONENT_COLLAPSIBLE,
						items: [
							{
								label: 'Confession #42',
								components: [
									{
										type: COMPONENT_TEXT_DISPLAY,
										content:
											'- **Author:** ||<@400>||\n- **Channel:** <#100>\n- **Published:** <t:1778803200:R>',
									},
								],
							},
						],
					},
					BODY,
				],
			},
		]);
	});

	const timestamp = new Date('2026-05-15T01:00:00.000Z');

	test('attributes a resend and previews media from its durable URL', () => {
		expect.assertions(1);
		const { components } = createLogPayload(
			{
				...LOG_CONFESSION,
				attachments: [UNKNOWN_FILE, PHOTO],
			},
			{ type: 'resent', moderatorId: 8n, timestamp },
		);

		expect(components).toStrictEqual([
			{
				type: COMPONENT_CONTAINER,
				accent_color: 0x63_67_b5,
				components: [
					{
						type: COMPONENT_COLLAPSIBLE,
						items: [
							{
								label: 'Confession #42',
								components: [
									{
										type: COMPONENT_TEXT_DISPLAY,
										content:
											'- **Author:** ||<@400>||\n- **Channel:** <#100>\n- **Submitted:** <t:1778803200:R>\n- **Resent:** <t:1778806800:R> by <@8>',
									},
								],
							},
						],
					},
					BODY,
					{
						type: COMPONENT_MEDIA_GALLERY,
						items: [
							{
								media: {
									url: 'https://cdn.discordapp.com/attachments/100/801/photo.png',
								},
								spoiler: false,
							},
						],
					},
					{
						type: COMPONENT_TEXT_DISPLAY,
						content:
							'[unknown.dat](https://cdn.discordapp.com/attachments/100/804/unknown.dat)',
					},
				],
			},
		]);
	});

	test.for([
		{ type: 'verdict-approved', status: 'Approved', color: 0x2d_7d_46 },
		{ type: 'verdict-deleted', status: 'Deleted', color: 0xed_42_45 },
	] as const)(
		'updates a $type review without dropping attachments',
		({ type, status, color }) => {
			expect.assertions(1);
			const payload = createLogPayload(
				{
					...LOG_CONFESSION,
					publishChannelId: '101',
					parentMessageId: '600',
					thread: { title: 'An anonymous thread', threadId: '101' },
					attachments: [PHOTO, NOTES],
				},
				{ type, moderatorId: 8n, timestamp },
			);

			expect(payload).toStrictEqual({
				flags: combineFlags(IS_COMPONENTS_V2, SUPPRESS_NOTIFICATIONS),
				allowed_mentions: { parse: [] },
				attachments: [
					{ id: PHOTO.id, filename: PHOTO.filename },
					{ id: NOTES.id, filename: NOTES.filename },
				],
				components: [
					{
						type: COMPONENT_CONTAINER,
						accent_color: color,
						components: [
							{
								type: COMPONENT_COLLAPSIBLE,
								items: [
									{
										label: 'Confession #42',
										components: [
											{
												type: COMPONENT_TEXT_DISPLAY,
												content: `- **Author:** ||<@400>||\n- **Channel:** <#101>\n- **Submitted:** <t:1778803200:R>\n- **${status}:** <t:1778806800:R> by <@8>\n- **Quote:** https://discord.com/channels/200/100/600`,
											},
										],
									},
								],
							},
							BODY,
							{
								type: COMPONENT_MEDIA_GALLERY,
								items: [
									{
										media: {
											url: 'https://cdn.discordapp.com/attachments/100/801/photo.png',
										},
										spoiler: false,
									},
								],
							},
							{
								type: COMPONENT_FILE,
								file: { url: 'attachment://SPOILER_notes.txt' },
								spoiler: true,
							},
						],
					},
				],
			});
		},
	);
});
