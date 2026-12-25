import type { InteractionApplicationCommandChatInputOptionType } from '#lib/server/models/discord/interaction/application-command/chat-input/option/base.ts';
import { Logger } from '#lib/server/telemetry/logger/index.ts';

const SERVICE_NAME = 'webhook.interaction.error';
const logger = Logger.byName(SERVICE_NAME);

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
