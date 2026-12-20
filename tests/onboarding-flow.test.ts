import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { decideAccess } from '../lib/auth/access';
import { isReservedWorkspaceSlug, isValidWorkspaceSlug, slugifyWorkspaceInput, RESERVED_WORKSPACE_SLUGS } from '../lib/onboarding/slug';
import { INVITE_UI_ROLES, inviteRoleToMembershipRole } from '../lib/onboarding/invite-roles';
import { paidConversionBlockedWithoutTruckShare, shouldShowTruckShareNudge, truckShareSetupComplete } from '../lib/onboarding/truck-share';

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
    assert.equal(
        shouldShowTruckShareNudge({
            status: 'trialing',
            setup: { equipmentType: null, revenueSharePercent: null, setupCompletedAt: null, dismissedNudgeAt: null },
        }),
        true,
    );
    assert.equal(
        truckShareSetupComplete({
            equipmentType: 'RGN',
            revenueSharePercent: 65,
            setupCompletedAt: '2026-01-01',
            dismissedNudgeAt: null,
        }),
        true,
    );
    assert.equal(
        paidConversionBlockedWithoutTruckShare({
            convertingToPaid: true,
            setup: { equipmentType: null, revenueSharePercent: null, setupCompletedAt: null, dismissedNudgeAt: null },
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

test('onboarding UI and API wiring exists', () => {
    assert.match(read('components/onboarding/workspace-onboarding-form.tsx'), /create_onboarding_workspace|\/api\/onboarding\/workspace/);
    assert.match(read('app/api/onboarding/workspace/route.ts'), /create_onboarding_workspace/);
    assert.match(read('components/team/invite-team-modal.tsx'), /Invite by Email/);
    assert.match(read('supabase/migrations/20261227120000_onboarding_workspace_invites_truck.sql'), /tenant_invites/);
    assert.match(read('components/onboarding/tevu-brand-shell.tsx'), /AuthCoverBackdrop/);
    assert.doesNotMatch(read('components/onboarding/tevu-brand-shell.tsx'), /3B82F6/);
});