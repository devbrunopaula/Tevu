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

test('RLS keeps Tenant A from Tenant B and blocks admin self-promotion', async () => {
    const db = new PGlite({ extensions: { pgcrypto } });
    try {
        await db.exec(readSql('supabase/tests/bootstrap_auth_stub.sql'));
        await db.exec(readSql('supabase/migrations/20261217183000_create_tenants.sql'));
        await db.exec(readSql('supabase/migrations/20261218043000_create_user_access.sql'));
        await db.exec(readSql('supabase/migrations/20261218210000_user_profile_theme.sql'));
        await db.exec(readSql('supabase/migrations/20261218220000_create_operators.sql'));
        await db.exec(readSql('supabase/tests/rls_user_access.sql'));

        const tenants = await db.query<{ n: number }>('SELECT count(*)::int AS n FROM public.tenants');
        const profiles = await db.query<{ n: number }>('SELECT count(*)::int AS n FROM public.user_profiles');
        assert.equal(tenants.rows[0]?.n, 0);
        assert.equal(profiles.rows[0]?.n, 0);
    } finally {
        await db.close();
    }
});

test('loads migration applies without the storage schema', async () => {
    const db = new PGlite({ extensions: { pgcrypto } });
    try {
        await db.exec(readSql('supabase/tests/bootstrap_auth_stub.sql'));
        await db.exec(readSql('supabase/migrations/20261217183000_create_tenants.sql'));
        await db.exec(readSql('supabase/migrations/20261218043000_create_user_access.sql'));
        await db.exec(readSql('supabase/migrations/20261218060000_create_loads_and_documents.sql'));
        await db.exec(readSql('supabase/migrations/20261218103000_dispatch_load_fields.sql'));
        await db.exec(readSql('supabase/migrations/20261218103000_dispatch_load_fields.sql'));

        const forced = await db.query<{ n: number }>(
            `SELECT count(*)::int AS n
             FROM pg_catalog.pg_class AS relation
             JOIN pg_catalog.pg_namespace AS namespace ON namespace.oid = relation.relnamespace
             WHERE namespace.nspname = 'public'
               AND relation.relname IN ('loads', 'load_documents')
               AND relation.relrowsecurity
               AND relation.relforcerowsecurity`,
        );
        const storage = await db.query<{ bucket: string | null }>("SELECT to_regclass('storage.buckets')::text AS bucket");
        const dispatch = await db.query<{ n: number }>(
            `SELECT count(*)::int AS n
             FROM information_schema.columns
             WHERE table_schema = 'public'
               AND table_name = 'loads'
               AND column_name IN ('agent_code', 'driver_name', 'dispatch_status', 'pickup_at', 'delivery_at')`,
        );
        assert.equal(forced.rows[0]?.n, 2);
        assert.equal(dispatch.rows[0]?.n, 5);
        assert.equal(storage.rows[0]?.bucket, null);
    } finally {
        await db.close();
    }
});

test('RLS isolates loads, documents, and storage between tenants', async () => {
    const db = new PGlite({ extensions: { pgcrypto } });
    try {
        await db.exec(readSql('supabase/tests/bootstrap_auth_stub.sql'));
        await db.exec(readSql('supabase/migrations/20261217183000_create_tenants.sql'));
        await db.exec(readSql('supabase/migrations/20261218043000_create_user_access.sql'));
        await db.exec(readSql('supabase/tests/storage_stub.sql'));
        await db.exec(readSql('supabase/migrations/20261218060000_create_loads_and_documents.sql'));
        await db.exec(readSql('supabase/migrations/20261218103000_dispatch_load_fields.sql'));
        await db.exec(readSql('supabase/migrations/20261218210000_user_profile_theme.sql'));
        await db.exec(readSql('supabase/migrations/20261218220000_create_operators.sql'));
        await db.exec(readSql('supabase/tests/rls_loads.sql'));

        const loads = await db.query<{ n: number }>('SELECT count(*)::int AS n FROM public.loads');
        assert.equal(loads.rows[0]?.n, 0);
    } finally {
        await db.close();
    }
});

test('account settings migration applies without the storage schema', async () => {
    const db = new PGlite({ extensions: { pgcrypto } });
    try {
        await db.exec(readSql('supabase/tests/bootstrap_auth_stub.sql'));
        await db.exec(readSql('supabase/migrations/20261217183000_create_tenants.sql'));
        await db.exec(readSql('supabase/migrations/20261218043000_create_user_access.sql'));
        await db.exec(readSql('supabase/migrations/20261218210000_user_profile_theme.sql'));
        await db.exec(readSql('supabase/migrations/20261219020000_account_settings_profile.sql'));
        await db.exec(readSql('supabase/migrations/20261219020000_account_settings_profile.sql'));
        await db.exec(readSql('supabase/migrations/20261219030000_fix_avatars_storage_rls.sql'));
        await db.exec(readSql('supabase/migrations/20261219030000_fix_avatars_storage_rls.sql'));

        const columns = await db.query<{ n: number }>(
            `SELECT count(*)::int AS n
             FROM information_schema.columns
             WHERE table_schema = 'public'
               AND table_name = 'user_profiles'
               AND column_name IN (
                 'avatar_path',
                 'address',
                 'location',
                 'country',
                 'language',
                 'hide_left_nav',
                 'email_notifications',
                 'settlement_alerts',
                 'compliance_reminders',
                 'maintenance_reminders'
               )`,
        );
        const storage = await db.query<{ bucket: string | null }>("SELECT to_regclass('storage.buckets')::text AS bucket");
        assert.equal(columns.rows[0]?.n, 10);
        assert.equal(storage.rows[0]?.bucket, null);
    } finally {
        await db.close();
    }
});

