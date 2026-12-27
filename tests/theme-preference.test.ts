import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { COLOR_SCHEME_BOOT, DEVICE_THEME_PATHS, effectiveTheme, isDarkAppearance, usesDeviceTheme } from '../lib/theme/preference';

const root = process.cwd();

function read(relativePath: string) {
    return readFileSync(path.join(root, relativePath), 'utf8');
}

test('signed-out auth pages follow the device and ignore a stored theme', () => {
    for (const entry of ['/auth/login', '/auth/signup', '/auth/forgot-password', '/auth/reset-password', '/setup']) {
        assert.equal(usesDeviceTheme(entry), true, entry);
        assert.equal(usesDeviceTheme(`${entry}?next=%2F`), true, entry);
    }
    assert.equal(usesDeviceTheme('/'), false);
    assert.equal(usesDeviceTheme('/analytics'), false);
    assert.equal(usesDeviceTheme('/onboarding'), false);
    assert.deepEqual(DEVICE_THEME_PATHS.includes('/auth/login'), true);
    assert.equal(isDarkAppearance('system', true), true);
    assert.equal(isDarkAppearance('system', false), false);
    assert.equal(isDarkAppearance('dark', false), true);
    assert.equal(isDarkAppearance('light', true), false);
    assert.equal(effectiveTheme(null), 'light');
    assert.equal(effectiveTheme('dark'), 'dark');
    assert.equal(effectiveTheme('nope'), 'light');
    assert.doesNotMatch(COLOR_SCHEME_BOOT, /localStorage/);
    assert.match(COLOR_SCHEME_BOOT, /prefers-color-scheme: dark/);
    assert.match(COLOR_SCHEME_BOOT, /data-mantine-color-scheme/);
});

test('theme is stored on the user profile and is not written to localStorage', () => {
    const migration = read('supabase/migrations/20261218210000_user_profile_theme.sql');
    const sql = migration
        .split('\n')
        .filter((line) => !line.trim().startsWith('--'))
        .join('\n');
    assert.match(sql, /ADD COLUMN IF NOT EXISTS theme text/);
    assert.match(sql, /GRANT UPDATE \(theme\)/);
    assert.doesNotMatch(sql.replace(/GRANT UPDATE \(theme\)/g, ''), /\bUPDATE\b/i);
    assert.doesNotMatch(sql, /\bSET\b/i);
    assert.doesNotMatch(sql, /public\.tenants/);
    assert.doesNotMatch(read('store/themeConfigSlice.tsx'), /localStorage\.setItem\('theme'/);
    assert.doesNotMatch(read('App.tsx'), /localStorage\.getItem\('theme'\)/);
    assert.match(read('App.tsx'), /localStorage\.removeItem\('theme'\)/);
    assert.match(read('components/layouts/header.tsx'), /saveProfileTheme/);
    const signedInLayout = read('app/(defaults)/layout.tsx');
    assert.equal(signedInLayout.includes('<Setting'), false);
    assert.equal(signedInLayout.includes('layouts/setting'), false);
    assert.match(read('lib/auth/account.ts'), /display_name, active_tenant_id, is_platform_super_admin, theme, avatar_path, hide_left_nav, language, navigation_position, layout_style, direction, navbar_type, router_transition/);
});
