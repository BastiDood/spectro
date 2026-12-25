import { SPECTRO_DATABASE_DRIVER } from '$app/env/private';
import { OTLPLogExporter } from '@opentelemetry/exporter-logs-otlp-http';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-proto';
import { BatchLogRecordProcessor } from '@opentelemetry/sdk-logs';
import { BatchSpanProcessor } from '@opentelemetry/sdk-trace';
import { type InstrumentationOptionOrName, registerOTel } from '@vercel/otel';
import { InngestSpanProcessor } from 'inngest/experimental';

import { inngest } from '#lib/server/inngest/client/index.ts';

registerOTel({
	serviceName: 'spectro',
	instrumentations: await loadInstrumentations(),
	spanProcessors: [
		new BatchSpanProcessor({ exporter: new OTLPTraceExporter() }),
		new InngestSpanProcessor(inngest),
	],
	logRecordProcessors: [new BatchLogRecordProcessor({ exporter: new OTLPLogExporter() })],
});

async function loadInstrumentations(): Promise<InstrumentationOptionOrName[]> {
	if (SPECTRO_DATABASE_DRIVER !== 'pg') return [];

	const { PgInstrumentation } = await import('@opentelemetry/instrumentation-pg');
	return [new PgInstrumentation()];
}
