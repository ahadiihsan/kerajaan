import type { ColumnDefinitions, MigrationBuilder } from 'node-pg-migrate';

export const shorthands: ColumnDefinitions = {
  id: { type: 'uuid', primaryKey: true },
  createdAt: { type: 'timestamptz', notNull: true, default: 'now()' },
};

export async function up(pgm: MigrationBuilder): Promise<void> {
  pgm.createTable(
    'accounts',
    {
      id: { type: 'uuid', primaryKey: true },
      username: { type: 'text', notNull: true, unique: true },
      display_name: { type: 'text', notNull: true },
      password_hash: { type: 'text', notNull: true },
      gender: { type: 'text', notNull: true, check: "gender IN ('female', 'male', 'other')" },
      look: { type: 'jsonb', notNull: true },
      createdAt: 'createdAt',
    },
    { comment: 'Registered traveler accounts (email deliberately deferred; username is the login handle).' }
  );

  pgm.createTable(
    'sessions',
    {
      token_hash: { type: 'text', primaryKey: true },
      account_id: {
        type: 'uuid',
        notNull: true,
        references: 'accounts',
        onDelete: 'CASCADE',
      },
      createdAt: 'createdAt',
      expires_at: { type: 'timestamptz', notNull: true },
    },
    { comment: 'Opaque server-side login sessions; only the SHA-256 of each bearer token is stored.' }
  );

  pgm.createIndex('sessions', 'account_id', { name: 'sessions_account_id_idx' });
  pgm.createIndex('sessions', 'expires_at', { name: 'sessions_expires_at_idx' });
}

export async function down(pgm: MigrationBuilder): Promise<void> {
  pgm.dropTable('sessions');
  pgm.dropTable('accounts');
}
