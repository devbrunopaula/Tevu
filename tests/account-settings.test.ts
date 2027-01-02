import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import {
    AVATAR_MAX_BYTES,
    accountDataExport,
    avatarObjectPath,
    canSeePaymentDetails,
    formatProfilePhone,
    isOwnAvatarPath,
    preferencePatch,
    preferencesFromRow,
    profilePayload,
    savedPreferenceMatches,
    savedProfileMatches,
    validateAvatarUpload,
    type AccountProfile,
} from '../lib/account/settings';
import { goToSavedProfile, profileCardModel, PROFILE_ROUTE } from '../lib/account/profile-card';
import { DEFAULT_LAYOUT } from '../lib/theme/layout';
import { nextAccountShell } from '../lib/theme/shell';

function profileInput(overrides: Partial<Parameters<typeof profilePayload>[0]> = {}) {
    return {
        fullName: 'Ada Owner',
        displayName: '',
        phone: '',
        address: '',
        city: '',
        zipCode: '',
        country: 'United States' as const,
        companyName: '',
        unitNumber: '',
        trailerNumber: '',
        ...overrides,
    };
}

const OWNER = '00000000-0000-4000-8000-0000000000a1';
const OTHER = '00000000-0000-4000-8000-0000000000a5';

test('avatar paths stay inside the signed-in user folder', () => {
    assert.equal(avatarObjectPath(OWNER, 'image/jpeg'), `${OWNER}/avatar.jpg`);
    assert.equal(avatarObjectPath(OWNER, 'image/png'), `${OWNER}/avatar.png`);
    assert.equal(avatarObjectPath(OWNER, 'image/webp'), `${OWNER}/avatar.webp`);
    assert.equal(avatarObjectPath(OWNER, 'image/gif'), null);
    assert.equal(avatarObjectPath('not-a-user', 'image/png'), null);
    assert.equal(isOwnAvatarPath(OWNER, `${OWNER}/avatar.png`), true);
    assert.equal(isOwnAvatarPath(OWNER, `${OTHER}/avatar.png`), false);
    assert.equal(isOwnAvatarPath(OWNER, `${OWNER}/../${OTHER}/avatar.png`), false);
    assert.equal(isOwnAvatarPath(OWNER, `${OWNER}/secret.pdf`), false);
    assert.equal(isOwnAvatarPath(OWNER, `/${OWNER}/avatar.png`), false);

    const jpeg = validateAvatarUpload({ userId: OWNER, contentType: 'image/jpeg', size: 1024 });
    assert.equal(jpeg.ok, true);
    if (jpeg.ok) {
        assert.equal(jpeg.value.path, `${OWNER}/avatar.jpg`);
        assert.equal(jpeg.value.contentType, 'image/jpeg');
    }
    const png = validateAvatarUpload({ userId: OWNER.toUpperCase(), contentType: 'image/png', size: AVATAR_MAX_BYTES });
    assert.equal(png.ok, true);
    const webp = validateAvatarUpload({ userId: OWNER, contentType: 'image/webp', size: 12 });
    assert.equal(webp.ok, true);

    const tooBig = validateAvatarUpload({ userId: OWNER, contentType: 'image/png', size: AVATAR_MAX_BYTES + 1 });
    assert.equal(tooBig.ok, false);
    const wrongType = validateAvatarUpload({ userId: OWNER, contentType: 'image/gif', size: 100 });
    assert.equal(wrongType.ok, false);
    const empty = validateAvatarUpload({ userId: OWNER, contentType: 'image/png', size: 0 });
    assert.equal(empty.ok, false);
    const foreign = validateAvatarUpload({ userId: '../' + OTHER, contentType: 'image/png', size: 100 });
    assert.equal(foreign.ok, false);
});