test('avatars stay in the signed-in user folder', async () => {
    const db = new PGlite({ extensions: { pgcrypto } });
    try {
        await db.exec(readSql('supabase/tests/bootstrap_auth_stub.sql'));
        await db.exec(readSql('supabase/migrations/20261217183000_create_tenants.sql'));
        await db.exec(readSql('supabase/migrations/20261218043000_create_user_access.sql'));
        await db.exec(readSql('supabase/migrations/20261218210000_user_profile_theme.sql'));
        await db.exec(readSql('supabase/tests/storage_stub.sql'));
        await db.exec(readSql('supabase/migrations/20261219020000_account_settings_profile.sql'));
        await db.exec(readSql('supabase/migrations/20261219030000_fix_avatars_storage_rls.sql'));
        await db.exec(readSql('supabase/tests/rls_avatars.sql'));

        const profiles = await db.query<{ n: number }>('SELECT count(*)::int AS n FROM public.user_profiles');
        assert.equal(profiles.rows[0]?.n, 0);
    } finally {
        await db.close();
    }
});

test('operator migration applies without the storage schema', async () => {
    const db = new PGlite({ extensions: { pgcrypto } });
    try {
        await db.exec(readSql('supabase/tests/bootstrap_auth_stub.sql'));
        await db.exec(readSql('supabase/migrations/20261217183000_create_tenants.sql'));
        await db.exec(readSql('supabase/migrations/20261218043000_create_user_access.sql'));
        await db.exec(readSql('supabase/migrations/20261218210000_user_profile_theme.sql'));
        await db.exec(readSql('supabase/migrations/20261218060000_create_loads_and_documents.sql'));
        await db.exec(readSql('supabase/migrations/20261218103000_dispatch_load_fields.sql'));
        await db.exec(readSql('supabase/migrations/20261218220000_create_operators.sql'));

        const forced = await db.query<{ n: number }>(
            `SELECT count(*)::int AS n
             FROM pg_catalog.pg_class AS relation
             JOIN pg_catalog.pg_namespace AS namespace ON namespace.oid = relation.relnamespace
             WHERE namespace.nspname = 'public'
               AND relation.relname IN (
                 'operators',
                 'operator_certifications',
                 'operator_preferences',
                 'operator_documents',
                 'operator_fleet_history'
               )
               AND relation.relrowsecurity
               AND relation.relforcerowsecurity`,
        );
        const tenantColumn = await db.query<{ n: number }>(
            `SELECT count(*)::int AS n
             FROM information_schema.columns
             WHERE table_schema = 'public'
               AND table_name = 'operators'
               AND column_name = 'tenant_id'`,
        );
        const drives = await db.query<{ n: number }>(
            `SELECT count(*)::int AS n
             FROM information_schema.columns
             WHERE table_schema = 'public'
               AND table_name = 'user_profiles'
               AND column_name = 'drives'`,
        );
        const storage = await db.query<{ bucket: string | null }>("SELECT to_regclass('storage.buckets')::text AS bucket");
        assert.equal(forced.rows[0]?.n, 5);
        assert.equal(tenantColumn.rows[0]?.n, 0);
        assert.equal(drives.rows[0]?.n, 1);
        assert.equal(storage.rows[0]?.bucket, null);
    } finally {
        await db.close();
    }
});

test('RLS isolates operator records, fleet history, and private documents', async () => {
    const db = new PGlite({ extensions: { pgcrypto } });
    try {
        await db.exec(readSql('supabase/tests/bootstrap_auth_stub.sql'));
        await db.exec(readSql('supabase/migrations/20261217183000_create_tenants.sql'));
        await db.exec(readSql('supabase/migrations/20261218043000_create_user_access.sql'));
        await db.exec(readSql('supabase/migrations/20261218210000_user_profile_theme.sql'));
        await db.exec(readSql('supabase/tests/storage_stub.sql'));
        await db.exec(readSql('supabase/migrations/20261218060000_create_loads_and_documents.sql'));
        await db.exec(readSql('supabase/migrations/20261218103000_dispatch_load_fields.sql'));
        await db.exec(readSql('supabase/migrations/20261218220000_create_operators.sql'));
        await db.exec(readSql('supabase/tests/rls_operators.sql'));

        const operators = await db.query<{ n: number }>('SELECT count(*)::int AS n FROM public.operators');
        const documents = await db.query<{ n: number }>('SELECT count(*)::int AS n FROM public.operator_documents');
        assert.equal(operators.rows[0]?.n, 0);
        assert.equal(documents.rows[0]?.n, 0);
    } finally {
        await db.close();
    }
});
