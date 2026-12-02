import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const migrationsDirectory = resolve(process.cwd(), 'prisma/migrations');
const schema = readFileSync(resolve(process.cwd(), 'prisma/schema.prisma'), 'utf8');
const migrationFile = '20261209000000_reverse_untracked_inventory_backfill/migration.sql';
const migration = readFileSync(resolve(migrationsDirectory, migrationFile), 'utf8');
const allMigrations = readdirSync(migrationsDirectory, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => readFileSync(resolve(migrationsDirectory, entry.name, 'migration.sql'), 'utf8'))
  .join('\n');

describe('inventory backfill migration/schema reconciliation', () => {
  it('keeps the applied marker in the Prisma Inventory model', () => {
    expect(schema).toMatch(
      /model Inventory \{[\s\S]*reservationBackfillCorrected\s+Boolean\s+@default\(false\)[\s\S]*\}/,
    );
  });

  it('keeps the marker that makes the corrective backfill idempotent', () => {
    expect(migration).toContain(
      'ADD COLUMN `reservationBackfillCorrected` BOOLEAN NOT NULL DEFAULT FALSE',
    );
    expect(migration).toContain('`reservationBackfillCorrected` = TRUE');
    expect(migration).toContain('`reservationBackfillCorrected` = FALSE');
  });

  it('never drops the marker in a later migration', () => {
    expect(allMigrations).not.toMatch(
      /DROP\s+COLUMN\s+`?reservationBackfillCorrected`?/i,
    );
  });
});
