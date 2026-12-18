#!/usr/bin/env node
/**
 * Idempotent dev/staging seed for Dashve role testing.
 *
 * Creates Demo BCO Logistics, a BCO tenant owner, a driver on that tenant,
 * and a platform super admin with no tenant membership.
 *
 * Refuses to run when NODE_ENV is production. Reads the service role key and
 * optional password from the environment. Never prints the service role key.
 *
 *   NODE_ENV=development npm run seed:test-accounts
 */

import { createClient } from '@supabase/supabase-js';
import { randomBytes } from 'node:crypto';

const TENANT_NAME = 'Demo BCO Logistics';
const TENANT_SLUG = 'demo-bco-logistics';

const ACCOUNTS = {
    owner: {
        email: process.env.SEED_BCO_OWNER_EMAIL?.trim() || 'bco-owner@dashve.test',
        fullName: 'Demo BCO Owner',
        role: 'tenant_owner',
    },
    driver: {
        email: process.env.SEED_DRIVER_EMAIL?.trim() || 'driver@dashve.test',
        fullName: 'Demo Driver',
        role: 'driver',
    },
    admin: {
        email: process.env.SEED_SUPER_ADMIN_EMAIL?.trim() || 'super-admin@dashve.test',
        fullName: 'Demo Platform Admin',
    },
};

function requiredEnv(name) {
    const value = process.env[name];
    if (typeof value !== 'string' || value.trim() === '') {
        return null;
    }
    return value.trim();
}

function assertNotProduction() {
    if (process.env.NODE_ENV === 'production') {
        console.error('Refusing to seed test accounts because NODE_ENV is production.');
        process.exit(1);
    }
}

function resolvePassword() {
    const fromEnv = process.env.SEED_TEST_PASSWORD?.trim() ?? '';
    if (fromEnv) {
        if (fromEnv.length < 8) {
            console.error('SEED_TEST_PASSWORD must be at least 8 characters.');
            process.exit(1);
        }
        return { password: fromEnv, source: 'env' };
    }
    return { password: randomBytes(18).toString('base64url'), source: 'generated' };
}

async function findUserByEmail(admin, email) {
    const perPage = 200;
    for (let page = 1; page <= 50; page += 1) {
        const { data, error } = await admin.auth.admin.listUsers({ page, perPage });
        if (error) {
            throw new Error(error.message);
        }
        const found = data.users.find((user) => user.email?.toLowerCase() === email.toLowerCase());
        if (found) {
            return found;
        }
        if (data.users.length < perPage) {
            return null;
        }
    }
    return null;
}

async function ensureUser(admin, { email, fullName, password, applyPassword }) {
    const existing = await findUserByEmail(admin, email);
    if (existing) {
        const updates = {
            email_confirm: true,
            user_metadata: { ...(existing.user_metadata ?? {}), full_name: fullName },
        };
        if (applyPassword) {
            updates.password = password;
        }
        const { error } = await admin.auth.admin.updateUserById(existing.id, updates);
        if (error) {
            throw new Error(error.message);
        }
        return { id: existing.id, created: false };
    }

    const { data, error } = await admin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: { full_name: fullName },
    });
    if (error || !data.user) {
        throw new Error(error?.message ?? `Could not create ${email}`);
    }
    return { id: data.user.id, created: true };
}

async function ensureProfile(admin, { id, email, fullName, isPlatformSuperAdmin }) {
    const changes = {
        email,
        full_name: fullName,
    };
    if (isPlatformSuperAdmin) {
        changes.is_platform_super_admin = true;
    }

    const { data, error } = await admin.from('user_profiles').update(changes).eq('id', id).select('id');
    if (error) {
        throw new Error(error.message);
    }
    if (data && data.length > 0) {
        return;
    }

    const inserted = await admin.from('user_profiles').insert({
        id,
        email,
        full_name: fullName,
        is_platform_super_admin: Boolean(isPlatformSuperAdmin),
    });
    if (inserted.error) {
        throw new Error(inserted.error.message);
    }
}

