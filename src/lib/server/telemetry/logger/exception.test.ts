import { describe, expect, test } from 'vitest';

import { serializeErrorToException } from './exception.ts';

interface CharacterizedErrorOptions extends ErrorOptions {
	stack?: string;
}

class CharacterizedError extends Error {
	readonly requestId = 'request-1';
	readonly retryable = true;
	code?: string | number;

	constructor(
		name: string,
		message: string,
		{ stack, ...options }: CharacterizedErrorOptions = {},
	) {
		super(message, options);
		// eslint-disable-next-line unicorn/custom-error-definition -- Each case controls the serialized name.
		this.name = name;
		if (typeof stack === 'undefined') delete this.stack;
		else this.stack = stack;
	}
}

describe(serializeErrorToException, () => {
	test('serializes the outer identity and excludes unrelated error fields', () => {
		expect.hasAssertions();
		const error = new CharacterizedError('DiscordApiError', 'Discord rejected the request');
		const { code, ...identity } = serializeErrorToException(error);
		expect(code).toBeUndefined();
		expect(identity).toStrictEqual({
			name: 'DiscordApiError',
			message: 'Discord rejected the request',
		});
	});

	test.for([50_035, 'INVALID_FORM_BODY'])('preserves the outer code %s', code => {
		expect.hasAssertions();
		const error = new CharacterizedError('DiscordApiError', 'Request failed');
		error.code = code;

		expect(serializeErrorToException(error)).toMatchObject({ code });
	});

	test('omits stack when no error has a defined stack', () => {
		expect.hasAssertions();
		const cause = new CharacterizedError('CauseError', 'Cause failed');
		const error = new CharacterizedError('RequestError', 'Request failed', { cause });
		expect(serializeErrorToException(error)).not.toHaveProperty('stack');
	});

	test('preserves an empty outer stack', () => {
		expect.hasAssertions();
		const error = new CharacterizedError('RequestError', 'Request failed', { stack: '' });
		expect(serializeErrorToException(error)).toHaveProperty('stack', '');
	});

	test('joins cause stacks in outer-to-inner order with blank lines', () => {
		expect.hasAssertions();
		const rootCause = new CharacterizedError('NetworkError', 'Network failed', {
			stack: 'root stack',
		});
		const cause = new CharacterizedError('ApiError', 'API failed', {
			stack: 'cause stack',
			cause: rootCause,
		});
		const error = new CharacterizedError('RequestError', 'Request failed', {
			stack: 'outer stack',
			cause,
		});

		expect(serializeErrorToException(error)).toHaveProperty(
			'stack',
			'outer stack\n\ncause stack\n\nroot stack',
		);
	});

	test('continues through a stackless cause', () => {
		expect.hasAssertions();
		const rootCause = new CharacterizedError('NetworkError', 'Network failed', {
			stack: 'root stack',
		});
		const cause = new CharacterizedError('ApiError', 'API failed', { cause: rootCause });
		const error = new CharacterizedError('RequestError', 'Request failed', {
			stack: 'outer stack',
			cause,
		});
		expect(serializeErrorToException(error)).toHaveProperty(
			'stack',
			'outer stack\n\nroot stack',
		);
	});

	test('stops at a non-Error cause', () => {
		expect.hasAssertions();
		const error = new CharacterizedError('RequestError', 'Request failed', {
			stack: 'outer stack',
		});
		error.cause = { message: 'not an Error' };

		expect(serializeErrorToException(error)).toHaveProperty('stack', 'outer stack');
	});

	test('does not repeat a self-referential cause', () => {
		expect.hasAssertions();
		const error = new CharacterizedError('RequestError', 'Request failed', {
			stack: 'outer stack',
		});
		error.cause = error;

		expect(serializeErrorToException(error)).toHaveProperty('stack', 'outer stack');
	});

	test('stops at a repeated error in a longer cycle', () => {
		expect.hasAssertions();
		const first = new CharacterizedError('FirstError', 'First failed', {
			stack: 'first stack',
		});
		const second = new CharacterizedError('SecondError', 'Second failed', {
			stack: 'second stack',
			cause: first,
		});
		first.cause = second;
		const error = new CharacterizedError('OuterError', 'Outer failed', {
			stack: 'outer stack',
			cause: first,
		});

		expect(serializeErrorToException(error)).toHaveProperty(
			'stack',
			'outer stack\n\nfirst stack\n\nsecond stack',
		);
	});

	test('includes the outer error and 15 causes and omits the 16th', () => {
		expect.hasAssertions();
		let cause = new CharacterizedError('Cause17', 'Cause 17 failed', {
			stack: 'cause 17 stack',
		});
		for (let index = 16; index > 0; --index) {
			cause = new CharacterizedError(`Cause${index}`, `Cause ${index} failed`, {
				stack: `cause ${index} stack`,
				cause,
			});
		}

		const error = new CharacterizedError('OuterError', 'Outer failed', {
			stack: 'outer stack',
			cause,
		});
		const { stack } = serializeErrorToException(error);
		expect(stack).toContain('cause 15 stack');
		expect(stack).not.toContain('cause 16 stack');
		expect(stack?.match(/\n\n/gu)).toHaveLength(15);
	});

	test('preserves only the outer code', () => {
		expect.hasAssertions();
		const cause = new CharacterizedError('CauseError', 'Cause failed', {
			stack: 'cause stack',
		});
		cause.code = 'CAUSE_CODE';
		const error = new CharacterizedError('OuterError', 'Outer failed', {
			stack: 'outer stack',
			cause,
		});
		error.code = 'OUTER_CODE';

		expect(serializeErrorToException(error)).toHaveProperty('code', 'OUTER_CODE');
	});

	test('does not mutate the error chain', () => {
		expect.hasAssertions();
		const cause = new CharacterizedError('CauseError', 'Cause failed', {
			stack: 'cause stack',
		});
		const error = new CharacterizedError('OuterError', 'Outer failed', {
			stack: 'outer stack',
			cause,
		});
		serializeErrorToException(error);

		expect(error.cause).toBe(cause);
		expect(cause.cause).toBeUndefined();
		expect(error.stack).toBe('outer stack');
		expect(cause.stack).toBe('cause stack');
	});
});
