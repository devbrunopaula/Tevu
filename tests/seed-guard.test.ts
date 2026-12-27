import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { test } from 'node:test';

const script = path.join(process.cwd(), 'scripts/seed-test-accounts.mjs');

test('the seed script does not hardcode a service key or password', () => {
    const source = readFileSync(script, 'utf8');
    assert.match(source, /NODE_ENV === 'production'/);
    assert.match(source, /SEED_TEST_PASSWORD/);
    assert.match(source, /Demo BCO Logistics/);
    assert.doesNotMatch(source, /eyJ[A-Za-z0-9_-]{20,}/);
    assert.doesNotMatch(source, /password:\s*['"][^'"]+['"]/);
});

test('the seed script refuses to run when NODE_ENV is production and does not print the service key', () => {
    const result = spawnSync(process.execPath, [script], {
        cwd: process.cwd(),
        encoding: 'utf8',
        env: {
            ...process.env,
            NODE_ENV: 'production',
            NEXT_PUBLIC_SUPABASE_URL: 'https://example.supabase.co',
            SUPABASE_SERVICE_ROLE_KEY: 'super-secret-service-role',
            SEED_TEST_PASSWORD: 'not-a-real-password',
        },
    });

    assert.equal(result.status, 1);
    assert.match(`${result.stderr}`, /production/);
    assert.doesNotMatch(`${result.stdout}${result.stderr}`, /super-secret-service-role/);
    assert.doesNotMatch(`${result.stdout}${result.stderr}`, /not-a-real-password/);
});

test('the seed script exits when credentials are missing outside production', () => {
    const result = spawnSync(process.execPath, [script], {
        cwd: process.cwd(),
        encoding: 'utf8',
        env: {
            ...process.env,
            NODE_ENV: 'development',
            NEXT_PUBLIC_SUPABASE_URL: '',
            SUPABASE_SERVICE_ROLE_KEY: '',
        },
    });

    assert.equal(result.status, 1);
    assert.match(`${result.stderr}`, /NEXT_PUBLIC_SUPABASE_URL/);
    assert.match(`${result.stderr}`, /SUPABASE_SERVICE_ROLE_KEY/);
});
