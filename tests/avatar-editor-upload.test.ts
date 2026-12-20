import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import {
    AVATAR_UPLOAD_COMPLETE_HOLD_MS,
    AVATAR_UPLOAD_HALO_FADE_MS,
    AVATAR_UPLOAD_PROGRESS_MESSAGE,
    AVATAR_UPLOAD_SUCCESS_MESSAGE,
} from '../lib/account/avatar-upload-toast';
import { AVATAR_UPLOAD_PROGRESS_CAP, easedInflightProgress, ringStrokeDashoffset } from '../lib/account/avatar-upload-progress';

const root = process.cwd();
const read = (file: string) => readFileSync(path.join(root, file), 'utf8');

test('avatar upload progress eases toward the in-flight cap and closes the ring at 100%', () => {
    assert.equal(AVATAR_UPLOAD_PROGRESS_CAP, 90);
    assert.ok(easedInflightProgress(0) < 1);
    assert.ok(easedInflightProgress(5000) > 85);
    assert.ok(easedInflightProgress(10000) <= AVATAR_UPLOAD_PROGRESS_CAP);
    const circumference = 2 * Math.PI * 47;
    assert.equal(ringStrokeDashoffset(0, circumference), circumference);
    assert.equal(ringStrokeDashoffset(100, circumference), 0);
});

test('account settings avatar editor drops the presence dot and uses the upload halo choreography', () => {
    const editor = read('components/users/account-settings/avatar-editor.tsx');
    const halo = read('components/users/account-settings/avatar-upload-halo.tsx');
    const toast = read('lib/account/avatar-upload-toast.ts');

    assert.doesNotMatch(editor, /OnlineStatusDot/);
    assert.match(editor, /AvatarUploadHalo/);
    assert.match(editor, /showAvatarUploadProgressToast/);
    assert.match(editor, /showAvatarUploadSuccessToast/);
    assert.match(editor, /AVATAR_UPLOAD_COMPLETE_HOLD_MS/);
    assert.match(editor, /AVATAR_UPLOAD_HALO_FADE_MS/);
    assert.match(editor, /setHaloFading\(true\)/);
    assert.match(editor, /setUploadProgress\(100\)/);
    assert.doesNotMatch(editor, /uploading_photo/);
    assert.doesNotMatch(editor, /Photo uploaded/i);

    assert.match(halo, /data-avatar-upload-halo/);
    assert.match(halo, /#4361ee/);
    assert.match(halo, /#60A5FA/);
    assert.match(halo, /#38BDF8/);
    assert.match(halo, /drop-shadow/);
    assert.match(halo, /transition-opacity duration-300/);
    assert.match(halo, /strokeDashoffset/);

    assert.equal(AVATAR_UPLOAD_SUCCESS_MESSAGE, 'Profile photo uploaded');
    assert.equal(AVATAR_UPLOAD_PROGRESS_MESSAGE, 'Uploading profile photo…');
    assert.equal(AVATAR_UPLOAD_COMPLETE_HOLD_MS, 700);
    assert.equal(AVATAR_UPLOAD_HALO_FADE_MS, 300);
    assert.match(toast, /position: 'top-end'/);
    assert.match(toast, /AVATAR_UPLOAD_SUCCESS_MESSAGE/);
});