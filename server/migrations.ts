import { resolve } from 'node:path';
import { runner } from 'node-pg-migrate';
import { databaseUrl } from './db';

export async function runMigrations(): Promise<void> {
  await runner({
    databaseUrl: databaseUrl(),
    dir: resolve(process.cwd(), 'server/migrations'),
    migrationsTable: 'pgmigrations',
    direction: 'up',
    checkOrder: true,
  });
}
