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
        await db.exec(readSql('supabase/migrations/20271221120000_load_detail_timestamps.sql'));
        await db.exec(readSql('supabase/migrations/20271221120000_load_detail_timestamps.sql'));
        await db.exec(readSql('supabase/migrations/20271222120000_loads_create_drafts_hazmat_deadhead.sql'));
        await db.exec(readSql('supabase/migrations/20271222120000_loads_create_drafts_hazmat_deadhead.sql'));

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
               AND column_name IN ('agent_code', 'driver_name', 'dispatch_status', 'pickup_at', 'delivery_at', 'picked_up_at', 'delivered_at', 'hazmat', 'deadhead_miles')`,
        );
        assert.equal(forced.rows[0]?.n, 2);
        assert.equal(dispatch.rows[0]?.n, 9);
        assert.equal(storage.rows[0]?.bucket, null);
    } finally {
        await db.close();
    }
});

test('RLS isolates inbound email tables between tenants', async () => {
    const db = new PGlite({ extensions: { pgcrypto } });
    try {
        await db.exec(readSql('supabase/tests/bootstrap_auth_stub.sql'));
        await db.exec(readSql('supabase/migrations/20261217183000_create_tenants.sql'));
        await db.exec(readSql('supabase/migrations/20261218043000_create_user_access.sql'));
        await db.exec(readSql('supabase/migrations/20261218060000_create_loads_and_documents.sql'));
        await db.exec(readSql('supabase/migrations/20261218103000_dispatch_load_fields.sql'));
        await db.exec(readSql('supabase/migrations/20261231120000_mailgun_inbound_email.sql'));

        const legacyTenantId = '00000000-0000-4000-8000-0000000000c1';
        await db.exec(
            `INSERT INTO public.tenants (id, name, slug) VALUES ('${legacyTenantId}', 'Legacy Inbound Freight', 'legacy-inbound');`,
        );
        const legacyToken = await db.query<{ token: string }>(
            `SELECT token FROM public.tenant_inbound_addresses WHERE tenant_id = '${legacyTenantId}'`,
        );
        assert.match(legacyToken.rows[0]?.token ?? '', /^[0-9a-f]{24}$/);

        await db.exec(readSql('supabase/migrations/20261231130000_tenant_inbound_slug_email.sql'));
        await db.exec(readSql('supabase/migrations/20261231140000_inbound_email_dedupe_revisions.sql'));

        const migratedToken = await db.query<{ token: string }>(
            `SELECT token FROM public.tenant_inbound_addresses WHERE tenant_id = '${legacyTenantId}'`,
        );
        assert.doesNotMatch(migratedToken.rows[0]?.token ?? '', /^[0-9a-f]{24}$/);
        assert.match(migratedToken.rows[0]?.token ?? '', /^legacy-inbound-[a-z0-9]{4}$/);

        await assert.rejects(
            () =>
                db.exec(
                    `INSERT INTO public.tenant_inbound_addresses (tenant_id, purpose, active, token)
                     VALUES ('${legacyTenantId}', 'rate_confirmations', false, 'bad-token');`,
                ),
            /tenant_inbound_addresses_token_check|check constraint/i,
        );

        await db.exec(readSql('supabase/tests/rls_inbound_email.sql'));

        const events = await db.query<{ n: number }>('SELECT count(*)::int AS n FROM public.inbound_email_events');
        assert.equal(events.rows[0]?.n, 0);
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
        await db.exec(readSql('supabase/migrations/20271221120000_load_detail_timestamps.sql'));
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

test('profile field migration is idempotent and backfills city from location', async () => {
    const db = new PGlite({ extensions: { pgcrypto } });
    try {
        await db.exec(readSql('supabase/tests/bootstrap_auth_stub.sql'));
        await db.exec(readSql('supabase/migrations/20261217183000_create_tenants.sql'));
        await db.exec(readSql('supabase/migrations/20261218043000_create_user_access.sql'));
        await db.exec(readSql('supabase/migrations/20261218210000_user_profile_theme.sql'));
        await db.exec(readSql('supabase/migrations/20261219020000_account_settings_profile.sql'));
        await db.exec(`
          INSERT INTO auth.users (id, email, raw_user_meta_data)
          VALUES ('00000000-0000-4000-8000-0000000000c1', 'city@dashve.test', '{"full_name":"City Owner"}'::jsonb);
          UPDATE public.user_profiles SET location = 'Fort Lauderdale, FL' WHERE id = '00000000-0000-4000-8000-0000000000c1';
        `);
        await db.exec(readSql('supabase/migrations/20261219050000_add_profile_fields_and_layout_preferences.sql'));
        await db.exec(readSql('supabase/migrations/20261219050000_add_profile_fields_and_layout_preferences.sql'));

        const columns = await db.query<{ n: number }>(
            `SELECT count(*)::int AS n
             FROM information_schema.columns
             WHERE table_schema = 'public'
               AND table_name = 'user_profiles'
               AND column_name IN (
                 'display_name', 'city', 'zip_code', 'company_name', 'unit_number', 'trailer_number',
                 'navigation_position', 'layout_style', 'direction', 'navbar_type', 'router_transition'
               )`,
        );
        const city = await db.query<{ city: string | null }>(`SELECT city FROM public.user_profiles WHERE id = '00000000-0000-4000-8000-0000000000c1'`);
        const theme = await db.query<{ def: string }>(
            `SELECT pg_get_constraintdef(oid) AS def
             FROM pg_constraint
             WHERE conname = 'user_profiles_theme_check'
               AND conrelid = 'public.user_profiles'::regclass`,
        );
        assert.equal(columns.rows[0]?.n, 11);
        assert.equal(city.rows[0]?.city, 'Fort Lauderdale, FL');
        assert.match(theme.rows[0]?.def ?? '', /system/);
    } finally {
        await db.close();
    }
});

test('an authenticated user can update their profile and layout preferences and cannot update another user', async () => {
    const db = new PGlite({ extensions: { pgcrypto } });
    try {
        await db.exec(readSql('supabase/tests/bootstrap_auth_stub.sql'));
        await db.exec(readSql('supabase/migrations/20261217183000_create_tenants.sql'));
        await db.exec(readSql('supabase/migrations/20261218043000_create_user_access.sql'));
        await db.exec(readSql('supabase/migrations/20261218210000_user_profile_theme.sql'));
        await db.exec(readSql('supabase/migrations/20261219020000_account_settings_profile.sql'));
        await db.exec(readSql('supabase/migrations/20261219050000_add_profile_fields_and_layout_preferences.sql'));

        const grants = await db.query<{ column_name: string }>(
            `SELECT column_name
             FROM information_schema.column_privileges
             WHERE table_schema = 'public'
               AND table_name = 'user_profiles'
               AND grantee = 'authenticated'
               AND privilege_type = 'UPDATE'
               AND column_name IN (
                 'display_name', 'city', 'zip_code', 'company_name', 'unit_number', 'trailer_number',
                 'navigation_position', 'layout_style', 'direction', 'navbar_type', 'router_transition', 'theme'
               )`,
        );
        const granted = new Set(grants.rows.map((row) => row.column_name));
        for (const column of [
            'display_name',
            'city',
            'zip_code',
            'company_name',
            'unit_number',
            'trailer_number',
            'navigation_position',
            'layout_style',
            'direction',
            'navbar_type',
            'router_transition',
            'theme',
        ]) {
            assert.equal(granted.has(column), true, column);
        }

        await db.exec(`
          BEGIN;
          INSERT INTO auth.users (id, email, raw_user_meta_data)
          VALUES
            ('00000000-0000-4000-8000-0000000000a1', 'owner-a@dashve.test', '{"full_name":"Owner A"}'::jsonb),
            ('00000000-0000-4000-8000-0000000000b2', 'owner-b@dashve.test', '{"full_name":"Owner B"}'::jsonb);
          SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
          SET LOCAL ROLE authenticated;
          UPDATE public.user_profiles
          SET display_name = 'Ada',
              city = 'Jacksonville, FL',
              zip_code = '32202',
              company_name = 'Ada Freight',
              unit_number = '4120',
              trailer_number = 'TRL-8821',
              theme = 'system',
              navigation_position = 'horizontal',
              layout_style = 'boxed-layout',
              direction = 'rtl',
              navbar_type = 'navbar-floating',
              router_transition = 'animate__zoomIn'
          WHERE id = auth.uid();
          UPDATE public.user_profiles
          SET display_name = 'Stolen',
              city = 'Nowhere',
              theme = 'dark',
              navigation_position = 'vertical'
          WHERE id = '00000000-0000-4000-8000-0000000000b2';
          RESET ROLE;
          DO $$
          BEGIN
            IF (
              SELECT count(*)
              FROM public.user_profiles
              WHERE id = '00000000-0000-4000-8000-0000000000a1'
                AND display_name = 'Ada'
                AND city = 'Jacksonville, FL'
                AND zip_code = '32202'
                AND company_name = 'Ada Freight'
                AND unit_number = '4120'
                AND trailer_number = 'TRL-8821'
                AND theme = 'system'
                AND navigation_position = 'horizontal'
                AND layout_style = 'boxed-layout'
                AND direction = 'rtl'
                AND navbar_type = 'navbar-floating'
                AND router_transition = 'animate__zoomIn'
            ) <> 1 THEN
              RAISE EXCEPTION 'own profile fields and layout preferences did not persist';
            END IF;
            IF (
              SELECT count(*)
              FROM public.user_profiles
              WHERE id = '00000000-0000-4000-8000-0000000000b2'
                AND display_name IS NULL
                AND city IS NULL
                AND theme IS NULL
                AND navigation_position = 'vertical'
            ) <> 1 THEN
              RAISE EXCEPTION 'authenticated user updated another profile';
            END IF;
          END $$;
          ROLLBACK;
        `);
    } finally {
        await db.close();
    }
});

test('RLS isolates notifications by tenant and hides billing alerts from drivers', async () => {
    const db = new PGlite({ extensions: { pgcrypto } });
    try {
        await db.exec(readSql('supabase/tests/bootstrap_auth_stub.sql'));
        await db.exec(readSql('supabase/migrations/20261217183000_create_tenants.sql'));
        await db.exec(readSql('supabase/migrations/20261218043000_create_user_access.sql'));
        await db.exec(readSql('supabase/migrations/20261219160000_create_notifications.sql'));
        await db.exec(readSql('supabase/migrations/20261220140000_notifications_driver_alerts_and_dismiss.sql'));
        await db.exec(readSql('supabase/tests/rls_notifications.sql'));

        const notifications = await db.query<{ n: number }>('SELECT count(*)::int AS n FROM public.notifications');
        assert.equal(notifications.rows[0]?.n, 0);
    } finally {
        await db.close();
    }
});

test('notifications realtime publication keeps tenant RLS and the write guard', async () => {
    const db = new PGlite({ extensions: { pgcrypto } });
    try {
        await db.exec(readSql('supabase/tests/bootstrap_auth_stub.sql'));
        await db.exec(readSql('supabase/migrations/20261217183000_create_tenants.sql'));
        await db.exec(readSql('supabase/migrations/20261218043000_create_user_access.sql'));
        await db.exec(readSql('supabase/migrations/20261219160000_create_notifications.sql'));
        await db.exec('CREATE PUBLICATION supabase_realtime');

        const policies = async () =>
            (
                await db.query<{ name: string; using_expr: string | null; check_expr: string | null }>(
                    `SELECT policy.polname AS name,
                            pg_get_expr(policy.polqual, policy.polrelid) AS using_expr,
                            pg_get_expr(policy.polwithcheck, policy.polrelid) AS check_expr
                     FROM pg_catalog.pg_policy AS policy
                     JOIN pg_catalog.pg_class AS relation ON relation.oid = policy.polrelid
                     JOIN pg_catalog.pg_namespace AS namespace ON namespace.oid = relation.relnamespace
                     WHERE namespace.nspname = 'public'
                       AND relation.relname = 'notifications'
                     ORDER BY policy.polname`,
                )
            ).rows;
        const guard = async () => (await db.query<{ def: string }>("SELECT pg_get_functiondef('public.protect_notifications()'::regprocedure) AS def")).rows[0]?.def;

        const policiesBefore = await policies();
        const guardBefore = await guard();
        const migration = readSql('supabase/migrations/20261220000000_enable_notifications_realtime.sql');
        await db.exec(migration);
        await db.exec(migration);

        assert.deepEqual(await policies(), policiesBefore);
        assert.equal(await guard(), guardBefore);
        assert.deepEqual(
            policiesBefore.map((policy) => policy.name),
            ['notifications_select_visible', 'notifications_update_visible'],
        );

        const published = await db.query<{ n: number }>(
            `SELECT count(*)::int AS n
             FROM pg_catalog.pg_publication_tables
             WHERE pubname = 'supabase_realtime'
               AND schemaname = 'public'
               AND tablename = 'notifications'`,
        );
        const forced = await db.query<{ n: number }>(
            `SELECT count(*)::int AS n
             FROM pg_catalog.pg_class AS relation
             JOIN pg_catalog.pg_namespace AS namespace ON namespace.oid = relation.relnamespace
             WHERE namespace.nspname = 'public'
               AND relation.relname = 'notifications'
               AND relation.relrowsecurity
               AND relation.relforcerowsecurity`,
        );
        const tableGrants = await db.query<{ grantee: string; privilege_type: string }>(
            `SELECT grantee, privilege_type
             FROM information_schema.table_privileges
             WHERE table_schema = 'public'
               AND table_name = 'notifications'
               AND grantee IN ('authenticated', 'anon')
             ORDER BY grantee, privilege_type`,
        );
        const readableColumns = await db.query<{ n: number }>(
            `SELECT count(DISTINCT column_name)::int AS n
             FROM information_schema.column_privileges
             WHERE table_schema = 'public'
               AND table_name = 'notifications'
               AND grantee = 'authenticated'
               AND privilege_type = 'SELECT'`,
        );
        const updateColumns = await db.query<{ column_name: string }>(
            `SELECT column_name
             FROM information_schema.column_privileges
             WHERE table_schema = 'public'
               AND table_name = 'notifications'
               AND grantee = 'authenticated'
               AND privilege_type = 'UPDATE'
             ORDER BY column_name`,
        );
        const trigger = await db.query<{ n: number }>(
            `SELECT count(DISTINCT trigger_name)::int AS n
             FROM information_schema.triggers
             WHERE event_object_schema = 'public'
               AND event_object_table = 'notifications'
               AND trigger_name = 'trg_notifications_protect'`,
        );

        assert.equal(published.rows[0]?.n, 1);
        assert.equal(forced.rows[0]?.n, 1);
        assert.deepEqual(tableGrants.rows, [{ grantee: 'authenticated', privilege_type: 'SELECT' }]);
        assert.equal(readableColumns.rows[0]?.n, 12);
        assert.deepEqual(
            updateColumns.rows.map((row) => row.column_name),
            ['read', 'read_at'],
        );
        assert.equal(trigger.rows[0]?.n, 1);

        await db.exec(readSql('supabase/migrations/20261220140000_notifications_driver_alerts_and_dismiss.sql'));
        await db.exec(readSql('supabase/tests/rls_notifications.sql'));
        const notifications = await db.query<{ n: number }>('SELECT count(*)::int AS n FROM public.notifications');
        assert.equal(notifications.rows[0]?.n, 0);
    } finally {
        await db.close();
    }
});

test('RLS isolates mailbox and chat between tenants', async () => {
    const db = new PGlite({ extensions: { pgcrypto } });
    try {
        await db.exec(readSql('supabase/tests/bootstrap_auth_stub.sql'));
        await db.exec(readSql('supabase/migrations/20261217183000_create_tenants.sql'));
        await db.exec(readSql('supabase/migrations/20261218043000_create_user_access.sql'));
        await db.exec(readSql('supabase/migrations/20261218060000_create_loads_and_documents.sql'));
        await db.exec(readSql('supabase/migrations/20261219160000_create_notifications.sql'));
        await db.exec(readSql('supabase/migrations/20261220140000_notifications_driver_alerts_and_dismiss.sql'));
        await db.exec(readSql('supabase/tests/storage_stub.sql'));
        await db.exec('CREATE PUBLICATION supabase_realtime');
        await db.exec(readSql('supabase/migrations/20261220180000_create_mailbox_and_chat.sql'));
        await db.exec(readSql('supabase/migrations/20261219020000_account_settings_profile.sql'));
        await db.exec(readSql('supabase/migrations/20261220210000_mailbox_draft_privacy_and_attachment_access.sql'));
        await db.exec(readSql('supabase/migrations/20261221180000_notify_chat_messages.sql'));
        await db.exec(readSql('supabase/migrations/20261223120000_mailbox_to_cc_recipients.sql'));
        await db.exec(readSql('supabase/tests/rls_mailbox_chat.sql'));

        const messages = await db.query<{ n: number }>('SELECT count(*)::int AS n FROM public.chat_messages');
        const mail = await db.query<{ n: number }>('SELECT count(*)::int AS n FROM public.mail_messages');
        assert.equal(messages.rows[0]?.n, 0);
        assert.equal(mail.rows[0]?.n, 0);
    } finally {
        await db.close();
    }
});

test('RLS isolates chat read receipts and manual unread between tenants', async () => {
    const db = new PGlite({ extensions: { pgcrypto } });
    try {
        await db.exec(readSql('supabase/tests/bootstrap_auth_stub.sql'));
        await db.exec(readSql('supabase/migrations/20261217183000_create_tenants.sql'));
        await db.exec(readSql('supabase/migrations/20261218043000_create_user_access.sql'));
        await db.exec(readSql('supabase/migrations/20261218060000_create_loads_and_documents.sql'));
        await db.exec(readSql('supabase/migrations/20261219160000_create_notifications.sql'));
        await db.exec(readSql('supabase/migrations/20261220140000_notifications_driver_alerts_and_dismiss.sql'));
        await db.exec(readSql('supabase/tests/storage_stub.sql'));
        await db.exec('CREATE PUBLICATION supabase_realtime');
        await db.exec(readSql('supabase/migrations/20261220180000_create_mailbox_and_chat.sql'));
        await db.exec(readSql('supabase/migrations/20261219020000_account_settings_profile.sql'));
        await db.exec(readSql('supabase/migrations/20261220210000_mailbox_draft_privacy_and_attachment_access.sql'));
        await db.exec(readSql('supabase/migrations/20261221180000_notify_chat_messages.sql'));
        const migration = readSql('supabase/migrations/20261221200000_chat_read_receipts_and_unread.sql');
        await db.exec(migration);
        await db.exec(migration);
        await db.exec(readSql('supabase/tests/rls_chat_read_receipts.sql'));

        const reads = await db.query<{ n: number }>('SELECT count(*)::int AS n FROM public.chat_read_state');
        assert.equal(reads.rows[0]?.n, 0);
    } finally {
        await db.close();
    }
});

test('RLS keeps chat notice sync inside the tenant', async () => {
    const db = new PGlite({ extensions: { pgcrypto } });
    try {
        await db.exec(readSql('supabase/tests/bootstrap_auth_stub.sql'));
        await db.exec(readSql('supabase/migrations/20261217183000_create_tenants.sql'));
        await db.exec(readSql('supabase/migrations/20261218043000_create_user_access.sql'));
        await db.exec(readSql('supabase/migrations/20261218060000_create_loads_and_documents.sql'));
        await db.exec(readSql('supabase/migrations/20261219160000_create_notifications.sql'));
        await db.exec(readSql('supabase/migrations/20261220140000_notifications_driver_alerts_and_dismiss.sql'));
        await db.exec(readSql('supabase/tests/storage_stub.sql'));
        await db.exec('CREATE PUBLICATION supabase_realtime');
        await db.exec(readSql('supabase/migrations/20261220180000_create_mailbox_and_chat.sql'));
        await db.exec(readSql('supabase/migrations/20261219020000_account_settings_profile.sql'));
        await db.exec(readSql('supabase/migrations/20261220210000_mailbox_draft_privacy_and_attachment_access.sql'));
        await db.exec(readSql('supabase/migrations/20261221180000_notify_chat_messages.sql'));
        await db.exec(readSql('supabase/migrations/20261221200000_chat_read_receipts_and_unread.sql'));
        const migration = readSql('supabase/migrations/20261222100000_chat_notification_read_sync.sql');
        await db.exec(migration);
        await db.exec(migration);
        await db.exec(readSql('supabase/tests/rls_chat_notice_sync.sql'));

        const notices = await db.query<{ n: number }>('SELECT count(*)::int AS n FROM public.notifications');
        const reads = await db.query<{ n: number }>('SELECT count(*)::int AS n FROM public.chat_read_state');
        assert.equal(notices.rows[0]?.n, 0);
        assert.equal(reads.rows[0]?.n, 0);
    } finally {
        await db.close();
    }
});

test('RLS isolates chat message reactions between tenants', async () => {
    const db = new PGlite({ extensions: { pgcrypto } });
    try {
        await db.exec(readSql('supabase/tests/bootstrap_auth_stub.sql'));
        await db.exec(readSql('supabase/migrations/20261217183000_create_tenants.sql'));
        await db.exec(readSql('supabase/migrations/20261218043000_create_user_access.sql'));
        await db.exec(readSql('supabase/migrations/20261218060000_create_loads_and_documents.sql'));
        await db.exec(readSql('supabase/migrations/20261219160000_create_notifications.sql'));
        await db.exec(readSql('supabase/migrations/20261220140000_notifications_driver_alerts_and_dismiss.sql'));
        await db.exec(readSql('supabase/tests/storage_stub.sql'));
        await db.exec('CREATE PUBLICATION supabase_realtime');
        await db.exec(readSql('supabase/migrations/20261220180000_create_mailbox_and_chat.sql'));
        await db.exec(readSql('supabase/migrations/20261219020000_account_settings_profile.sql'));
        await db.exec(readSql('supabase/migrations/20261220210000_mailbox_draft_privacy_and_attachment_access.sql'));
        await db.exec(readSql('supabase/migrations/20261221180000_notify_chat_messages.sql'));
        await db.exec(readSql('supabase/migrations/20261225100000_chat_message_reactions.sql'));
        await db.exec(readSql('supabase/tests/rls_chat_reactions.sql'));

        const reactions = await db.query<{ n: number }>('SELECT count(*)::int AS n FROM public.chat_message_reactions');
        assert.equal(reactions.rows[0]?.n, 0);
    } finally {
        await db.close();
    }
});

test('RLS keeps push subscriptions on the signed-in user and their tenant', async () => {
    const db = new PGlite({ extensions: { pgcrypto } });
    try {
        await db.exec(readSql('supabase/tests/bootstrap_auth_stub.sql'));
        await db.exec(readSql('supabase/migrations/20261217183000_create_tenants.sql'));
        await db.exec(readSql('supabase/migrations/20261218043000_create_user_access.sql'));
        await db.exec(readSql('supabase/migrations/20261222120000_create_push_subscriptions.sql'));
        await db.exec(readSql('supabase/tests/rls_push_subscriptions.sql'));

        const subscriptions = await db.query<{ n: number }>('SELECT count(*)::int AS n FROM public.push_subscriptions');
        assert.equal(subscriptions.rows[0]?.n, 0);
    } finally {
        await db.close();
    }
});

test('RLS keeps passkeys on the signed-in user and their tenant, and challenges service-role only', async () => {
    const db = new PGlite({ extensions: { pgcrypto } });
    try {
        await db.exec(readSql('supabase/tests/bootstrap_auth_stub.sql'));
        await db.exec(readSql('supabase/migrations/20261217183000_create_tenants.sql'));
        await db.exec(readSql('supabase/migrations/20261218043000_create_user_access.sql'));
        await db.exec(readSql('supabase/migrations/20261224120000_create_user_passkeys.sql'));
        await db.exec(readSql('supabase/tests/rls_user_passkeys.sql'));

        const passkeys = await db.query<{ n: number }>('SELECT count(*)::int AS n FROM public.user_passkeys');
        const challenges = await db.query<{ n: number }>('SELECT count(*)::int AS n FROM public.webauthn_challenges');
        assert.equal(passkeys.rows[0]?.n, 0);
        assert.equal(challenges.rows[0]?.n, 0);
    } finally {
        await db.close();
    }
});
