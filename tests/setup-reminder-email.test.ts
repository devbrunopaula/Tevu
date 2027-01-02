import assert from 'node:assert/strict';
import { mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';

import { decideAccess } from '../lib/auth/access';
import { mailgunConfigured, sendEmail, setupEmailRemindersEnabled } from '../lib/email/send';
import {
    renderSetupReminderEmailHtml,
    renderSetupReminderEmailSubject,
} from '../lib/email/setup-reminder-template';
import { firstPendingChecklistHref, humanizePendingItems } from '../lib/onboarding/checklist';
import { nextDueEmailSequence, SETUP_EMAIL_MAX_SEQUENCE, SETUP_EMAIL_SCHEDULE_DAYS } from '../lib/setup-reminders/cadence';
import {
    createSetupReminderUnsubscribeToken,
    verifySetupReminderUnsubscribeToken,
} from '../lib/setup-reminders/unsubscribe-token';

const root = process.cwd();

function read(relative: string) {
    return readFileSync(path.join(root, relative), 'utf8');
}

test('setup reminder cadence: day 1, 3, 7, then weekly, max 6', () => {
    assert.equal(SETUP_EMAIL_SCHEDULE_DAYS.join(','), '1,3,7,14,21,28');
    assert.equal(SETUP_EMAIL_MAX_SEQUENCE, 6);
    assert.equal(nextDueEmailSequence(0, new Set()), null);
    assert.equal(nextDueEmailSequence(1, new Set()), 1);
    assert.equal(nextDueEmailSequence(2, new Set([1])), null);
    assert.equal(nextDueEmailSequence(3, new Set([1])), 2);
    assert.equal(nextDueEmailSequence(10, new Set([1, 2])), 3);
    assert.equal(nextDueEmailSequence(28, new Set([1, 2, 3, 4, 5])), 6);
    assert.equal(nextDueEmailSequence(40, new Set([1, 2, 3, 4, 5, 6])), null);
});

test('checklist deep link uses first pending step', () => {
    assert.equal(firstPendingChecklistHref(['notifications', 'company_address']), '/?setup=company');
    assert.deepEqual(humanizePendingItems(['mc_dot', 'bogus']), ['Add MC/DOT numbers']);
});

test('setup reminder template branding and copy', () => {
    const html = renderSetupReminderEmailHtml({
        recipientEmail: 'owner@carrier.test',
        pendingItemLabels: ['Add your company address'],
        pendingItemKeys: ['company_address'],
        unsubscribeHref: 'https://tevu.app/api/setup/reminders/unsubscribe?token=x',
    });
    assert.equal(renderSetupReminderEmailSubject(), 'Finish setting up your Tevu account');
    assert.match(html, /© 2027 Tevu/);
    assert.match(html, /Finish setting up your Tevu account/);
    assert.match(html, /Continue setup/);
    assert.match(html, /Unsubscribe/);
    assert.doesNotMatch(html, /Landstar/i);
    assert.match(html, /#2889fe/i);
});

test('sendEmail logs would-send when flag off by default', async () => {
    const prevFlag = process.env.SETUP_EMAIL_REMINDERS_ENABLED;
    const prevKey = process.env.MAILGUN_API_KEY;
    delete process.env.SETUP_EMAIL_REMINDERS_ENABLED;
    delete process.env.MAILGUN_API_KEY;
    try {
        assert.equal(setupEmailRemindersEnabled(), false);
        assert.equal(mailgunConfigured(), false);
        const result = await sendEmail({
            to: 'test@example.com',
            subject: 'Test',
            html: '<p>hi</p>',
        });
        assert.deepEqual(result, { ok: true, mode: 'logged' });
    } finally {
        if (prevFlag !== undefined) {
            process.env.SETUP_EMAIL_REMINDERS_ENABLED = prevFlag;
        }
        if (prevKey !== undefined) {
            process.env.MAILGUN_API_KEY = prevKey;
        }
    }
});

test('unsubscribe token round-trip with CRON_SECRET', () => {
    const prev = process.env.CRON_SECRET;
    process.env.CRON_SECRET = 'test-cron-secret';
    try {
        const token = createSetupReminderUnsubscribeToken('11111111-1111-1111-1111-111111111111');
        assert.ok(token);
        assert.equal(verifySetupReminderUnsubscribeToken(token!), '11111111-1111-1111-1111-111111111111');
        assert.equal(verifySetupReminderUnsubscribeToken('bad.token'), null);
    } finally {
        if (prev === undefined) {
            delete process.env.CRON_SECRET;
        } else {
            process.env.CRON_SECRET = prev;
        }
    }
});

test('unsubscribe route is public for email one-click', () => {
    const decision = decideAccess({
        authenticated: false,
        role: null,
        pathname: '/api/setup/reminders/unsubscribe',
    });
    assert.equal(decision.allow, true);
});

test('cron + preview wiring files exist', () => {
    assert.match(read('app/api/cron/setup-reminders/route.ts'), /runSetupReminders/);
    assert.match(read('lib/setup-reminders/run.ts'), /setup_reminder_log/);
    assert.match(read('app/(defaults)/admin/dev/email-preview/setup-reminder/page.tsx'), /renderSetupReminderEmailHtml/);
});

test('playwright: setup reminder email preview screenshot', async () => {
    const { chromium } = await import('playwright');
    const artifactDir = '/opt/cursor/artifacts';
    mkdirSync(artifactDir, { recursive: true });
    const html = renderSetupReminderEmailHtml({
        recipientEmail: 'owner@carrier.test',
        pendingItemLabels: ['Add your company address', 'Add MC/DOT numbers', 'Turn on notifications'],
        pendingItemKeys: ['company_address', 'mc_dot', 'notifications'],
        unsubscribeHref: 'https://dev.tevu.app/api/setup/reminders/unsubscribe?token=preview',
    });
    const browser = await chromium.launch();
    try {
        const page = await browser.newPage({ viewport: { width: 640, height: 960 } });
        await page.setContent(html);
        await page.screenshot({ path: path.join(artifactDir, 'setup-reminder-email-preview.png'), fullPage: true });
    } finally {
        await browser.close();
    }
});