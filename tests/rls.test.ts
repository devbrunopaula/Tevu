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

test('authenticated profile grants keep phone and location, and an owner update persists them', async () => {
    const db = new PGlite({ extensions: { pgcrypto } });
    try {
        await db.exec(readSql('supabase/tests/bootstrap_auth_stub.sql'));
        await db.exec(readSql('supabase/migrations/20261217183000_create_tenants.sql'));
        await db.exec(readSql('supabase/migrations/20261218043000_create_user_access.sql'));
        await db.exec(readSql('supabase/migrations/20261218210000_user_profile_theme.sql'));
        await db.exec(readSql('supabase/migrations/20261218220000_create_operators.sql'));
        await db.exec(readSql('supabase/migrations/20261219020000_account_settings_profile.sql'));

        const grants = await db.query<{ column_name: string }>(
            `SELECT column_name
             FROM information_schema.column_privileges
             WHERE table_schema = 'public'
               AND table_name = 'user_profiles'
               AND grantee = 'authenticated'
               AND privilege_type = 'UPDATE'
               AND column_name IN (
                 'full_name', 'phone', 'address', 'location', 'country', 'avatar_path',
                 'theme', 'language', 'hide_left_nav', 'email_notifications',
                 'settlement_alerts', 'compliance_reminders', 'maintenance_reminders'
               )`,
        );
        const granted = new Set(grants.rows.map((row) => row.column_name));
        for (const column of [
            'full_name',
            'phone',
            'address',
            'location',
            'country',
            'avatar_path',
            'theme',
            'language',
            'hide_left_nav',
            'email_notifications',
            'settlement_alerts',
            'compliance_reminders',
            'maintenance_reminders',
        ]) {
            assert.equal(granted.has(column), true, column);
        }

        await db.exec(`
          BEGIN;
          INSERT INTO auth.users (id, email, raw_user_meta_data)
          VALUES ('00000000-0000-4000-8000-0000000000a1', 'owner-a@dashve.test', '{"full_name":"Owner A"}'::jsonb);
          SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
          SET LOCAL ROLE authenticated;
          UPDATE public.user_profiles
          SET full_name = 'Ada Owner',
              phone = '(555) 123-4567',
              address = '2249 Caynor Circle',
              location = 'Jacksonville, FL',
              country = 'United States',
              avatar_path = '00000000-0000-4000-8000-0000000000a1/avatar.png',
              theme = 'dark',
              language = 'pt',
              hide_left_nav = true,
              email_notifications = false,
              settlement_alerts = false,
              compliance_reminders = false,
              maintenance_reminders = true
          WHERE id = auth.uid();
          UPDATE public.user_profiles
          SET email_notifications = true
          WHERE id = auth.uid();
          DO $$
          BEGIN
            IF (
              SELECT count(*)
              FROM public.user_profiles
              WHERE id = auth.uid()
                AND full_name = 'Ada Owner'
                AND phone = '(555) 123-4567'
                AND address = '2249 Caynor Circle'
                AND location = 'Jacksonville, FL'
                AND country = 'United States'
                AND avatar_path = '00000000-0000-4000-8000-0000000000a1/avatar.png'
                AND theme = 'dark'
                AND language = 'pt'
                AND hide_left_nav = true
                AND email_notifications = true
                AND settlement_alerts = false
                AND compliance_reminders = false
                AND maintenance_reminders = true
            ) <> 1 THEN
              RAISE EXCEPTION 'profile and preference columns did not persist';
            END IF;
          END $$;
          ROLLBACK;
        `);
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
