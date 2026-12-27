import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { MAX_SIDEBAR_IDLE_SECONDS, MIN_SIDEBAR_IDLE_SECONDS, SIDEBAR_IDLE_STEP_SECONDS, stepSidebarIdleSeconds } from '../lib/navigation/sidebar-idle';

const root = process.cwd();

function read(rel: string) {
    return readFileSync(path.join(root, rel), 'utf8');
}

test('idle seconds stepper steps by five within bounds', () => {
    assert.equal(SIDEBAR_IDLE_STEP_SECONDS, 5);
    assert.equal(stepSidebarIdleSeconds(60, -1), 55);
    assert.equal(stepSidebarIdleSeconds(60, 1), 65);
    assert.equal(stepSidebarIdleSeconds(MIN_SIDEBAR_IDLE_SECONDS, -1), MIN_SIDEBAR_IDLE_SECONDS);
    assert.equal(stepSidebarIdleSeconds(MAX_SIDEBAR_IDLE_SECONDS, 1), MAX_SIDEBAR_IDLE_SECONDS);
});

test('touchspin stepper UI is compact with autosave feedback slot', () => {
    const stepper = read('components/users/account-settings/sidebar-idle-seconds-stepper.tsx');
    assert.match(stepper, /touchspin-input w-12/);
    assert.match(stepper, /touchspin-group/);
    assert.match(stepper, /touchspin-group-saved/);
    assert.match(stepper, /touchspin-btn-flash-inc/);
    assert.match(stepper, /touchspin-btn-flash-dec/);
    assert.match(stepper, /PRESS_FLASH_MS/);
    assert.match(stepper, /items-end/);

    assert.match(stepper, /min-h-4/);
    assert.doesNotMatch(stepper, /secondsLabel/);
    assert.match(stepper, /saveStatus === 'saving'/);
    assert.match(stepper, /saveStatus === 'saved'/);
    assert.match(stepper, /fadeSaved/);

    const settings = read('components/users/account-settings/components-users-account-settings-tabs.tsx');
    assert.match(settings, /alignControlsEnd/);
    assert.match(settings, /alignEnd/);
    assert.match(settings, /SidebarIdleSecondsStepper/);
    assert.match(settings, /queueSidebarIdleSecondsPersist/);
    assert.match(settings, /400\)/);

    const css = read('styles/tailwind.css');
    assert.match(css, /\.touchspin-group-saved/);
    assert.match(css, /\.touchspin-btn-flash-inc/);
    assert.match(css, /\.touchspin-btn-flash-dec/);
    assert.match(css, /\.btn-touch-choice/);
    assert.match(css, /\.btn-touch-tab/);
    assert.match(css, /@media \(hover: hover\) and \(pointer: fine\)/);
});

test('auto-close migration grants update on sidebar_idle_seconds', () => {
    const sql = read('supabase/migrations/20270205130000_sidebar_auto_close_navigation.sql');
    assert.match(sql, /GRANT UPDATE \(sidebar_idle_seconds\) ON public\.user_profiles TO authenticated;/);
});

test('preference nav choices use touch-safe hover gating', () => {
    const settings = read('components/users/account-settings/components-users-account-settings-tabs.tsx');
    assert.match(settings, /btn-touch-choice/);
    const tabs = read('components/users/account-settings/account-settings-tab-bar.tsx');
    assert.match(tabs, /btn-touch-tab/);
    assert.doesNotMatch(tabs, /hover:border-primary hover:text-primary/);
});