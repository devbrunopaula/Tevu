import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';

const root = process.cwd();
function read(rel: string) {
    return readFileSync(path.join(root, rel), 'utf8');
}

test('setup checklist banner, dot, and API are wired', () => {
    assert.match(read('components/dashboard/setup-checklist-banner.tsx'), /data-setup-checklist-banner/);
    assert.match(read('components/dashboard/setup-checklist-banner.tsx'), /dismiss_banner/);
    assert.match(read('components/account/setup-account-indicator.tsx'), /data-setup-account-dot/);
    assert.match(read('app/api/setup/checklist/route.ts'), /setup_checklist/);
    assert.match(read('app/(defaults)/layout.tsx'), /SetupChecklistBanner/);
    assert.match(read('components/layouts/header.tsx'), /SetupAccountIndicator/);
});