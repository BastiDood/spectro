import { version } from '$app/env';
import {
	type AnyValueMap,
	type Logger as OTelLogger,
	type LogRecord,
	logs,
	SeverityNumber,
} from '@opentelemetry/api-logs';
import {
	ATTR_EXCEPTION_MESSAGE,
	ATTR_EXCEPTION_STACKTRACE,
	ATTR_EXCEPTION_TYPE,
} from '@opentelemetry/semantic-conventions';

import { serializeErrorToException } from './exception.ts';

export interface LogDetails {
	attributes?: AnyValueMap;
	error?: Error;
}

export class Logger {
	readonly #logger: OTelLogger;

	constructor(logger: OTelLogger) {
		this.#logger = logger;
	}

	static byName(name: string) {
		return new Logger(logs.getLogger(name, version));
	}

	trace(body: string, eventName: string, details?: LogDetails) {
		this.#logger.emit(Logger.#createLogRecord(SeverityNumber.TRACE, body, eventName, details));
	}

	debug(body: string, eventName: string, details?: LogDetails) {
		this.#logger.emit(Logger.#createLogRecord(SeverityNumber.DEBUG, body, eventName, details));
	}

	info(body: string, eventName: string, details?: LogDetails) {
		this.#logger.emit(Logger.#createLogRecord(SeverityNumber.INFO, body, eventName, details));
	}

	warn(body: string, eventName: string, details?: LogDetails) {
		this.#logger.emit(Logger.#createLogRecord(SeverityNumber.WARN, body, eventName, details));
	}

	error(body: string, eventName: string, details?: LogDetails) {
		this.#logger.emit(Logger.#createLogRecord(SeverityNumber.ERROR, body, eventName, details));
	}

	fatal(body: string, eventName: string, details?: LogDetails) {
		this.#logger.emit(Logger.#createLogRecord(SeverityNumber.FATAL, body, eventName, details));
	}

	static #createLogRecord(
		severityNumber: SeverityNumber,
		body: string,
		eventName: string,
		{ attributes, error }: LogDetails = {},
	) {
		const logRecord: LogRecord = {
			severityNumber,
			severityText: SeverityNumber[severityNumber],
			body,
			eventName,
		};
		if (typeof attributes !== 'undefined') logRecord.attributes = attributes;
		if (typeof error !== 'undefined') {
			// The logger bundled by `@vercel/otel` reads exception attributes directly.
			const { name, message, stack } = serializeErrorToException(error);
			logRecord.attributes = {
				...attributes,
				[ATTR_EXCEPTION_TYPE]: name,
				[ATTR_EXCEPTION_MESSAGE]: message,
			};
			if (typeof stack !== 'undefined') {
				logRecord.attributes[ATTR_EXCEPTION_STACKTRACE] = stack;
			}
		}

		return logRecord;
	}
}
