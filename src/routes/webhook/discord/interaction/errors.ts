import type { InteractionApplicationCommandType } from '#lib/server/models/discord/interaction/application-command/base.ts';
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
