import type { MigrationBuilder } from 'node-pg-migrate';

export function up(pgm: MigrationBuilder): void {
  pgm.addColumn('accounts', {
    role: { type: 'text', notNull: true, default: 'player', check: "role IN ('admin', 'player')" },
  });
}

export function down(pgm: MigrationBuilder): void {
  pgm.dropColumn('accounts', 'role');
}
