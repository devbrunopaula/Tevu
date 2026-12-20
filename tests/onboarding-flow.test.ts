import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { confirmEmailRedirect } from '../lib/auth/verified-email';
import { decideAccess } from '../lib/auth/access';
import { isReservedWorkspaceSlug, isValidWorkspaceSlug, slugifyWorkspaceInput, RESERVED_WORKSPACE_SLUGS } from '../lib/onboarding/slug';
import { INVITE_UI_ROLES, inviteRoleToMembershipRole } from '../lib/onboarding/invite-roles';
import { paidConversionBlockedWithoutTruckShare, shouldShowFirstVisitSetupModal, shouldShowTruckShareNudge, truckShareSetupComplete } from '../lib/onboarding/truck-share';

const root = process.cwd();

function read(relativePath: string) {
    return readFileSync(path.join(root, relativePath), 'utf8');
}

test('workspace slug rules and reserved names', () => {
    assert.equal(slugifyWorkspaceInput('Acme Freight LLC'), 'acme-freight-llc');
    assert.equal(isValidWorkspaceSlug('acme-freight'), true);
    assert.equal(isValidWorkspaceSlug('www'), false);
    assert.equal(isReservedWorkspaceSlug('api'), true);
    assert.equal(RESERVED_WORKSPACE_SLUGS.has('tevu'), true);
});

test('invite UI exposes four roles and maps to membership roles', () => {
    assert.deepEqual([...INVITE_UI_ROLES], ['admin', 'dispatch', 'accounting', 'driver']);
    assert.equal(inviteRoleToMembershipRole('driver'), 'driver');
    assert.equal(inviteRoleToMembershipRole('admin'), 'dispatcher');
});

test('truck and share nudge and paid-conversion gate', () => {
    const incomplete = {
        companyAddress: null,
        city: null,
        baseState: null,
        zipCode: null,
        mcNumber: null,
        usdotNumber: null,
        truckUnitNumber: null,
        trailerMode: null,
        trailerNumber: null,
        equipmentType: null,
        revenueSharePercent: null,
        setupCompletedAt: null,
        dismissedNudgeAt: null,
    };
    assert.equal(shouldShowFirstVisitSetupModal(incomplete), true);
    assert.equal(
        shouldShowTruckShareNudge({
            status: 'trialing',
            setup: incomplete,
        }),
        true,
    );
    assert.equal(
        truckShareSetupComplete({
            ...incomplete,
            equipmentType: 'RGN',
            revenueSharePercent: 65,
            setupCompletedAt: '2026-01-01',
        }),
        true,
    );
    assert.equal(
        paidConversionBlockedWithoutTruckShare({
            convertingToPaid: true,
            setup: incomplete,
        }),
        true,
    );
});

test('route access for launch step and email gate on onboarding', () => {
    assert.equal(decideAccess({ authenticated: true, role: 'tenant_owner', pathname: '/onboarding/launch' }).allow, true);
    assert.equal(decideAccess({ authenticated: true, role: 'unassigned', pathname: '/onboarding/launch' }).allow, false);
    const blocked = decideAccess({ authenticated: true, role: 'unassigned', pathname: '/onboarding', emailVerified: false, userEmail: 'a@b.co' });
    assert.equal(blocked.allow, false);
});

test('verified unassigned users may POST workspace creation; unverified users stay gated', () => {
    assert.deepEqual(decideAccess({ authenticated: true, role: 'unassigned', pathname: '/api/onboarding/workspace', emailVerified: true }), { allow: true });
    const blocked = decideAccess({
        authenticated: true,
        role: 'unassigned',
        pathname: '/api/onboarding/workspace',
        emailVerified: false,
        userEmail: 'new@carrier.com',
    });
    assert.equal(blocked.allow, false);
    if (!blocked.allow) {
        assert.equal(blocked.redirectTo, confirmEmailRedirect('new@carrier.com'));
    }
    assert.equal(decideAccess({ authenticated: true, role: 'tenant_owner', pathname: '/api/onboarding/launch', emailVerified: true }).allow, true);
    assert.equal(decideAccess({ authenticated: true, role: 'tenant_owner', pathname: '/api/onboarding/truck-setup', emailVerified: true }).allow, true);
});

test('onboarding UI and API wiring exists', () => {
    assert.match(read('components/onboarding/workspace-onboarding-form.tsx'), /create_onboarding_workspace|\/api\/onboarding\/workspace/);
    assert.match(read('app/api/onboarding/workspace/route.ts'), /create_onboarding_workspace/);
    assert.match(read('components/team/invite-team-modal.tsx'), /Invite by Email/);
    assert.match(read('supabase/migrations/20261227120000_onboarding_workspace_invites_truck.sql'), /tenant_invites/);
    assert.match(read('components/onboarding/tevu-brand-shell.tsx'), /AuthCoverBackdrop/);
    assert.doesNotMatch(read('components/onboarding/tevu-brand-shell.tsx'), /3B82F6/);
    const workspaceForm = read('components/onboarding/workspace-onboarding-form.tsx');
    assert.match(workspaceForm, /md:grid-cols-2/);
    assert.match(workspaceForm, /md:flex-row md:items-center md:justify-between/);
    assert.match(workspaceForm, /mt-4 grid grid-cols-1/);
    assert.doesNotMatch(workspaceForm, /md:border-primary/);
    assert.match(workspaceForm, /tenantId/);
    assert.match(read('lib/auth/access.ts'), /\/api\/onboarding\/workspace/);
});

test('onboarding profile sync migration copies phone and backfills company on workspace create', () => {
    const migration = read('supabase/migrations/20261228120000_onboarding_profile_phone_company_sync.sql');
    assert.match(migration, /CREATE OR REPLACE FUNCTION public\.handle_new_user\(\)/);
    assert.match(migration, /raw_user_meta_data ->> 'phone'/);
    assert.match(migration, /INSERT INTO public\.user_profiles \(id, email, full_name, phone/);
    assert.match(migration, /CREATE OR REPLACE FUNCTION public\.create_onboarding_workspace/);
    assert.match(migration, /company_name = COALESCE\(NULLIF\(pg_catalog\.btrim\(company_name\), ''\), v_name\)/);
    assert.match(migration, /phone = COALESCE\(NULLIF\(pg_catalog\.btrim\(phone\), ''\), v_meta_phone\)/);
    assert.match(migration, /SECURITY DEFINER/);
    assert.match(migration, /SET search_path = ''/);
    assert.match(migration, /SET row_security = off/);
    assert.match(migration, /tenants\.plan_tier/);
});