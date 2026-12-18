import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { BCO_SIGN_IN_ROLE, DEV_SIGN_IN_ALIASES, DRIVER_SIGN_IN_ROLE, devSignInAliasesEnabled, resolveDevSignInEmail, type DevSignInContext } from '../lib/auth/dev-sign-in';

const root = process.cwd();
const devHost: DevSignInContext = { host: 'dev.tevu.app', vercelEnv: 'preview' };

function read(relativePath: string) {
    return readFileSync(path.join(root, relativePath), 'utf8');
}

test('development sign-in maps owner, bco, driver, and admin', () => {
    assert.equal(resolveDevSignInEmail('owner', devHost), 'o@tevu.app');
    assert.equal(resolveDevSignInEmail('OWNER', devHost), 'o@tevu.app');
    assert.equal(resolveDevSignInEmail('  Owner  ', devHost), 'o@tevu.app');
    assert.equal(resolveDevSignInEmail('bco', devHost), 'o@tevu.app');
    assert.equal(resolveDevSignInEmail('BCO', devHost), 'o@tevu.app');
    assert.equal(resolveDevSignInEmail('\tbco\n', devHost), 'o@tevu.app');
    assert.equal(resolveDevSignInEmail('driver', devHost), 'd@tevu.app');
    assert.equal(resolveDevSignInEmail(' Driver ', devHost), 'd@tevu.app');
    assert.equal(resolveDevSignInEmail('ADMIN', devHost), 'a@tevu.app');
    assert.equal(DEV_SIGN_IN_ALIASES.bco, DEV_SIGN_IN_ALIASES.owner);
    assert.notEqual(DEV_SIGN_IN_ALIASES.bco, DEV_SIGN_IN_ALIASES.driver);
    assert.equal(resolveDevSignInEmail('bco', devHost), 'o@tevu.app');
    assert.notEqual(resolveDevSignInEmail('bco', devHost), 'd@tevu.app');
});

test('development sign-in describes a BCO and a company driver', () => {
    assert.match(BCO_SIGN_IN_ROLE, /owns the truck and drives for himself/i);
    assert.match(BCO_SIGN_IN_ROLE, /solo owner-operator/i);
    assert.match(DRIVER_SIGN_IN_ROLE, /company driver that works for a BCO or a fleet/i);
    assert.doesNotMatch(DRIVER_SIGN_IN_ROLE, /only for a fleet/i);
    assert.doesNotMatch(DRIVER_SIGN_IN_ROLE, /fleet owner/i);
    assert.doesNotMatch(read('lib/auth/dev-sign-in.ts'), /works for a fleet owner/i);
    assert.doesNotMatch(read('lib/auth/dev-sign-in.ts'), /only for a fleet/i);
});

test('development sign-in leaves real email addresses unchanged', () => {
    assert.equal(resolveDevSignInEmail('o@tevu.app', devHost), 'o@tevu.app');
    assert.equal(resolveDevSignInEmail('  person@example.com  ', devHost), 'person@example.com');
    assert.equal(resolveDevSignInEmail('Owner@tevu.app', devHost), 'Owner@tevu.app');
    assert.equal(resolveDevSignInEmail('dispatcher', devHost), 'dispatcher');
    assert.equal(resolveDevSignInEmail('  ', devHost), '');
});

test('dev.tevu.app and preview or development environments translate words', () => {
    assert.equal(devSignInAliasesEnabled({ host: 'dev.tevu.app' }), true);
    assert.equal(devSignInAliasesEnabled({ host: 'dev.tevu.app:443', vercelEnv: 'preview' }), true);
    assert.equal(devSignInAliasesEnabled({ forwardedHost: 'dev.tevu.app', host: 'tevu-git-dev.vercel.app', vercelEnv: 'preview' }), true);
    assert.equal(devSignInAliasesEnabled({ host: 'tevu-git-dev-bruno-paulas-projects.vercel.app', vercelEnv: 'preview' }), true);
    assert.equal(devSignInAliasesEnabled({ host: 'localhost:3000', vercelEnv: 'development' }), true);
    assert.equal(resolveDevSignInEmail('driver', { host: 'localhost', vercelEnv: 'development' }), 'd@tevu.app');
    assert.equal(resolveDevSignInEmail('admin', { forwardedHost: 'Dev.Tevu.App', vercelEnv: null }), 'a@tevu.app');
});

test('production does not translate sign-in words', () => {
    const productionCases: DevSignInContext[] = [
        { host: 'tevu.app', vercelEnv: 'production' },
        { host: 'tevu.app', vercelEnv: 'preview' },
        { host: 'www.tevu.app', vercelEnv: 'development' },
        { host: 'TEVU.APP:443', vercelEnv: 'production' },
        { forwardedHost: 'dev.tevu.app', host: 'tevu.app', vercelEnv: 'preview' },
        { forwardedHost: 'dev.tevu.app', host: 'tevu.app', vercelEnv: 'production' },
        { host: 'dev.tevu.app', vercelEnv: 'production' },
        { host: 'tevu-bruno-paulas-projects.vercel.app', vercelEnv: 'production' },
        { host: 'localhost', vercelEnv: null },
        {},
    ];

    for (const context of productionCases) {
        assert.equal(devSignInAliasesEnabled(context), false, JSON.stringify(context));
        assert.equal(resolveDevSignInEmail('owner', context), 'owner', JSON.stringify(context));
        assert.equal(resolveDevSignInEmail(' bco ', context), 'bco', JSON.stringify(context));
        assert.equal(resolveDevSignInEmail('driver', context), 'driver', JSON.stringify(context));
        assert.equal(resolveDevSignInEmail('admin', context), 'admin', JSON.stringify(context));
        assert.equal(resolveDevSignInEmail('  person@example.com ', context), 'person@example.com', JSON.stringify(context));
    }
});

test('the login field accepts plain words only when development aliases are on', () => {
    const form = read('components/auth/login-form.tsx');
    const page = read('app/(auth)/auth/login/page.tsx');
    assert.match(form, /resolveDevSignInEmail\(email, signInContext\)/);
    assert.match(form, /type=\{aliasesEnabled \? 'text' : 'email'\}/);
    assert.match(form, /noValidate/);
    assert.match(page, /x-forwarded-host/);
    assert.match(page, /process\.env\.VERCEL_ENV/);
    assert.match(page, /signInContext/);
    assert.doesNotMatch(form, /NODE_ENV/);
    assert.doesNotMatch(read('lib/auth/dev-sign-in.ts'), /!== ['"]production['"]/);
    assert.doesNotMatch(read('lib/auth/dev-sign-in.ts'), /endsWith\(['"]tevu\.app['"]\)/);
});