test('profile and preference payloads reject fields the form does not own', () => {
    const saved = profilePayload(
        profileInput({
            fullName: '  Ada Owner  ',
            displayName: ' Ada ',
            phone: '+1 (904) 555-0100',
            address: ' 2249 Caynor Circle ',
            city: 'Jacksonville, FL',
            zipCode: '32202',
            companyName: 'Ada Freight',
            unitNumber: '4120',
            trailerNumber: 'TRL-8821',
        }),
    );
    assert.deepEqual(saved, {
        ok: true,
        value: {
            full_name: 'Ada Owner',
            display_name: 'Ada',
            phone: '(904) 555-0100',
            address: '2249 Caynor Circle',
            city: 'Jacksonville, FL',
            location: 'Jacksonville, FL',
            zip_code: '32202',
            country: 'United States',
            company_name: 'Ada Freight',
            unit_number: '4120',
            trailer_number: 'TRL-8821',
        },
    });
    assert.equal(saved.ok && saved.value.city, 'Jacksonville, FL');
    assert.equal(saved.ok && saved.value.location, saved.ok ? saved.value.city : '');
    assert.equal('phone' in (saved.ok ? saved.value : {}), true);
    assert.equal('city' in (saved.ok ? saved.value : {}), true);
    assert.equal(profilePayload(profileInput({ fullName: '' })).ok, false);
    assert.equal(profilePayload(profileInput({ fullName: 'Ada', phone: 'call me' })).ok, false);
    assert.equal(profilePayload(profileInput({ fullName: 'Ada', country: 'All Countries' })).ok, false);
    assert.equal('email' in (saved.ok ? saved.value : {}), false);

    const preferences = preferencePatch({
        theme: 'dark',
        language: 'pt',
        hideLeftNav: true,
        emailNotifications: false,
        settlementAlerts: true,
        complianceReminders: true,
        maintenanceReminders: false,
    });
    assert.deepEqual(preferences, {
        ok: true,
        value: {
            theme: 'dark',
            language: 'pt',
            hide_left_nav: true,
            email_notifications: false,
            settlement_alerts: true,
            compliance_reminders: true,
            maintenance_reminders: false,
        },
    });
    assert.equal(preferencePatch({ language: 'fr' as 'en' }).ok, false);
    assert.equal(preferencePatch({ theme: 'neon' as 'light' }).ok, false);
    assert.equal(preferencePatch({ hideLeftNav: 'yes' as unknown as boolean }).ok, false);
    assert.deepEqual(preferencePatch({ emailNotifications: true }).value, { email_notifications: true });
});

test('US phone numbers format as (555) 123-4567 and other numbers stay as typed', () => {
    assert.equal(formatProfilePhone('5551234567'), '(555) 123-4567');
    assert.equal(formatProfilePhone('555-123-4567'), '(555) 123-4567');
    assert.equal(formatProfilePhone('555.123.4567'), '(555) 123-4567');
    assert.equal(formatProfilePhone('(555) 123-4567'), '(555) 123-4567');
    assert.equal(formatProfilePhone('1-555-123-4567'), '(555) 123-4567');
    assert.equal(formatProfilePhone('15551234567'), '(555) 123-4567');
    assert.equal(formatProfilePhone('+1 (555) 123-4567'), '(555) 123-4567');
    assert.equal(formatProfilePhone('+15551234567'), '(555) 123-4567');
    assert.equal(formatProfilePhone('  +1 555 123 4567  '), '(555) 123-4567');
    assert.equal(formatProfilePhone('+44 20 7946 0958'), '+44 20 7946 0958');
    assert.equal(formatProfilePhone('+44 (20) 7946-0958'), '+44 (20) 7946-0958');
    assert.equal(formatProfilePhone('02079460958'), '02079460958');
    assert.equal(formatProfilePhone('12345'), '12345');
    assert.equal(formatProfilePhone(''), '');
    assert.equal(formatProfilePhone('   '), '');

    const saved = profilePayload(profileInput({ phone: '5551234567', address: '2249 Caynor Circle', city: 'Jacksonville, FL' }));
    assert.equal(saved.ok && saved.value.phone, '(555) 123-4567');
    assert.equal(saved.ok && saved.value.city, 'Jacksonville, FL');
    assert.equal(saved.ok && saved.value.location, 'Jacksonville, FL');

    const international = profilePayload(profileInput({ phone: '+44 20 7946 0958', city: 'London' }));
    assert.equal(international.ok && international.value.phone, '+44 20 7946 0958');
    assert.equal(international.ok && international.value.city, 'London');
    assert.equal(international.ok && international.value.location, 'London');
});

