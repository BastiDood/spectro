import type { InteractionApplicationCommandType } from '#lib/server/models/discord/interaction/application-command/base.ts';
import type { InteractionApplicationCommandChatInputOptionType } from '#lib/server/models/discord/interaction/application-command/chat-input/option/base.ts';
import type { MessageComponentButtonStyle } from '#lib/server/models/discord/message/component/button/base.ts';
import { Logger } from '#lib/server/telemetry/logger/index.ts';

const SERVICE_NAME = 'webhook.interaction.error';
const logger = Logger.byName(SERVICE_NAME);

export class UnexpectedApplicationCommandChatInputNameError extends Error {
	override name = 'UnexpectedApplicationCommandChatInputNameError';
	readonly commandName: string;

	constructor(commandName: string, options?: ErrorOptions) {
		super(`Unexpected application command chat input name: ${commandName}.`, options);
		this.commandName = commandName;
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
	readonly commandName: string;

	constructor(commandName: string, options?: ErrorOptions) {
		super(`Unexpected interaction application command message name: ${commandName}.`, options);
		this.commandName = commandName;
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
	readonly commandType: InteractionApplicationCommandType;

	constructor(commandType: InteractionApplicationCommandType, options?: ErrorOptions) {
		super(`Unexpected interaction application command type: ${commandType}.`, options);
		this.commandType = commandType;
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
	readonly argumentName: string;

	constructor(argumentName: string, options?: ErrorOptions) {
		super(`Unexpected setup argument: ${argumentName}.`, options);
		this.argumentName = argumentName;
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
	readonly optionType: InteractionApplicationCommandChatInputOptionType;

	constructor(
		optionType: InteractionApplicationCommandChatInputOptionType,
		options?: ErrorOptions,
	) {
		super(`Unexpected application command option type: ${optionType}.`, options);
		this.optionType = optionType;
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
	readonly code: number;

	constructor(code: number, options?: ErrorOptions) {
		super(`Unexpected Discord error code: ${code}.`, options);
		this.code = code;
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
	readonly style: MessageComponentButtonStyle;

	constructor(style: MessageComponentButtonStyle, options?: ErrorOptions) {
		super(`Unexpected message component button style: ${style}.`, options);
		this.style = style;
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
	readonly key: string;

	constructor(key: string, options?: ErrorOptions) {
		super(`Malformed custom ID contains key: ${key}.`, options);
		this.key = key;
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
