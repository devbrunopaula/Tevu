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

test('admin RLS isolates tenants, staff tables, activity, and the error log', async () => {
    const db = new PGlite({ extensions: { pgcrypto } });
    try {
        await db.exec(readSql('supabase/tests/bootstrap_auth_stub.sql'));
        await db.exec(readSql('supabase/migrations/20261217183000_create_tenants.sql'));
        await db.exec(readSql('supabase/migrations/20261218043000_create_user_access.sql'));
        await db.exec(readSql('supabase/migrations/20261219040000_tenant_stripe_billing.sql'));
        await db.exec(readSql('supabase/migrations/20261227120000_onboarding_workspace_invites_truck.sql'));
        await db.exec(readSql('supabase/migrations/20261228120000_onboarding_profile_phone_company_sync.sql'));
        await db.exec(readSql('supabase/migrations/20280101120000_admin_console_foundations.sql'));
        await db.exec(readSql('supabase/migrations/20280101140000_tenant_audit_log.sql'));
        await db.exec(readSql('supabase/migrations/20280101150000_activity_actor_snapshot.sql'));
        await db.exec(readSql('supabase/tests/rls_admin_console.sql'));

        const tenantA = await asUser(db, '00000000-0000-4000-8000-0000000000a1', 'SELECT summary, visibility FROM public.activity_log ORDER BY summary');
        assert.equal(tenantA.rows.length, 1);
        assert.equal((tenantA.rows[0] as { summary: string }).summary, 'Tevu Support changed your plan');

        const tenantB = await asUser(db, '00000000-0000-4000-8000-0000000000b1', 'SELECT tenant_id FROM public.activity_log');
        assert.equal(tenantB.rows.length, 1);
        assert.equal((tenantB.rows[0] as { tenant_id: string }).tenant_id, '00000000-0000-4000-8000-0000000000d2');

        const driverLog = await asUser(db, '00000000-0000-4000-8000-0000000000e1', 'SELECT id FROM public.activity_log');
        assert.equal(driverLog.rows.length, 0);
        await db.exec(`SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000e1","role":"authenticated"}', false)`);
        await db.exec('SET ROLE authenticated');
        await assert.rejects(() => db.query(`SELECT public.tenant_list_activity('00000000-0000-4000-8000-0000000000d1')`));
        await db.exec('RESET ROLE');

        await db.exec(`SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000a1","role":"authenticated"}', false)`);
        await db.exec('SET ROLE authenticated');
        await assert.rejects(() => db.query(`SELECT public.tenant_list_activity('00000000-0000-4000-8000-0000000000d2')`));
        const ownLog = await db.query(`SELECT public.tenant_list_activity('00000000-0000-4000-8000-0000000000d1') AS payload`);
        await db.exec('RESET ROLE');
        const payload = (ownLog.rows[0] as { payload: { total: number; rows: Array<{ actor_name: string }> } }).payload;
        assert.equal(payload.total, 1);
        assert.equal(payload.rows[0]?.actor_name, 'Tevu Support · Casey S.');
        const snapshots = await db.query(`SELECT actor_type, actor_user_id, actor_staff_id, actor_name, actor_email, actor_role, request_id FROM public.activity_log`);
        assert.ok(snapshots.rows.length >= 3);
        for (const row of snapshots.rows as Array<{ actor_type: string; actor_user_id: string | null; actor_staff_id: string | null; actor_name: string | null; actor_email: string | null; actor_role: string | null; request_id: string | null }>) {
            assert.ok(row.actor_name);
            assert.ok(row.actor_role);
            assert.ok(row.request_id);
            if (row.actor_type === 'staff') {
                assert.ok(row.actor_staff_id);
                assert.ok(row.actor_email);
            }
            if (row.actor_type === 'user') {
                assert.ok(row.actor_user_id);
                assert.ok(row.actor_email);
            }
        }
        await db.query(`UPDATE public.user_profiles SET full_name = 'Renamed Staff', email = 'renamed@example.test' WHERE id = '00000000-0000-4000-8000-0000000000c1'`);
        const frozen = await db.query(`SELECT actor_name, actor_email FROM public.activity_log WHERE actor_staff_id = '00000000-0000-4000-8000-0000000000c1' LIMIT 1`);
        assert.equal((frozen.rows[0] as { actor_name: string }).actor_name, 'Casey Staff');
        assert.equal((frozen.rows[0] as { actor_email: string }).actor_email, 'staff@example.test');
        await assert.rejects(() => db.query(`SELECT public.log_activity(NULL, NULL, 'user', 'tenant_owner', 'tenant', 'loads', 'load', '1', 'load.created', 'spoof', NULL, NULL, NULL, NULL, NULL, NULL, NULL)`));
        await db.exec('SET ROLE authenticated');
        await assert.rejects(() => db.query(`SELECT public.log_activity(NULL, '00000000-0000-4000-8000-0000000000a1', 'user', 'tenant_owner', 'tenant', 'loads', 'load', '1', 'load.created', 'spoof', NULL, NULL, NULL, NULL, NULL, NULL, NULL)`));
        await db.exec('RESET ROLE');

        const tenantErrors = await asUser(db, '00000000-0000-4000-8000-0000000000a1', 'SELECT * FROM public.app_error_log');
        assert.equal(tenantErrors.rows.length, 0);
        const tenantStaff = await asUser(db, '00000000-0000-4000-8000-0000000000a1', 'SELECT * FROM public.platform_staff');
        assert.equal(tenantStaff.rows.length, 0);

        const staffActivity = await asUser(db, '00000000-0000-4000-8000-0000000000c1', 'SELECT count(*)::int AS n FROM public.activity_log');
        assert.ok(((staffActivity.rows[0] as { n: number }).n ?? 0) >= 3);

        const staffErrors = await asUser(db, '00000000-0000-4000-8000-0000000000c1', 'SELECT message FROM public.app_error_log');
        assert.equal(staffErrors.rows.length, 1);
        assert.equal(String((staffErrors.rows[0] as { message: string }).message).includes('ada@example.com'), false);

        await assert.rejects(() => asUser(db, '00000000-0000-4000-8000-0000000000c1', `UPDATE public.activity_log SET summary = 'hacked'`));
        await assert.rejects(() => asUser(db, '00000000-0000-4000-8000-0000000000c1', 'DELETE FROM public.activity_log'));
        await assert.rejects(() => asUser(db, '00000000-0000-4000-8000-0000000000a1', 'DELETE FROM public.activity_log'));

        await db.exec(`SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000a1","role":"authenticated"}', false)`);
        await db.exec('SET ROLE authenticated');
        await assert.rejects(() => db.query(`SELECT public.admin_deactivate_account('00000000-0000-4000-8000-0000000000d1', 'trial_ended', null, null, null, null)`));
        await db.exec('RESET ROLE');

        const source = await db.query<{ signup_source: string }>(`SELECT signup_source FROM public.tenants WHERE slug = 'alpha-freight'`);
        assert.equal(source.rows[0]?.signup_source, 'self_serve');
    } finally {
        await db.close();
    }
});
