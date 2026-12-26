import { Logger } from '#lib/server/telemetry/logger/index.ts';

const SERVICE_NAME = 'lib.assert';
const logger = Logger.byName(SERVICE_NAME);

export class UnreachableCodeError extends Error {
	override name = 'UnreachableCodeError';

	constructor() {
		super('unreachable code');
	}

	static throwNew(): never {
		const error = new UnreachableCodeError();
		logger.error(error.message, 'spectro.assertion.unreachable_code.exception', { error });
		throw error;
	}
}

export class AssertionError extends Error {
	override name = 'AssertionError';

	static throwNew(message = 'assertion failed'): never {
		const error = new AssertionError(message);
		logger.error(error.message, 'spectro.assertion.failed.exception', { error });
		throw error;
	}
}

/** @throws {AssertionError} If `values` has no element or more than one. */
export function assertSingle<T>(values: T[]) {
	return assertDefined(assertOptional(values));
}

/** @throws {AssertionError} If `value` is `undefined`. */
export function assertDefined<T>(value?: T) {
	if (typeof value === 'undefined') AssertionError.throwNew('value must be defined');

	return value;
}

/** @throws {AssertionError} If `values` has more than one element. */
export function assertOptional<T>([value, ...values]: T[]) {
	if (values.length > 0) AssertionError.throwNew('expected at most one value');

	return value;
}
