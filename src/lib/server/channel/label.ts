import { escapeMarkdown } from '@discordjs/formatters';

export const LINE_BREAK = /[\r\n\u{2028}\u{2029}]/u;

export function escapeMetadata(value: string) {
	return escapeMarkdown(value, {
		heading: true,
		bulletedList: true,
		numberedList: true,
		maskedLink: false,
	}).replaceAll(/[<>[]/gu, '\\$&');
}
