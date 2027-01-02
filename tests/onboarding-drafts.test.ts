import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { decideAccess } from '../lib/auth/access';
import {
    firstIncompleteOnboardingPath,
    mergeOnboardingDraftAnswers,
    setupStepsComplete,
    workspaceDraftComplete,
} from '../lib/onboarding/draft';
import { resolveOnboardingResumePath } from '../lib/auth/onboarding-resume';

const root = process.cwd();

function read(rel: string) {
    return readFileSync(path.join(root, rel), 'utf8');
}

test('resume path uses draft answers instead of always step one workspace', () => {
    const answers = mergeOnboardingDraftAnswers(
        {
            workspace: { name: 'Acme', slug: 'acme-freight', planTier: 'fleet' },
            company: {
                companyAddress: '1 Main',
                city: 'Dallas',
                baseState: 'Texas',
                zipCode: '75001',
            },
        },
        {},
    );
    assert.equal(resolveOnboardingResumePath({ role: 'unassigned', emailVerified: true, onboardingLaunchCompleted: false, onboardingDraft: { answers, currentStep: 'setup' } }), '/onboarding/setup?step=1');
    assert.equal(firstIncompleteOnboardingPath(answers, 'setup'), '/onboarding/setup?step=1');
});

test('unfinished truck details keep user on setup wizard', () => {
    const answers = mergeOnboardingDraftAnswers(
        {
            workspace: { name: 'Acme', slug: 'acme-freight', planTier: 'fleet' },
            company: {
                companyAddress: '1 Main',
                city: 'Dallas',
                baseState: 'Texas',
                zipCode: '75001',
            },
        },
        {},
    );
    assert.equal(workspaceDraftComplete(answers), true);
    assert.equal(setupStepsComplete(answers), false);
    assert.match(firstIncompleteOnboardingPath(answers), /^\/onboarding\/setup\?step=/);
});

test('unassigned users may access draft onboarding routes before tenant exists', () => {
    assert.equal(decideAccess({ authenticated: true, role: 'unassigned', pathname: '/onboarding/launch', emailVerified: true }).allow, true);
    assert.equal(decideAccess({ authenticated: true, role: 'unassigned', pathname: '/onboarding/setup', emailVerified: true }).allow, true);
    assert.equal(decideAccess({ authenticated: true, role: 'unassigned', pathname: '/api/onboarding/draft', emailVerified: true }).allow, true);
    assert.equal(decideAccess({ authenticated: true, role: 'unassigned', pathname: '/api/onboarding/complete', emailVerified: true }).allow, true);
});

test('deferred tenant architecture is wired in migration and APIs', () => {
    const migration = read('supabase/migrations/20270103130000_onboarding_drafts_deferred_tenant.sql');
    assert.match(migration, /CREATE TABLE IF NOT EXISTS public\.onboarding_drafts/);
    assert.match(migration, /complete_onboarding_from_draft/);
    assert.match(migration, /admin_incomplete_signups/);
    assert.match(migration, /cleanup_stale_onboarding_and_auth/);
    assert.match(migration, /signup_source/);
    assert.match(migration, /navigation_position SET DEFAULT 'auto-close'/);
    assert.match(read('app/api/onboarding/workspace/route.ts'), /status: 410/);
    assert.match(read('app/api/onboarding/complete/route.ts'), /complete_onboarding_from_draft/);
    assert.match(read('components/onboarding/workspace-onboarding-form.tsx'), /\/api\/onboarding\/draft/);
    assert.doesNotMatch(read('components/onboarding/workspace-onboarding-form.tsx'), /\/api\/onboarding\/workspace',\s*\{[\s\S]*method: 'POST'/);
});

test('mergeOnboardingDraftAnswers deep-merges workspace without dropping truck data', () => {
    const merged = mergeOnboardingDraftAnswers(
        {
            workspace: { name: 'Old', slug: 'old', planTier: 'solo' },
            truck: { truckUnitNumber: 'T-1', revenueSharePercent: 65, trailerMode: 'company_pool', equipmentChip: 'Dry Van', equipmentType: 'Dry Van' },
        },
        {
            workspace: { name: 'New Name' },
        },
    );
    assert.equal(merged.workspace?.name, 'New Name');
    assert.equal(merged.workspace?.slug, 'old');
    assert.equal(merged.truck?.truckUnitNumber, 'T-1');
});