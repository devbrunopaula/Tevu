import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';

const root = process.cwd();

function read(relativePath: string) {
    return readFileSync(path.join(root, relativePath), 'utf8');
}

test('GPS breadcrumb migration is idempotent and isolates tenants', async () => {
    const db = new PGlite({ extensions: { pgcrypto } });
    try {
        await db.exec(read('supabase/tests/bootstrap_auth_stub.sql'));
        await db.exec(read('supabase/migrations/20261217183000_create_tenants.sql'));
        await db.exec(read('supabase/migrations/20261218043000_create_user_access.sql'));
        await db.exec(read('supabase/migrations/20271227120000_create_gps_breadcrumbs.sql'));
        await db.exec(read('supabase/migrations/20271227120000_create_gps_breadcrumbs.sql'));
        await db.exec(read('supabase/tests/rls_gps_breadcrumbs.sql'));
        const forced = await db.query<{ n: number }>(
            `SELECT count(*)::int AS n
             FROM pg_catalog.pg_class AS relation
             JOIN pg_catalog.pg_namespace AS namespace ON namespace.oid = relation.relnamespace
             WHERE namespace.nspname = 'public'
               AND relation.relname IN ('gps_breadcrumbs', 'ifta_trip_odometers')
               AND relation.relrowsecurity
               AND relation.relforcerowsecurity`,
        );
        assert.equal(forced.rows[0]?.n, 2);
        const indexes = await db.query<{ n: number }>(
            `SELECT count(*)::int AS n FROM pg_catalog.pg_indexes
             WHERE schemaname = 'public' AND tablename = 'gps_breadcrumbs'`,
        );
        assert.ok((indexes.rows[0]?.n ?? 0) >= 3);
    } finally {
        await db.close();
    }
});