async function main() {
    assertNotProduction();

    const url = requiredEnv('NEXT_PUBLIC_SUPABASE_URL');
    const serviceKey = requiredEnv('SUPABASE_SERVICE_ROLE_KEY');
    if (!url || !serviceKey) {
        console.error('Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY. See .env.example. Real keys are not committed.');
        process.exit(1);
    }

    let parsedUrl;
    try {
        parsedUrl = new URL(url);
    } catch {
        console.error('NEXT_PUBLIC_SUPABASE_URL must be an http(s) URL.');
        process.exit(1);
    }
    if (parsedUrl.protocol !== 'https:' && parsedUrl.protocol !== 'http:') {
        console.error('NEXT_PUBLIC_SUPABASE_URL must be an http(s) URL.');
        process.exit(1);
    }

    const emails = [ACCOUNTS.owner.email, ACCOUNTS.driver.email, ACCOUNTS.admin.email];
    if (new Set(emails.map((email) => email.toLowerCase())).size !== emails.length) {
        console.error('Seed account emails must be distinct.');
        process.exit(1);
    }

    const passwordPlan = resolvePassword();
    const admin = createClient(url, serviceKey, {
        auth: { autoRefreshToken: false, persistSession: false },
    });

    const { data: existingTenant, error: tenantLookupError } = await admin.from('tenants').select('id, name, slug').eq('slug', TENANT_SLUG).maybeSingle();
    if (tenantLookupError) {
        throw new Error(tenantLookupError.message);
    }

    let tenant = existingTenant;
    if (!tenant) {
        const inserted = await admin.from('tenants').insert({ name: TENANT_NAME, slug: TENANT_SLUG, plan_tier: 'solo', status: 'active' }).select('id, name, slug').single();
        if (inserted.error || !inserted.data) {
            throw new Error(inserted.error?.message ?? 'Could not create the demo tenant.');
        }
        tenant = inserted.data;
    }

    const createdEmails = [];
    const existingEmails = [];

    for (const account of [ACCOUNTS.owner, ACCOUNTS.driver]) {
        const user = await ensureUser(admin, {
            email: account.email,
            fullName: account.fullName,
            password: passwordPlan.password,
            applyPassword: passwordPlan.source === 'env',
        });
        await ensureProfile(admin, {
            id: user.id,
            email: account.email,
            fullName: account.fullName,
            isPlatformSuperAdmin: false,
        });
        const membership = await admin.from('tenant_memberships').upsert(
            {
                tenant_id: tenant.id,
                user_id: user.id,
                role: account.role,
                status: 'active',
            },
            { onConflict: 'tenant_id,user_id' },
        );
        if (membership.error) {
            throw new Error(membership.error.message);
        }
        (user.created ? createdEmails : existingEmails).push(account.email);
    }

    const platformAdmin = await ensureUser(admin, {
        email: ACCOUNTS.admin.email,
        fullName: ACCOUNTS.admin.fullName,
        password: passwordPlan.password,
        applyPassword: passwordPlan.source === 'env',
    });
    await ensureProfile(admin, {
        id: platformAdmin.id,
        email: ACCOUNTS.admin.email,
        fullName: ACCOUNTS.admin.fullName,
        isPlatformSuperAdmin: true,
    });
    const removedMemberships = await admin.from('tenant_memberships').delete().eq('user_id', platformAdmin.id);
    if (removedMemberships.error) {
        throw new Error(removedMemberships.error.message);
    }
    (platformAdmin.created ? createdEmails : existingEmails).push(ACCOUNTS.admin.email);

    console.log(`Seeded Dashve test accounts on ${parsedUrl.host}.`);
    console.log(`${tenant.name} (${tenant.slug}) ${tenant.id}`);
    console.log(`BCO tenant owner: ${ACCOUNTS.owner.email}`);
    console.log(`Driver: ${ACCOUNTS.driver.email}`);
    console.log(`Platform super admin: ${ACCOUNTS.admin.email} (no tenant membership)`);

    if (passwordPlan.source === 'env') {
        console.log('Password was taken from SEED_TEST_PASSWORD and applied to these accounts. It was not printed.');
    } else if (createdEmails.length > 0) {
        console.log(`Generated password for new accounts (${createdEmails.join(', ')}): ${passwordPlan.password}`);
        if (existingEmails.length > 0) {
            console.log(`Existing accounts kept their passwords (${existingEmails.join(', ')}). Set SEED_TEST_PASSWORD to reset them.`);
        }
    } else {
        console.log('Existing accounts kept their passwords. Set SEED_TEST_PASSWORD to reset them.');
    }
}

main().catch((error) => {
    const message = error instanceof Error ? error.message : 'Seed failed';
    console.error(message);
    process.exit(1);
});
