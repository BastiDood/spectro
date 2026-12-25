import { ok } from 'node:assert/strict';
import { env } from 'node:process';

import { defineConfig } from 'drizzle-kit';

ok(typeof env.POSTGRES_DATABASE_URL !== 'undefined', 'missing postgresql database url');

export default defineConfig({
	dialect: 'postgresql',
	schema: './src/lib/server/database/models/schema.ts',
	schemaFilter: ['app'],
	dbCredentials: { url: env.POSTGRES_DATABASE_URL },
});
