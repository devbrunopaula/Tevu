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

async function asUser(db: PGlite, userId: string, sql: string) {
    await db.exec(`SELECT set_config('request.jwt.claims', '{"sub":"${userId}","role":"authenticated"}', false)`);
    await db.exec('SET ROLE authenticated');
    try {
        return await db.query(sql);
    } finally {
        await db.exec('RESET ROLE');
    }
}

test('platform metrics are readable by staff and hidden from tenant users', async () => {
    const db = new PGlite({ extensions: { pgcrypto } });
    try {
        await db.exec(readSql('supabase/tests/bootstrap_auth_stub.sql'));
        await db.exec(readSql('supabase/migrations/20261217183000_create_tenants.sql'));
        await db.exec(readSql('supabase/migrations/20261218043000_create_user_access.sql'));
        await db.exec(readSql('supabase/migrations/20261219040000_tenant_stripe_billing.sql'));
        await db.exec(readSql('supabase/migrations/20270103190000_admin_console_foundations.sql'));
        await db.exec(`
          DROP VIEW IF EXISTS public.tenant_billing;
          CREATE TABLE IF NOT EXISTS public.tenant_billing (
            tenant_id uuid PRIMARY KEY REFERENCES public.tenants (id) ON DELETE CASCADE,
            plan text,
            status text,
            trial_end timestamptz,
            current_period_end timestamptz,
            updated_at timestamptz
          );
          CREATE TABLE IF NOT EXISTS public.onboarding_drafts (
            user_id uuid PRIMARY KEY,
            created_at timestamptz NOT NULL DEFAULT now()
          );
          CREATE TABLE IF NOT EXISTS public.setup_checklist (
            tenant_id uuid,
            item text,
            status text
          );
          CREATE TABLE IF NOT EXISTS public.platform_plans (
            plan text PRIMARY KEY,
            monthly_cents integer NOT NULL
          );
          CREATE TABLE IF NOT EXISTS public.api_scopes (
            scope text PRIMARY KEY,
            description text
          );
        `);
        await db.exec(readSql('supabase/migrations/20270104100000_platform_metrics_daily.sql'));
        await db.exec(readSql('supabase/migrations/20270104101000_api_scopes_metrics_read.sql'));
        await db.exec(readSql('supabase/tests/rls_admin_console.sql'));

        await db.exec(`
          INSERT INTO public.platform_metrics_daily (snapshot_date, mrr_cents, arr_cents, active_count, trialing_count)
          VALUES ('2027-01-02', 3999, 47988, 1, 1);
        `);

        const staff = await asUser(db, '00000000-0000-4000-8000-0000000000c1', 'SELECT mrr_cents FROM public.platform_metrics_daily');
        assert.equal(staff.rows.length, 1);
        assert.equal((staff.rows[0] as { mrr_cents: number }).mrr_cents, 3999);

        const tenant = await asUser(db, '00000000-0000-4000-8000-0000000000a1', 'SELECT mrr_cents FROM public.platform_metrics_daily');
        assert.equal(tenant.rows.length, 0);

        const driver = await asUser(db, '00000000-0000-4000-8000-0000000000e1', 'SELECT mrr_cents FROM public.platform_metrics_daily');
        assert.equal(driver.rows.length, 0);

        await db.exec(`SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000a1","role":"authenticated"}', false)`);
        await db.exec('SET ROLE authenticated');
        await assert.rejects(() => db.query('SELECT public.admin_dashboard_source()'));
        await assert.rejects(() => db.query(`INSERT INTO public.platform_metrics_daily (snapshot_date, mrr_cents) VALUES ('2027-01-03', 1)`));
        await db.exec('RESET ROLE');

        const staffSource = await asUser(db, '00000000-0000-4000-8000-0000000000c1', 'SELECT public.admin_dashboard_source() AS payload');
        const payload = (staffSource.rows[0] as { payload: { tenants: unknown[]; snapshots: unknown[] } }).payload;
        assert.ok(Array.isArray(payload.tenants));
        assert.ok(payload.snapshots.length >= 1);

        const scopes = await db.query(`SELECT scope FROM public.api_scopes WHERE scope = 'metrics:read'`);
        assert.equal(scopes.rows.length, 1);
    } finally {
        await db.close();
    }
});
