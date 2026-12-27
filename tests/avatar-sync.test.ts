import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import {
    AVATAR_UPDATED_EVENT,
    cacheBustAvatarUrl,
    chooseAvatarUrl,
    publishAvatarUpdated,
    readAvatarUpdatedDetail,
    readStagedAvatar,
    resetAvatarSyncForTests,
} from '../lib/account/avatar-sync';
import { nextViewerPath } from '../lib/chat/view';

const root = process.cwd();
const read = (file: string) => readFileSync(path.join(root, file), 'utf8');

function installWindow() {
    const target = new EventTarget();
    globalThis.window = {
        addEventListener: target.addEventListener.bind(target),
        removeEventListener: target.removeEventListener.bind(target),
        dispatchEvent: (event: Event) => target.dispatchEvent(event),
    } as unknown as Window & typeof globalThis;
    return target;
}

test('avatar urls gain a cache-busting version without dropping the signature', () => {
    const signed = 'https://cdn.example/storage/v1/object/sign/avatars/user/avatar.png?token=abc';
    const busted = cacheBustAvatarUrl(signed, 1700000000000);
    assert.equal(busted, 'https://cdn.example/storage/v1/object/sign/avatars/user/avatar.png?token=abc&v=1700000000000');
    const again = cacheBustAvatarUrl(busted, 1700000000001);
    assert.equal(again, 'https://cdn.example/storage/v1/object/sign/avatars/user/avatar.png?token=abc&v=1700000000001');
    assert.equal(cacheBustAvatarUrl(null, 1), null);
    assert.equal(cacheBustAvatarUrl('   ', 1), null);
    assert.equal(cacheBustAvatarUrl(undefined, 1), null);
});

test('a profile photo change updates the staged avatar before the server prop catches up', () => {
    resetAvatarSyncForTests();
    installWindow();
    try {
        const heard: unknown[] = [];
        window.addEventListener(AVATAR_UPDATED_EVENT, (event) => {
            heard.push(readAvatarUpdatedDetail((event as CustomEvent<unknown>).detail));
        });

        const previous = cacheBustAvatarUrl('https://cdn.example/storage/v1/object/sign/avatars/user/avatar.png?token=old', 100);
        assert.equal(chooseAvatarUrl(previous, readStagedAvatar()), previous);

        const next = publishAvatarUpdated('https://cdn.example/storage/v1/object/sign/avatars/user/avatar.png?token=new', 200);
        assert.equal(next, 'https://cdn.example/storage/v1/object/sign/avatars/user/avatar.png?token=new&v=200');
        assert.equal(chooseAvatarUrl(previous, readStagedAvatar()), next);
        assert.deepEqual(heard, [{ url: next, version: 200 }]);

        const refreshed = cacheBustAvatarUrl('https://cdn.example/storage/v1/object/sign/avatars/user/avatar.png?token=fresh', 250);
        assert.equal(chooseAvatarUrl(refreshed, readStagedAvatar()), refreshed);

        publishAvatarUpdated(null, 300);
        assert.equal(chooseAvatarUrl(refreshed, readStagedAvatar()), null);
        assert.equal(chooseAvatarUrl(cacheBustAvatarUrl('https://cdn.example/a.png?token=later', 400), readStagedAvatar()), 'https://cdn.example/a.png?token=later&v=400');

        assert.equal(readAvatarUpdatedDetail(null), null);
        assert.equal(readAvatarUpdatedDetail({ avatarUrl: 4 }), null);
        assert.deepEqual(readAvatarUpdatedDetail({ avatarUrl: null, version: 9 }), { url: null, version: 9 });
    } finally {
        resetAvatarSyncForTests();
        delete (globalThis as { window?: unknown }).window;
    }
});

test('chat replaces the stock viewer photo and keeps a signed photo when a refresh omits it', () => {
    assert.equal(nextViewerPath({ id: '', path: 'profile-34.jpeg' }, ''), '');
    assert.equal(nextViewerPath({ id: '', path: 'profile-34.jpeg' }, 'https://cdn.example/new?v=2'), 'https://cdn.example/new?v=2');
    assert.equal(nextViewerPath({ id: 'user-1', path: 'https://cdn.example/old?v=1' }, ''), 'https://cdn.example/old?v=1');
    assert.equal(nextViewerPath({ id: 'user-1', path: 'https://cdn.example/old?v=1' }, 'https://cdn.example/new?v=2'), 'https://cdn.example/new?v=2');
    assert.equal(nextViewerPath({ id: 'user-1', path: 'profile-34.jpeg' }, null), '');
});

test('the header, profile editor, and chat all follow tevu:avatar-updated', () => {
    const header = read('components/layouts/header.tsx');
    const hook = read('lib/account/use-avatar-sync.ts');
    const editor = read('components/users/account-settings/avatar-editor.tsx');
    const settings = read('components/users/account-settings/components-users-account-settings-tabs.tsx');
    const client = read('lib/account/client-settings.ts');
    const chat = read('components/apps/chat/components-apps-chat.tsx');
    const signer = read('lib/account/avatar-url.ts');

    assert.match(header, /useSyncedAvatarUrl\(account\?\.avatarUrl\)/);
    assert.equal((header.match(/src=\{avatarUrl\}/g) || []).length, 2);
    assert.match(header, /userId=\{userId\}/);
    assert.match(header, /IconCalendar/);
    assert.match(header, /IconEdit/);
    assert.match(header, /IconChatNotification/);
    assert.match(header, /data-topbar-item="settings"/);
    assert.match(hook, /tevu:avatar-updated/);
    assert.match(hook, /addEventListener\(AVATAR_UPDATED_EVENT/);
    assert.match(hook, /router\.refresh\(\)/);
    assert.match(settings, /useSyncedAvatarUrl\(profile\.avatarUrl\)/);
    assert.match(settings, /router\.refresh\(\)/);
    assert.match(editor, /removeAccountAvatar/);
    assert.doesNotMatch(editor, /OnlineStatusDot/);
    assert.match(editor, /AvatarUploadHalo/);
    assert.match(editor, /uploadAccountAvatar/);
    assert.match(client, /publishAvatarUpdated/);
    assert.match(client, /cacheControl: '0'/);
    assert.match(client, /avatar_path: null/);
    assert.match(signer, /cacheBustAvatarUrl/);
    assert.match(chat, /AVATAR_UPDATED_EVENT/);
    assert.match(chat, /nextViewerPath/);
    assert.equal(client.includes("cacheControl: '3600'"), false);
});