test('a saved profile row keeps phone and city, and the profile card shows them', () => {
    const payload = profilePayload(
        profileInput({
            displayName: '',
            phone: '+1 555 123 4567',
            address: '2249 Caynor Circle',
            city: 'Jacksonville, FL',
            zipCode: '32202',
            companyName: 'Ada Freight',
            unitNumber: '4120',
            trailerNumber: '',
        }),
    );
    assert.equal(payload.ok, true);
    if (!payload.ok) {
        return;
    }
    assert.equal(
        savedProfileMatches(payload.value, {
            full_name: 'Ada Owner',
            display_name: null,
            phone: '(555) 123-4567',
            address: '2249 Caynor Circle',
            city: 'Jacksonville, FL',
            location: 'Jacksonville, FL',
            zip_code: '32202',
            country: 'United States',
            company_name: 'Ada Freight',
            unit_number: '4120',
            trailer_number: null,
        }),
        true,
    );
    assert.equal(savedProfileMatches(payload.value, { ...payload.value, phone: null }), false);
    assert.equal(savedProfileMatches(payload.value, { ...payload.value, city: 'New York, USA' }), false);
    assert.equal(savedProfileMatches(payload.value, null), false);

    const card = profileCardModel({
        fullName: 'Ada Owner',
        displayName: '',
        phone: payload.value.phone ?? '',
        address: payload.value.address ?? '',
        city: payload.value.city ?? '',
        zipCode: payload.value.zip_code ?? '',
        country: payload.value.country,
        companyName: payload.value.company_name ?? '',
        unitNumber: payload.value.unit_number ?? '',
        trailerNumber: payload.value.trailer_number ?? '',
        email: 'ada@tevu.app',
        avatarUrl: 'https://example.test/avatar',
    });
    assert.equal(card.fullName, 'Ada Owner');
    assert.equal(card.displayName, 'Ada Owner');
    const named = profileCardModel({ ...card, displayName: 'Ada', fullName: '  Ada Owner  ' });
    assert.equal(named.displayName, 'Ada');
    assert.equal(named.fullName, 'Ada Owner');
    assert.equal(profileCardModel({ ...card, fullName: '   ', displayName: 'Ada' }).fullName, '');
    assert.equal(card.phone, '(555) 123-4567');
    assert.equal(card.city, 'Jacksonville, FL');
    assert.equal(card.zipCode, '32202');
    assert.equal(card.companyName, 'Ada Freight');
    assert.equal(card.unitNumber, '4120');
    assert.equal(card.address, '2249 Caynor Circle');
    assert.equal(card.country, 'United States');
    assert.equal(card.avatarUrl, 'https://example.test/avatar');
    assert.equal(card.phone.includes('555-12121'), false);
    assert.equal(card.city.includes('New York'), false);

});

