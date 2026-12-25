import type { InteractionApplicationCommandType } from '#lib/server/models/discord/interaction/application-command/base.ts';
import type { InteractionApplicationCommandChatInputOptionType } from '#lib/server/models/discord/interaction/application-command/chat-input/option/base.ts';
import type { MessageComponentButtonStyle } from '#lib/server/models/discord/message/component/button/base.ts';
import { Logger } from '#lib/server/telemetry/logger/index.ts';

const SERVICE_NAME = 'webhook.interaction.error';
const logger = Logger.byName(SERVICE_NAME);

export class UnexpectedApplicationCommandChatInputNameError extends Error {
	override name = 'UnexpectedApplicationCommandChatInputNameError';

	constructor(public readonly commandName: string) {
		super(`Unexpected application command chat input name: ${commandName}.`);
	}

	static throwNew(commandName: string): never {
		const error = new UnexpectedApplicationCommandChatInputNameError(commandName);
		logger.error(
			error.message,
			'spectro.discord.interaction.command_chat_input.unexpected.exception',
			{ attributes: { 'spectro.discord.command.name': error.commandName }, error },
		);
		throw error;
	}
}

export class UnexpectedApplicationCommandMessageNameError extends Error {
	override name = 'UnexpectedApplicationCommandMessageNameError';

	constructor(public readonly commandName: string) {
		super(`Unexpected interaction application command message name: ${commandName}.`);
	}

	static throwNew(commandName: string): never {
		const error = new UnexpectedApplicationCommandMessageNameError(commandName);
		logger.error(
			error.message,
			'spectro.discord.interaction.command_message.unexpected.exception',
			{ attributes: { 'spectro.discord.command.name': error.commandName }, error },
		);
		throw error;
	}
}

export class UnexpectedApplicationCommandTypeError extends Error {
	override name = 'UnexpectedApplicationCommandTypeError';

	constructor(public readonly commandType: InteractionApplicationCommandType) {
		super(`Unexpected interaction application command type: ${commandType}.`);
	}

	static throwNew(commandType: InteractionApplicationCommandType): never {
		const error = new UnexpectedApplicationCommandTypeError(commandType);
		logger.error(
			error.message,
			'spectro.discord.interaction.command_type.unexpected.exception',
			{ attributes: { 'spectro.discord.command.type': error.commandType }, error },
		);
		throw error;
	}
}

export class UnexpectedSetupArgumentError extends Error {
	override name = 'UnexpectedSetupArgumentError';

	constructor(public readonly argumentName: string) {
		super(`Unexpected setup argument: ${argumentName}.`);
	}

	static throwNew(argumentName: string): never {
		const error = new UnexpectedSetupArgumentError(argumentName);
		logger.error(
			error.message,
			'spectro.discord.interaction.setup_argument.unexpected.exception',
			{ attributes: { 'spectro.discord.setup_argument.name': error.argumentName }, error },
		);
		throw error;
	}
}

export class UnexpectedSetupOptionTypeError extends Error {
	override name = 'UnexpectedSetupOptionTypeError';

	constructor(public readonly optionType: InteractionApplicationCommandChatInputOptionType) {
		super(`Unexpected application command option type: ${optionType}.`);
	}

	static throwNew(optionType: InteractionApplicationCommandChatInputOptionType): never {
		const error = new UnexpectedSetupOptionTypeError(optionType);
		logger.error(
			error.message,
			'spectro.discord.interaction.command_option_type.unexpected.exception',
			{ attributes: { 'spectro.discord.command_option.type': error.optionType }, error },
		);
		throw error;
	}
}

export class UnexpectedDiscordErrorCodeError extends Error {
	override name = 'UnexpectedDiscordErrorCodeError';

	constructor(public readonly code: number) {
		super(`Unexpected Discord error code: ${code}.`);
	}

	static throwNew(code: number): never {
		const error = new UnexpectedDiscordErrorCodeError(code);
		logger.error(
			error.message,
			'spectro.discord.interaction.discord_error_code.unexpected.exception',
			{ attributes: { 'spectro.discord.error.code': error.code }, error },
		);
		throw error;
	}
}

export class UnexpectedMessageComponentButtonStyleError extends Error {
	override name = 'UnexpectedMessageComponentButtonStyleError';

	constructor(public readonly style: MessageComponentButtonStyle) {
		super(`Unexpected message component button style: ${style}.`);
	}

	static throwNew(style: MessageComponentButtonStyle): never {
		const error = new UnexpectedMessageComponentButtonStyleError(style);
		logger.error(
			error.message,
			'spectro.discord.interaction.message_component_button_style.unexpected.exception',
			{
				attributes: { 'spectro.discord.message_component_button.style': error.style },
				error,
			},
		);
		throw error;
	}
}

export class MalformedCustomIdFormatError extends Error {
	override name = 'MalformedCustomIdFormatError';

	constructor(public readonly key: string) {
		super(`Malformed custom ID contains key: ${key}.`);
	}

	static throwNew(key: string): never {
		const error = new MalformedCustomIdFormatError(key);
		logger.error(error.message, 'spectro.discord.interaction.custom_id.malformed.exception', {
			attributes: { 'spectro.discord.custom_id.key': error.key },
			error,
		});
		throw error;
	}
}
