import { Logger } from '#lib/server/telemetry/logger/index.ts';

const logger = Logger.byName('database.errors');

export class UnexpectedRowCountDatabaseError extends Error {
	override name = 'UnexpectedRowCountDatabaseError';
	readonly count: number | undefined;

	constructor(count: number | undefined, options?: ErrorOptions) {
		super(`Database mutation returned unexpected row count ${String(count)}.`, options);
		this.count = count;
	}

	static throwNew(count?: number): never {
		const error = new UnexpectedRowCountDatabaseError(count);

		if (typeof count === 'undefined') {
			logger.error(error.message, 'spectro.database.row_count_unexpected.exception', {
				error,
			});
		} else {
			logger.error(error.message, 'spectro.database.row_count_unexpected.exception', {
				attributes: {
					'spectro.database.affected_row_count': count,
				},
				error,
			});
		}
		throw error;
	}
}
