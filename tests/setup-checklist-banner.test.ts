import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { orderedPendingChecklistSteps, SETUP_CHECKLIST_LABELS } from '../lib/onboarding/checklist';

const root = process.cwd();
function read(rel: string) {
    return readFileSync(path.join(root, rel), 'utf8');
}

test('setup checklist banner, dot, and API are wired', () => {
    assert.match(read('components/dashboard/setup-checklist-banner.tsx'), /data-setup-checklist-banner/);
    assert.match(read('components/dashboard/setup-checklist-banner.tsx'), /data-setup-checklist-progress/);
    assert.match(read('components/dashboard/setup-checklist-banner.tsx'), /data-setup-checklist-step-links/);
    assert.match(read('components/dashboard/setup-checklist-banner.tsx'), /dismiss_banner/);
    assert.match(read('components/account/setup-account-indicator.tsx'), /data-setup-account-dot/);
    assert.match(read('app/api/setup/checklist/route.ts'), /pendingSteps/);
    assert.match(read('app/api/setup/checklist/route.ts'), /completedCount/);
    assert.match(read('app/(defaults)/layout.tsx'), /SetupChecklistBanner/);
    assert.match(read('components/layouts/header.tsx'), /SetupAccountIndicator/);
});

test('ordered pending checklist steps deep-link each missing item', () => {
    const steps = orderedPendingChecklistSteps(['mc_dot', 'notifications']);
    assert.equal(steps.length, 2);
    assert.equal(steps[0]?.label, SETUP_CHECKLIST_LABELS.mc_dot);
    assert.equal(steps[0]?.href, '/?setup=company');
    assert.equal(steps[1]?.href, '/?setup=notifications');
});