import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';

const root = process.cwd();

function readSql(relativePath: string) {
    return readFileSync(path.join(root, relativePath), 'utf8');
}

test('RLS isolates API keys and usage between companies', async () => {
    const db = new PGlite({ extensions: { pgcrypto } });
    try {
        await db.exec(readSql('supabase/tests/bootstrap_auth_stub.sql'));
        await db.exec(readSql('supabase/migrations/20261217183000_create_tenants.sql'));
        await db.exec(readSql('supabase/migrations/20261218043000_create_user_access.sql'));
        await db.exec(readSql('supabase/migrations/20270101120000_public_api_v1.sql'));
        await db.exec(readSql('supabase/tests/rls_public_api.sql'));

        const keys = await db.query<{ n: number }>('SELECT count(*)::int AS n FROM public.api_keys');
        assert.equal(keys.rows[0]?.n, 0);
    } finally {
        await db.close();
    }
});
