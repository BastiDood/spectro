import {
	array,
	boolean,
	type InferOutput,
	maxValue,
	minValue,
	number,
	object,
	optional,
	picklist,
	pipe,
	safeInteger,
	string,
} from 'valibot';

import { Url } from '#lib/server/models/discord/embed/url.ts';
import { Timestamp } from '#lib/server/models/discord/timestamp.ts';

export type EmbedType = 'rich' | 'image' | 'video' | 'gifv' | 'article' | 'link' | 'poll_result';

const NonNegativeInteger = pipe(number(), safeInteger(), minValue(0));

export type EmbedFooter = InferOutput<typeof EmbedFooter>;
export const EmbedFooter = object({
	text: string(),
	icon_url: optional(Url),
	proxy_icon_url: optional(Url),
});

export type EmbedImage = InferOutput<typeof EmbedImage>;
export const EmbedImage = object({
	url: Url,
	proxy_url: optional(Url),
	width: optional(NonNegativeInteger),
	height: optional(NonNegativeInteger),
	content_type: optional(string()),
});

export type EmbedVideo = InferOutput<typeof EmbedVideo>;
export const EmbedVideo = object({
	url: optional(Url),
	proxy_url: optional(Url),
	width: optional(NonNegativeInteger),
	height: optional(NonNegativeInteger),
});

export type EmbedProvider = InferOutput<typeof EmbedProvider>;
export const EmbedProvider = object({
	name: optional(string()),
	url: optional(Url),
});

export type EmbedAuthor = InferOutput<typeof EmbedAuthor>;
export const EmbedAuthor = object({
	name: string(),
	url: optional(Url),
	icon_url: optional(Url),
	proxy_icon_url: optional(Url),
});

export type EmbedField = InferOutput<typeof EmbedField>;
export const EmbedField = object({
	name: string(),
	value: string(),
	inline: optional(boolean()),
});

export type Embed = InferOutput<typeof Embed>;
export const Embed = object({
	type: optional(picklist(['rich', 'image', 'video', 'gifv', 'article', 'link', 'poll_result'])),
	title: optional(string()),
	description: optional(string()),
	url: optional(Url),
	timestamp: optional(Timestamp),
	color: optional(pipe(number(), safeInteger(), minValue(0x00_00_00), maxValue(0xff_ff_ff))),
	footer: optional(EmbedFooter),
	image: optional(EmbedImage),
	thumbnail: optional(EmbedImage),
	video: optional(EmbedVideo),
	provider: optional(EmbedProvider),
	author: optional(EmbedAuthor),
	fields: optional(array(EmbedField)),
});
