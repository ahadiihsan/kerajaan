import type { MigrationBuilder } from 'node-pg-migrate';

export function up(pgm: MigrationBuilder): void {
  pgm.alterColumn('accounts', 'gender', { notNull: false });
  pgm.alterColumn('accounts', 'look', { notNull: false });
}

export function down(pgm: MigrationBuilder): void {
  pgm.sql("UPDATE accounts SET gender = 'other' WHERE gender IS NULL");
  pgm.sql(`UPDATE accounts SET look = '{"skin":"#c68a5e","hair":"#3b2416","shirt":"#3f91a0","pants":"#333a54","hatCol":"#274c69"}' WHERE look IS NULL`);
  pgm.alterColumn('accounts', 'gender', { notNull: true });
  pgm.alterColumn('accounts', 'look', { notNull: true });
}
