#!/usr/bin/env node
import { resolve } from 'node:path';
import { runner } from 'node-pg-migrate';
import { closePool, databaseUrl } from '../server/db.ts';
import { loadEnvFiles } from '../server/env.ts';

loadEnvFiles();

const direction = process.argv.includes('down') ? 'down' : 'up';

async function main(): Promise<void> {
  await runner({
    databaseUrl: databaseUrl(),
    dir: resolve(process.cwd(), 'server/migrations'),
    migrationsTable: 'pgmigrations',
    direction,
    count: direction === 'up' ? Infinity : 1,
    checkOrder: true,
  });
  await closePool();
}

main().catch((err) => {
  console.error('[migrate] failed:', err);
  process.exitCode = 1;
});
