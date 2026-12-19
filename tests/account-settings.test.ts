import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
    AVATAR_MAX_BYTES,
    accountDataExport,
    avatarObjectPath,
    canSeePaymentDetails,
    isOwnAvatarPath,
    preferencePatch,
    profilePayload,
    validateAvatarUpload,
    type AccountProfile,
} from '../lib/account/settings';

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
    const saved = profilePayload({
        fullName: '  Ada Owner  ',
        phone: '+1 (904) 555-0100',
        address: ' 2249 Caynor Circle ',
        location: 'Jacksonville, FL',
        country: 'United States',
    });
    assert.deepEqual(saved, {
        ok: true,
        value: {
            full_name: 'Ada Owner',
            phone: '+1 (904) 555-0100',
            address: '2249 Caynor Circle',
            location: 'Jacksonville, FL',
            country: 'United States',
        },
    });
    assert.equal(profilePayload({ fullName: '', phone: '', address: '', location: '', country: 'United States' }).ok, false);
    assert.equal(profilePayload({ fullName: 'Ada', phone: 'call me', address: '', location: '', country: 'United States' }).ok, false);
    assert.equal(profilePayload({ fullName: 'Ada', phone: '', address: '', location: '', country: 'All Countries' }).ok, false);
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
        address: '2249 Caynor Circle',
        location: 'Jacksonville, FL',
        country: 'United States',
        avatarPath: `${OWNER}/avatar.png`,
        avatarUrl: 'https://example.test/signed',
        theme: 'light',
        language: 'en',
        hideLeftNav: false,
        emailNotifications: true,
        settlementAlerts: true,
        complianceReminders: true,
        maintenanceReminders: false,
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