test('saving general information returns to the profile page with a fresh load', () => {
    const calls: string[] = [];
    goToSavedProfile({
        push: (href) => calls.push(`push:${href}`),
        refresh: () => calls.push('refresh'),
    });
    assert.deepEqual(calls, [`push:${PROFILE_ROUTE}`, 'refresh']);
    assert.equal(PROFILE_ROUTE, '/users/profile');

    const settings = readFileSync(path.join(process.cwd(), 'components/users/account-settings/components-users-account-settings-tabs.tsx'), 'utf8');
    const profilePage = readFileSync(path.join(process.cwd(), 'app/(defaults)/users/profile/page.tsx'), 'utf8');
    const accountSettingsPage = readFileSync(path.join(process.cwd(), 'app/(defaults)/settings/account/page.tsx'), 'utf8');
    const legacyAccountSettingsPage = readFileSync(path.join(process.cwd(), 'app/(defaults)/users/user-account-settings/page.tsx'), 'utf8');
    const saveClient = readFileSync(path.join(process.cwd(), 'lib/account/client-settings.ts'), 'utf8');
    assert.match(settings, /goToSavedProfile\(router\)/);
    assert.equal(settings.includes("setGeneralMessage('Saved.')"), false);
    assert.match(settings, /saveAccountProfile\(\{/);
    assert.match(settings, /aria-label=\{t\('edit_general_information'\)\}/);
    assert.match(settings, /setEditing\(true\)/);
    assert.match(settings, /t\('city'\)/);
    assert.equal(settings.includes('>Location<'), false);
    assert.equal(settings.includes('Landstar'), false);
    assert.match(saveClient, /\.update\(parsed\.value\)/);
    assert.match(saveClient, /full_name, display_name, phone, address, location, city, zip_code, country, company_name, unit_number, trailer_number/);
    assert.match(saveClient, /error\.message/);
    assert.match(profilePage, /loadAccountProfile\(/);
    assert.match(profilePage, /ComponentsUsersAccountSettingsTabs/);
    assert.match(profilePage, /AccountBreadcrumb/);
    assert.match(profilePage, /current="profile"/);
    assert.match(profilePage, /titleKey="settings"/);
    assert.match(profilePage, /tenantId=/);
    assert.match(profilePage, /resolveAccountSettingsTab/);
    assert.match(profilePage, /loadTenantSubscription/);
    assert.match(profilePage, /billingReturnNotice/);
    assert.equal(profilePage.includes('href="/users/user-account-settings"'), false);
    assert.match(settings, /AccountSettingsTabBar/);
    assert.match(settings, /tabs === 'subscription'/);
    assert.match(settings, /PaymentDetailsPanel/);
    assert.match(settings, /data-profile-full-name=\{card\.fullName\}/);
    assert.match(settings, /t\('profile_full_legal_name'\)/);
    assert.match(settings, /shown\(card\.fullName\)/);
    assert.equal(settings.includes('Your Full / Legal Name is kept separately in General Information.'), false);
    assert.match(settings, /data-profile-phone=\{card\.phone\}/);
    assert.match(settings, /data-profile-city=\{card\.city\}/);
    assert.match(settings, /data-profile-address=\{card\.address\}/);
    assert.match(settings, /data-profile-country=\{card\.country\}/);
    assert.match(settings, /tabs === 'personal'/);
    assert.match(settings, /CompanyTabPanel/);
    assert.doesNotMatch(settings, /danger-zone/);
    assert.match(settings, /src=\{card\.avatarUrl\}/);
    assert.match(accountSettingsPage, /resolveAccountSettingsTab/);
    assert.match(accountSettingsPage, /billingReturnNotice/);
    assert.match(accountSettingsPage, /initialEditing=\{!tab/);
    assert.match(accountSettingsPage, /requireAccess\('\/settings\/account'\)/);
    assert.match(legacyAccountSettingsPage, /legacyAccountSettingsHref/);
    assert.match(legacyAccountSettingsPage, /requireAccess\('\/users\/user-account-settings'\)/);
    assert.equal(profilePage.includes('555-12121'), false);
    assert.equal(profilePage.includes('New York, USA'), false);
    assert.equal(profilePage.includes('Web Developer'), false);
});

test('saved preferences reload instead of falling back to the defaults', () => {
    const restored = preferencesFromRow(
        {
            theme: 'dark',
            language: 'es',
            hide_left_nav: true,
            email_notifications: false,
            settlement_alerts: false,
            compliance_reminders: false,
            maintenance_reminders: true,
        },
        { theme: 'light', language: 'en' },
    );
    assert.deepEqual(restored, {
        theme: 'dark',
        language: 'es',
        hideLeftNav: true,
        emailNotifications: false,
        settlementAlerts: false,
        complianceReminders: false,
        maintenanceReminders: true,
        ...DEFAULT_LAYOUT,
    });

    const defaults = preferencesFromRow(null, { theme: null, language: 'en' });
    assert.equal(defaults.theme, 'light');
    assert.equal(defaults.language, 'en');
    assert.equal(defaults.hideLeftNav, false);
    assert.equal(defaults.emailNotifications, true);
    assert.equal(defaults.settlementAlerts, true);
    assert.equal(defaults.complianceReminders, true);
    assert.equal(defaults.maintenanceReminders, false);
    assert.deepEqual(
        {
            navigationPosition: defaults.navigationPosition,
            layoutStyle: defaults.layoutStyle,
            direction: defaults.direction,
            navbarType: defaults.navbarType,
            routerTransition: defaults.routerTransition,
            sidebarIdleSeconds: defaults.sidebarIdleSeconds,
        },
        DEFAULT_LAYOUT,
    );

    const patch = preferencePatch(restored);
    assert.equal(patch.ok, true);
    if (!patch.ok) {
        return;
    }
    assert.equal(savedPreferenceMatches(patch.value, patch.value), true);
    assert.equal(savedPreferenceMatches({ hide_left_nav: true }, { hide_left_nav: false }), false);
    assert.equal(savedPreferenceMatches({ theme: 'dark' }, null), false);
    assert.equal(savedPreferenceMatches({ email_notifications: false }, { email_notifications: false }), true);
});

test('system theme and layout controls save on the signed-in profile', () => {
    const saved = preferencePatch({
        theme: 'system',
        navigationPosition: 'collapsible-vertical',
        layoutStyle: 'boxed-layout',
        direction: 'rtl',
        navbarType: 'navbar-floating',
        routerTransition: '',
    });
    assert.deepEqual(saved, {
        ok: true,
        value: {
            theme: 'system',
            navigation_position: 'collapsible-vertical',
            layout_style: 'boxed-layout',
            direction: 'rtl',
            navbar_type: 'navbar-floating',
            router_transition: '',
        },
    });
    assert.equal(preferencePatch({ theme: 'neon' as 'light' }).ok, false);
    assert.equal(preferencePatch({ navigationPosition: 'sideways' as 'vertical' }).ok, false);
    assert.equal(preferencePatch({ routerTransition: 'animate__bounce' as '' }).ok, false);

    assert.deepEqual(preferencePatch({ navigationPosition: 'auto-close', sidebarIdleSeconds: 90 }), {
        ok: true,
        value: { navigation_position: 'auto-close', sidebar_idle_seconds: 90 },
    });
    assert.equal(preferencePatch({ sidebarIdleSeconds: 3 }).ok, false);

    const restored = preferencesFromRow(
        {
            theme: 'system',
            navigation_position: 'horizontal',
            layout_style: 'boxed-layout',
            direction: 'rtl',
            navbar_type: 'navbar-static',
            router_transition: 'animate__zoomIn',
        },
        { theme: 'light', language: 'en' },
    );
    assert.equal(restored.theme, 'system');
    assert.equal(restored.navigationPosition, 'horizontal');
    assert.equal(restored.layoutStyle, 'boxed-layout');
    assert.equal(restored.direction, 'rtl');
    assert.equal(restored.navbarType, 'navbar-static');
    assert.equal(restored.routerTransition, 'animate__zoomIn');
    assert.equal(savedPreferenceMatches(saved.ok ? saved.value : {}, saved.ok ? saved.value : null), true);

    const settings = readFileSync(path.join(process.cwd(), 'components/users/account-settings/components-users-account-settings-tabs.tsx'), 'utf8');
    assert.match(settings, /value: 'system'/);
    assert.match(settings, /t\('navigation_position_description'\)/);
    assert.match(settings, /nav_auto_close/);
    assert.match(settings, /liveMenu === 'auto-close'/);
    assert.match(settings, /SidebarIdleSecondsStepper/);
    assert.match(settings, /balanced-controls/);
    assert.match(settings, /gap-3/);
    assert.doesNotMatch(settings, /secondsLabel=/);
    assert.match(settings, /alignControlsEnd/);
    assert.doesNotMatch(settings, /title=\{t\('sidebar_idle_seconds'\)\}/);
    assert.match(settings, /t\('color_scheme'\)/);
    assert.equal(settings.includes('Choose Theme'), false);
    assert.equal(settings.includes('Landstar'), false);
});

test('login applies the saved shell and does not let the signed-out layout wipe it', () => {
    const signedOut = { theme: null, hideLeftNav: false, language: null, layout: null } as const;
    const staged = nextAccountShell({
        staged: { theme: 'dark', hideLeftNav: true, language: 'pt' },
        server: signedOut,
        appliedServerKey: null,
    });
    assert.deepEqual(staged?.shell, { theme: 'dark', hideLeftNav: true, language: 'pt' });

    const stayed = nextAccountShell({
        staged: null,
        server: signedOut,
        appliedServerKey: staged?.rememberServerKey ?? null,
    });
    assert.equal(stayed, null);

    const refreshed = nextAccountShell({
        staged: null,
        server: { theme: 'dark', hideLeftNav: true, language: 'pt' },
        appliedServerKey: staged?.rememberServerKey ?? null,
    });
    assert.deepEqual(refreshed?.shell, { theme: 'dark', hideLeftNav: true, language: 'pt', layout: DEFAULT_LAYOUT });

    const signIn = readFileSync(path.join(process.cwd(), 'lib/theme/profile-theme.ts'), 'utf8');
    const app = readFileSync(path.join(process.cwd(), 'App.tsx'), 'utf8');
    const settings = readFileSync(path.join(process.cwd(), 'components/users/account-settings/components-users-account-settings-tabs.tsx'), 'utf8');
    assert.match(signIn, /navigation_position, layout_style, direction, navbar_type, router_transition, sidebar_idle_seconds/);
    assert.match(signIn, /stageSignedInShell/);
    assert.match(app, /nextAccountShell/);
    assert.match(app, /takeSignedInShell/);
    assert.match(settings, /router\.refresh\(\)/);
    assert.match(readFileSync(path.join(process.cwd(), 'lib/account/client-settings.ts'), 'utf8'), /hide_left_nav, email_notifications, settlement_alerts, compliance_reminders, maintenance_reminders, navigation_position, layout_style, direction, navbar_type, router_transition, sidebar_idle_seconds/);
    assert.match(readFileSync(path.join(process.cwd(), 'App.tsx'), 'utf8'), /toggleMenu\(decision\.shell\.layout\.navigationPosition\)/);
    assert.match(readFileSync(path.join(process.cwd(), 'App.tsx'), 'utf8'), /toggleAnimation\(decision\.shell\.layout\.routerTransition\)/);
});

test('payment details stay limited to tenant owners and platform admins', () => {
    assert.equal(canSeePaymentDetails('tenant_owner'), true);
    assert.equal(canSeePaymentDetails('platform_super_admin'), true);
    assert.equal(canSeePaymentDetails('dispatcher'), false);
    assert.equal(canSeePaymentDetails('driver'), false);
    assert.equal(canSeePaymentDetails('unassigned'), false);
});

test('downloaded account data is only the signed-in profile and preferences', () => {
    const profile: AccountProfile = {
        userId: OWNER,
        fullName: 'Ada Owner',
        email: 'ada@tevu.app',
        phone: '',
        displayName: 'Ada',
        address: '2249 Caynor Circle',
        city: 'Jacksonville, FL',
        zipCode: '32202',
        country: 'United States',
        companyName: '',
        unitNumber: '',
        trailerNumber: '',
        avatarPath: `${OWNER}/avatar.png`,
        avatarUrl: 'https://example.test/signed',
        theme: 'light',
        language: 'en',
        hideLeftNav: false,
        emailNotifications: true,
        settlementAlerts: true,
        complianceReminders: true,
        maintenanceReminders: false,
        ...DEFAULT_LAYOUT,
    };
    const exported = accountDataExport(profile);
    const serialized = JSON.stringify(exported);
    assert.equal(exported.profile.email, 'ada@tevu.app');
    assert.equal(exported.preferences.language, 'en');
    assert.equal(serialized.includes('cvv'), false);
    assert.equal(serialized.includes('card'), false);
    assert.equal(serialized.includes(OTHER), false);
    assert.equal('avatarUrl' in exported.profile, false);
});
